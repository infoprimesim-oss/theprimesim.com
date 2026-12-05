-- =====================================================================================
-- 020_calling.sql — In-app calling, Phase 1 (PrimeSIM ↔ PrimeSIM, 1:1 WebRTC audio/video)
-- Design: docs/in-app-calling.md. Owner decisions 5 Dec 2026: Phase 1 approved, video included,
-- UAE blocked, identity = PrimeSIM handle (@name) + invite link/QR.
-- PENDING: orchestrator applies with apply_migration. Idempotent: safe to re-run.
-- =====================================================================================
--
-- LIVE SCHEMA THIS IS WRITTEN AGAINST (from the orchestrator, 5 Dec 2026):
--   customers(id, tenant_id, auth_user_id, email, phone, full_name, country_iso2, ...)
--   private.my_customer() -> uuid (caller's customers.id), settings(key text, value jsonb)
--   private.setting_num(key) / private.setting_text(key); agent_actions(agent, action, input, rationale,
--   status, approved_by, executed_at)  (same assumption as 010; 'executed' status value)
--   realtime.messages + realtime.topic() + realtime.send(payload jsonb, event text, topic text, private bool)
--
-- SIGNALLING MODEL
--   * Per-call private Broadcast topic  'call:<session_id>'  — caller + callee may read AND send while
--     the session is ringing/accepted (RLS on realtime.messages below). SDP/ICE travel here.
--   * Per-user private inbox topic      'user:<auth_uid>'    — only that user may read; nobody may send
--     from a client. The database pushes 'incoming_call' / 'call_cancelled' there with realtime.send()
--     from start_call / end_call / sweep (security definer, so clients cannot spoof a ring).
--   * Call state changes ('call_state') are pushed by the database to 'call:<id>' as well.
--
-- COUNTRY CHECK (best-effort, documented in docs/in-app-calling.md)
--   Blocked when ANY of these is in settings.calling_blocked_countries (default ["AE"]):
--     1. the server-observed IP country recorded by the turn-credentials edge function
--        (private.call_geo, CF-IPCountry / x-vercel-ip-country header, valid for 1 hour),
--     2. p_client_country passed by the web client (Vercel geo header via /api/geo, else timezone),
--     3. customers.country_iso2 — only when neither 1 nor 2 is known.
--   A determined user with a VPN can bypass all three; we do not market calling in the UAE.
-- =====================================================================================


-- ─────────────────────────────────────────────────────────────────────────────────────
-- 0. PREFLIGHT
-- ─────────────────────────────────────────────────────────────────────────────────────
do $pre$
begin
  if to_regprocedure('private.my_customer()') is null then raise exception '020 preflight: private.my_customer() missing'; end if;
  if (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'customers'
       and column_name in ('id','auth_user_id','full_name','country_iso2')) < 4 then
    raise exception '020 preflight: customers lacks one of id, auth_user_id, full_name, country_iso2';
  end if;
  if to_regclass('public.settings') is null and to_regclass('private.settings') is null then
    raise exception '020 preflight: settings table not found in public or private';
  end if;
  if (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'agent_actions'
       and column_name in ('agent','action','input','rationale','status','approved_by','executed_at')) < 7 then
    raise exception '020 preflight: agent_actions lacks one of agent,action,input,rationale,status,approved_by,executed_at';
  end if;
  if to_regclass('realtime.messages') is null or to_regprocedure('realtime.topic()') is null then
    raise exception '020 preflight: realtime.messages / realtime.topic() missing (Realtime Authorization not available)';
  end if;
  if to_regprocedure('realtime.send(jsonb,text,text,boolean)') is null then
    raise notice '020 preflight: realtime.send(jsonb,text,text,boolean) not found — DB-pushed rings will be skipped';
  end if;
end
$pre$;


-- ─────────────────────────────────────────────────────────────────────────────────────
-- 1. TABLES
-- ─────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.user_handles (
  customer_id  uuid primary key references public.customers(id) on delete cascade,
  handle       text not null unique check (handle ~ '^[a-z0-9_.]{3,20}$'),
  display_name text not null check (char_length(display_name) between 1 and 40),
  discoverable boolean not null default true,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create table if not exists public.contacts (
  owner_id   uuid not null references public.customers(id) on delete cascade,
  contact_id uuid not null references public.customers(id) on delete cascade,
  blocked    boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (owner_id, contact_id),
  check (owner_id <> contact_id)
);
create index if not exists contacts_contact_idx on public.contacts (contact_id);

create table if not exists public.call_sessions (
  id             uuid primary key default gen_random_uuid(),
  caller_id      uuid not null references public.customers(id) on delete cascade,
  callee_id      uuid not null references public.customers(id) on delete cascade,
  caller_uid     uuid not null,          -- auth.users ids, denormalised for RLS + Realtime policies
  callee_uid     uuid not null,
  kind           text not null default 'audio' check (kind in ('audio','video')),
  status         text not null default 'ringing'
                 check (status in ('ringing','accepted','declined','missed','ended','failed','blocked')),
  started_at     timestamptz not null default clock_timestamp(),
  answered_at    timestamptz,
  ended_at       timestamptz,
  end_reason     text,
  caller_country text,
  created_at     timestamptz not null default clock_timestamp()
);
create index if not exists call_sessions_caller_idx on public.call_sessions (caller_id, created_at desc);
create index if not exists call_sessions_callee_idx on public.call_sessions (callee_id, created_at desc);
create index if not exists call_sessions_caller_uid_idx on public.call_sessions (caller_uid);
create index if not exists call_sessions_callee_uid_idx on public.call_sessions (callee_uid);
create index if not exists call_sessions_active_idx on public.call_sessions (status, created_at)
  where status in ('ringing','accepted');

-- server-observed IP country (written only by the turn-credentials edge function via service role)
create table if not exists private.call_geo (
  auth_uid uuid primary key,
  country  text,
  seen_at  timestamptz not null default now()
);


-- ─────────────────────────────────────────────────────────────────────────────────────
-- 2. RLS — own rows only; all writes go through security definer functions
-- ─────────────────────────────────────────────────────────────────────────────────────
alter table public.user_handles  enable row level security;
alter table public.contacts      enable row level security;
alter table public.call_sessions enable row level security;
alter table private.call_geo     enable row level security;

revoke all on public.user_handles, public.contacts, public.call_sessions from public, anon, authenticated;
revoke all on private.call_geo from public, anon, authenticated;
grant select on public.user_handles, public.contacts, public.call_sessions to authenticated;

drop policy if exists user_handles_own on public.user_handles;
create policy user_handles_own on public.user_handles for select to authenticated
  using (customer_id in (select c.id from public.customers c where c.auth_user_id = (select auth.uid())));

drop policy if exists contacts_own on public.contacts;
create policy contacts_own on public.contacts for select to authenticated
  using (owner_id in (select c.id from public.customers c where c.auth_user_id = (select auth.uid())));

drop policy if exists call_sessions_party on public.call_sessions;
create policy call_sessions_party on public.call_sessions for select to authenticated
  using (caller_uid = (select auth.uid()) or (callee_uid = (select auth.uid()) and status <> 'blocked'));


-- ─────────────────────────────────────────────────────────────────────────────────────
-- 3. HELPERS (private, not exposed)
-- ─────────────────────────────────────────────────────────────────────────────────────
do $gen$
declare
  s_schema text := case when to_regclass('private.settings') is not null then 'private' else 'public' end;
  v_agent_typ regtype; v_agent text := 'support'; v_has_send boolean := to_regprocedure('realtime.send(jsonb,text,text,boolean)') is not null;
begin
  -- settings reader (jsonb) and writer, whichever schema settings lives in
  execute format($f$
    create or replace function private.call_setting(p_key text) returns jsonb
    language sql stable security definer set search_path = '' as $b$
      select value from %1$I.settings where key = p_key $b$ $f$, s_schema);
  execute format($f$
    create or replace function private.call_setting_set(p_key text, p_value jsonb, p_only_if_missing boolean default false)
    returns void language plpgsql security definer set search_path = '' as $b$
    begin
      if exists (select 1 from %1$I.settings where key = p_key) then
        if not p_only_if_missing then update %1$I.settings set value = p_value where key = p_key; end if;
      else
        insert into %1$I.settings (key, value) values (p_key, p_value);
      end if;
    end $b$ $f$, s_schema);

  -- audit log into agent_actions (agent may be an enum)
  select a.atttypid::regtype into v_agent_typ from pg_attribute a
   where a.attrelid = 'public.agent_actions'::regclass and a.attname = 'agent';
  if exists (select 1 from pg_type t where t.oid = v_agent_typ and t.typtype = 'e') then
    select l into v_agent from unnest(array['fraud','support','ops','admin','qa']) with ordinality u(l, o)
     where exists (select 1 from pg_enum e where e.enumtypid = v_agent_typ and e.enumlabel = l) order by o limit 1;
    if v_agent is null then
      select e.enumlabel into v_agent from pg_enum e where e.enumtypid = v_agent_typ order by e.enumsortorder limit 1;
    end if;
  end if;
  execute format($f$
    create or replace function private.call_log(p_action text, p_input jsonb, p_rationale text default null)
    returns void language sql security definer set search_path = '' as $b$
      insert into public.agent_actions (agent, action, input, rationale, status, approved_by, executed_at)
      values (%L, p_action, p_input, p_rationale, 'executed', auth.uid(), now())
    $b$ $f$, v_agent);

  -- push to a private Realtime topic; never fails the caller's transaction
  if v_has_send then
    execute $f$
      create or replace function private.call_notify(p_topic text, p_event text, p_payload jsonb)
      returns void language plpgsql security definer set search_path = '' as $b$
      begin
        perform realtime.send(p_payload, p_event, p_topic, true);
      exception when others then
        raise warning 'call_notify(%) failed: %', p_topic, sqlerrm;
      end $b$ $f$;
  else
    execute $f$
      create or replace function private.call_notify(p_topic text, p_event text, p_payload jsonb)
      returns void language plpgsql security definer set search_path = '' as $b$
      begin raise notice 'call_notify skipped (realtime.send missing): % %', p_topic, p_event; end $b$ $f$;
  end if;
end
$gen$;

create or replace function private.call_num(p_key text, p_default numeric) returns numeric
language sql stable security definer set search_path = '' as $$
  select coalesce(case when jsonb_typeof(private.call_setting(p_key)) = 'number' then (private.call_setting(p_key))::text::numeric
                       when jsonb_typeof(private.call_setting(p_key)) = 'string' and (private.call_setting(p_key) #>> '{}') ~ '^[0-9.]+$'
                         then (private.call_setting(p_key) #>> '{}')::numeric end, p_default)
$$;

create or replace function private.call_enabled() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((private.call_setting('calling_enabled') #>> '{}')::boolean, true)
$$;

create or replace function private.call_ring_seconds() returns int
language sql stable security definer set search_path = '' as $$
  select private.call_num('calling_ring_seconds', 45)::int
$$;

create or replace function private.call_norm_country(p text) returns text
language sql immutable set search_path = '' as $$
  select case when upper(btrim(p)) ~ '^[A-Z]{2}$' and upper(btrim(p)) not in ('XX','T1','ZZ') then upper(btrim(p)) end
$$;

create or replace function private.call_country_blocked(p_country text) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_country is not null and exists (
    select 1 from jsonb_array_elements_text(
      case when jsonb_typeof(private.call_setting('calling_blocked_countries')) = 'array'
           then private.call_setting('calling_blocked_countries') else '["AE"]'::jsonb end) c
     where upper(c) = upper(p_country))
$$;

-- recent server-observed IP country of an auth user (null if unknown / older than 1 hour)
create or replace function private.call_ip_country(p_uid uuid) returns text
language sql stable security definer set search_path = '' as $$
  select country from private.call_geo where auth_uid = p_uid and seen_at > now() - interval '1 hour'
$$;

-- region decision for the current request; returns (blocked, country used for the record)
create or replace function private.call_region(p_uid uuid, p_customer uuid, p_client_country text,
                                               out blocked boolean, out country text)
language plpgsql stable security definer set search_path = '' as $$
declare v_ip text := private.call_ip_country(p_uid); v_cl text := private.call_norm_country(p_client_country); v_home text;
begin
  select private.call_norm_country(c.country_iso2) into v_home from public.customers c where c.id = p_customer;
  country := coalesce(v_ip, v_cl, v_home);
  blocked := private.call_country_blocked(v_ip) or private.call_country_blocked(v_cl)
             or (v_ip is null and v_cl is null and private.call_country_blocked(v_home));
end $$;

create or replace function private.call_norm_handle(p text) returns text
language sql immutable set search_path = '' as $$
  select lower(ltrim(btrim(coalesce(p, '')), '@'))
$$;

-- handle lookup ignoring discoverability (used for blocking / own data)
create or replace function private.call_by_handle(p_handle text)
returns table (customer_id uuid, handle text, display_name text, discoverable boolean, auth_uid uuid)
language sql stable security definer set search_path = '' as $$
  select h.customer_id, h.handle, h.display_name, h.discoverable, c.auth_user_id
    from public.user_handles h join public.customers c on c.id = h.customer_id
   where h.handle = private.call_norm_handle(p_handle)
$$;

-- is a blocked in either direction between a and b?
create or replace function private.call_blocked_between(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.contacts
                  where blocked and ((owner_id = a and contact_id = b) or (owner_id = b and contact_id = a)))
$$;

-- handle visible to p_me: discoverable, or the target already has p_me as an (unblocked) contact;
-- never visible when the target blocked p_me. Returns no row otherwise.
create or replace function private.call_visible(p_handle text, p_me uuid)
returns table (customer_id uuid, handle text, display_name text, discoverable boolean, auth_uid uuid)
language sql stable security definer set search_path = '' as $$
  select t.* from private.call_by_handle(p_handle) t
   where t.auth_uid is not null
     and (t.discoverable or exists (select 1 from public.contacts k
                                     where k.owner_id = t.customer_id and k.contact_id = p_me and not k.blocked))
     and not exists (select 1 from public.contacts k
                      where k.owner_id = t.customer_id and k.contact_id = p_me and k.blocked)
$$;

create or replace function private.call_me() returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare v uuid;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  v := private.my_customer();
  if v is null then raise exception 'not_authenticated'; end if;
  return v;
end $$;

create or replace function private.call_party(p_customer uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('handle', h.handle, 'display_name', h.display_name)
    from public.user_handles h where h.customer_id = p_customer
$$;

-- push the state of a session to its call topic (and the callee inbox while it was ringing)
create or replace function private.call_push_state(s public.call_sessions, p_was_ringing boolean default false)
returns void language plpgsql security definer set search_path = '' as $$
declare v jsonb := jsonb_build_object('session_id', s.id, 'status', s.status, 'reason', s.end_reason,
                                      'answered_at', s.answered_at, 'ended_at', s.ended_at);
begin
  perform private.call_notify('call:' || s.id, 'call_state', v);
  if p_was_ringing and s.status <> 'accepted' then
    perform private.call_notify('user:' || s.callee_uid, 'call_cancelled', v);
  end if;
end $$;

-- active = ringing within the ring window, or accepted within the last 4 hours
create or replace function private.call_is_active(s public.call_sessions) returns boolean
language sql stable set search_path = '' as $$
  select (s.status = 'ringing' and s.created_at > now() - make_interval(secs => private.call_ring_seconds()))
      or (s.status = 'accepted' and coalesce(s.answered_at, s.created_at) > now() - interval '4 hours')
$$;


-- ─────────────────────────────────────────────────────────────────────────────────────
-- 4. SETTINGS DEFAULTS
-- ─────────────────────────────────────────────────────────────────────────────────────
do $set$
begin
  perform private.call_setting_set('calling_enabled', 'true'::jsonb, true);
  perform private.call_setting_set('calling_blocked_countries', '["AE"]'::jsonb, true);
  perform private.call_setting_set('calling_max_starts_per_hour', '20'::jsonb, true);
  perform private.call_setting_set('calling_ring_seconds', '45'::jsonb, true);
end
$set$;


-- ─────────────────────────────────────────────────────────────────────────────────────
-- 5. CUSTOMER RPCs
-- ─────────────────────────────────────────────────────────────────────────────────────

-- my profile for the /calls page
create or replace function public.my_call_profile() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_me uuid := private.call_me(); h public.user_handles; c public.customers;
begin
  select * into h from public.user_handles where customer_id = v_me;
  select * into c from public.customers where id = v_me;
  return jsonb_build_object(
    'handle', h.handle, 'display_name', h.display_name, 'discoverable', coalesce(h.discoverable, true),
    'suggested_name', coalesce(nullif(btrim(c.full_name), ''), split_part(c.email, '@', 1)),
    'calling_enabled', private.call_enabled(),
    'ring_seconds', private.call_ring_seconds(),
    'region_blocked', (private.call_region(auth.uid(), v_me, null)).blocked);
end $$;

create or replace function public.set_my_handle(p_handle text, p_display_name text default null, p_discoverable boolean default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := private.call_me();
  v_handle text := private.call_norm_handle(p_handle);
  v_name text := left(btrim(regexp_replace(coalesce(p_display_name, ''), '[[:cntrl:]<>]', '', 'g')), 40);
  v_reserved text[] := array['admin','administrator','root','support','help','primesim','prime','prime_sim','official',
                             'system','security','billing','staff','moderator','operator','info','contact','null','undefined'];
  r public.user_handles;
begin
  if v_handle !~ '^[a-z0-9_.]{3,20}$' then raise exception 'invalid_handle'; end if;
  if v_handle like '.%' or v_handle like '%.' or v_handle like '%..%' then raise exception 'invalid_handle'; end if;
  if v_handle = any (v_reserved) or v_handle like 'primesim%' then raise exception 'handle_reserved'; end if;
  if exists (select 1 from public.user_handles where handle = v_handle and customer_id <> v_me) then
    raise exception 'handle_taken';
  end if;
  if v_name = '' then
    select coalesce(nullif(display_name, ''), null) into v_name from public.user_handles where customer_id = v_me;
    v_name := coalesce(v_name, v_handle);
  end if;
  insert into public.user_handles (customer_id, handle, display_name, discoverable)
  values (v_me, v_handle, v_name, coalesce(p_discoverable, true))
  on conflict (customer_id) do update
     set handle = excluded.handle, display_name = excluded.display_name,
         discoverable = coalesce(p_discoverable, public.user_handles.discoverable), updated_at = now()
  returning * into r;
  return jsonb_build_object('handle', r.handle, 'display_name', r.display_name, 'discoverable', r.discoverable);
exception when unique_violation then
  raise exception 'handle_taken';
end $$;

-- exact match, discoverable only (or the target already has me as contact); handle + display_name only
create or replace function public.find_user(p_handle text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_me uuid := private.call_me(); t record;
begin
  select * into t from private.call_visible(p_handle, v_me);
  if t.customer_id is null or t.customer_id = v_me then return null; end if;
  return jsonb_build_object('handle', t.handle, 'display_name', t.display_name);
end $$;

create or replace function public.add_contact(p_handle text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := private.call_me(); t record;
begin
  select * into t from private.call_visible(p_handle, v_me);
  if t.customer_id is null then raise exception 'user_not_found'; end if;
  if t.customer_id = v_me then raise exception 'cannot_add_self'; end if;
  insert into public.contacts (owner_id, contact_id) values (v_me, t.customer_id)
  on conflict (owner_id, contact_id) do nothing;
  return jsonb_build_object('handle', t.handle, 'display_name', t.display_name,
    'blocked', (select blocked from public.contacts where owner_id = v_me and contact_id = t.customer_id));
end $$;

create or replace function public.remove_contact(p_handle text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := private.call_me(); t record;
begin
  select * into t from private.call_by_handle(p_handle);
  if t.customer_id is null then return false; end if;
  delete from public.contacts where owner_id = v_me and contact_id = t.customer_id and not blocked;  -- keep blocks
  return found;
end $$;

-- block (default) or unblock. Works for any existing handle so abusive callers can always be blocked.
create or replace function public.block_contact(p_handle text, p_blocked boolean default true) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_me uuid := private.call_me(); t record; s public.call_sessions;
begin
  select * into t from private.call_by_handle(p_handle);
  if t.customer_id is null then raise exception 'user_not_found'; end if;
  if t.customer_id = v_me then raise exception 'cannot_block_self'; end if;
  insert into public.contacts (owner_id, contact_id, blocked) values (v_me, t.customer_id, coalesce(p_blocked, true))
  on conflict (owner_id, contact_id) do update set blocked = excluded.blocked;
  if coalesce(p_blocked, true) then
    -- end any live call between the two
    for s in select * from public.call_sessions
              where status in ('ringing','accepted')
                and ((caller_id = v_me and callee_id = t.customer_id) or (caller_id = t.customer_id and callee_id = v_me))
              for update loop
      update public.call_sessions
         set status = case when s.status = 'ringing' then 'declined' else 'ended' end, ended_at = now(), end_reason = 'blocked'
       where id = s.id returning * into s;
      perform private.call_push_state(s, true);
    end loop;
  end if;
  return jsonb_build_object('handle', t.handle, 'blocked', coalesce(p_blocked, true));
end $$;

create or replace function public.my_contacts() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_me uuid := private.call_me();
begin
  return coalesce((
    select jsonb_agg(jsonb_build_object('handle', h.handle, 'display_name', h.display_name,
                                        'blocked', k.blocked, 'added_at', k.created_at)
                     order by k.blocked, lower(h.display_name), h.handle)
      from public.contacts k join public.user_handles h on h.customer_id = k.contact_id
     where k.owner_id = v_me), '[]'::jsonb);
end $$;

-- start a call. Soft failures return {ok:false, error} (so the rate-limit audit row is kept).
create or replace function public.start_call(p_handle text, p_kind text default 'audio', p_client_country text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_me uuid := private.call_me();
  v_mine public.user_handles; t record;
  v_max int := private.call_num('calling_max_starts_per_hour', 20)::int;
  v_ring int := private.call_ring_seconds();
  v_n int; v_reg record; v_status text := 'ringing'; v_reason text; s public.call_sessions; o public.call_sessions;
begin
  if p_kind is null or p_kind not in ('audio','video') then raise exception 'invalid_kind'; end if;
  if not private.call_enabled() then return jsonb_build_object('ok', false, 'error', 'calling_disabled'); end if;
  select * into v_mine from public.user_handles where customer_id = v_me;
  if v_mine.customer_id is null then raise exception 'handle_required'; end if;
  select * into t from private.call_by_handle(p_handle);
  if t.customer_id = v_me then raise exception 'cannot_call_self'; end if;
  -- visible = discoverable or they have me as a contact; a block by them is handled below (silently)
  if t.customer_id is null or t.auth_uid is null
     or not (t.discoverable or exists (select 1 from public.contacts k where k.owner_id = t.customer_id and k.contact_id = v_me)) then
    raise exception 'user_not_found';
  end if;

  -- rate limit: every start attempt counts (also blocked / busy ones)
  perform pg_advisory_xact_lock(hashtext('call_start:' || v_me));
  select count(*) into v_n from public.call_sessions where caller_id = v_me and created_at > now() - interval '1 hour';
  if v_n >= v_max then
    if not exists (select 1 from public.agent_actions where action = 'call_rate_limited'
                    and input ->> 'customer_id' = v_me::text and executed_at > now() - interval '1 hour') then
      perform private.call_log('call_rate_limited',
        jsonb_build_object('customer_id', v_me, 'starts_last_hour', v_n, 'limit', v_max),
        'Calling rate limit reached; further call starts refused for up to an hour');
    end if;
    return jsonb_build_object('ok', false, 'error', 'rate_limited', 'limit', v_max);
  end if;

  select * into v_reg from private.call_region(v_uid, v_me, p_client_country);
  if v_reg.blocked then
    v_status := 'blocked'; v_reason := 'region_blocked';
  elsif private.call_blocked_between(v_me, t.customer_id) then
    v_status := 'blocked'; v_reason := 'contact_blocked';
  elsif exists (select 1 from public.call_sessions x
                 where (x.caller_id = t.customer_id or x.callee_id = t.customer_id)
                   and not (x.caller_id = v_me or x.callee_id = v_me)
                   and private.call_is_active(x)) then
    v_status := 'failed'; v_reason := 'busy';
  end if;

  if v_status = 'ringing' then
    -- one call at a time per caller: close my own leftovers
    for o in select * from public.call_sessions
              where (caller_id = v_me or callee_id = v_me) and status in ('ringing','accepted') for update loop
      update public.call_sessions
         set status = case when o.status = 'ringing' then 'missed' else 'ended' end, ended_at = now(), end_reason = 'superseded'
       where id = o.id returning * into o;
      perform private.call_push_state(o, true);
    end loop;
  end if;

  insert into public.call_sessions (caller_id, callee_id, caller_uid, callee_uid, kind, status, end_reason, ended_at, caller_country)
  values (v_me, t.customer_id, v_uid, t.auth_uid, p_kind, v_status, v_reason,
          case when v_status = 'ringing' then null else now() end, v_reg.country)
  returning * into s;

  if v_status <> 'ringing' then
    return jsonb_build_object('ok', false, 'session_id', s.id,
      'error', case v_reason when 'region_blocked' then 'calling_unavailable_region' when 'busy' then 'busy' else 'unavailable' end);
  end if;

  insert into public.contacts (owner_id, contact_id) values (v_me, t.customer_id) on conflict do nothing;
  perform private.call_notify('user:' || t.auth_uid, 'incoming_call', jsonb_build_object(
    'session_id', s.id, 'topic', 'call:' || s.id, 'kind', s.kind,
    'from', jsonb_build_object('handle', v_mine.handle, 'display_name', v_mine.display_name),
    'expires_at', s.created_at + make_interval(secs => v_ring)));
  return jsonb_build_object('ok', true, 'session_id', s.id, 'topic', 'call:' || s.id, 'status', s.status,
    'kind', s.kind, 'ring_seconds', v_ring, 'role', 'caller',
    'peer', jsonb_build_object('handle', t.handle, 'display_name', t.display_name));
end $$;

-- callee accepts / declines. Soft results returned as {ok:false, status}.
create or replace function public.answer_call(p_session uuid, p_accept boolean, p_client_country text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); v_me uuid := private.call_me(); s public.call_sessions; v_reg record;
begin
  select * into s from public.call_sessions where id = p_session for update;
  if s.id is null or s.callee_id <> v_me then raise exception 'call_not_found'; end if;
  if s.status <> 'ringing' then return jsonb_build_object('ok', false, 'status', s.status, 'reason', s.end_reason); end if;
  if s.created_at < now() - make_interval(secs => private.call_ring_seconds()) then
    update public.call_sessions set status = 'missed', ended_at = now(), end_reason = 'no_answer' where id = s.id returning * into s;
    perform private.call_push_state(s, true);
    return jsonb_build_object('ok', false, 'status', s.status, 'reason', s.end_reason);
  end if;
  if coalesce(p_accept, false) then
    select * into v_reg from private.call_region(v_uid, v_me, p_client_country);
    if v_reg.blocked then
      update public.call_sessions set status = 'failed', ended_at = now(), end_reason = 'callee_region_blocked'
       where id = s.id returning * into s;
      perform private.call_push_state(s, true);
      return jsonb_build_object('ok', false, 'status', s.status, 'error', 'calling_unavailable_region');
    end if;
    update public.call_sessions set status = 'accepted', answered_at = now() where id = s.id returning * into s;
    perform private.call_push_state(s);
    return jsonb_build_object('ok', true, 'session_id', s.id, 'status', s.status, 'topic', 'call:' || s.id,
      'kind', s.kind, 'role', 'callee', 'peer', private.call_party(s.caller_id));
  end if;
  update public.call_sessions set status = 'declined', ended_at = now(), end_reason = 'declined' where id = s.id returning * into s;
  perform private.call_push_state(s, true);
  return jsonb_build_object('ok', true, 'session_id', s.id, 'status', s.status);
end $$;

-- either party ends. Ringing: caller → missed (cancelled/no_answer), callee → declined. Accepted → ended
-- (or failed when p_reason = 'failed'). Terminal sessions are returned unchanged (idempotent).
create or replace function public.end_call(p_session uuid, p_reason text default 'hangup')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := private.call_me(); s public.call_sessions; v_was_ringing boolean;
  v_reason text := coalesce(nullif(left(regexp_replace(lower(coalesce(p_reason, '')), '[^a-z_]', '', 'g'), 40), ''), 'hangup');
begin
  select * into s from public.call_sessions where id = p_session for update;
  if s.id is null or v_me not in (s.caller_id, s.callee_id) then raise exception 'call_not_found'; end if;
  if s.status not in ('ringing','accepted') then return jsonb_build_object('ok', true, 'status', s.status, 'reason', s.end_reason); end if;
  v_was_ringing := s.status = 'ringing';
  update public.call_sessions
     set status = case when v_was_ringing and v_me = s.caller_id then 'missed'
                       when v_was_ringing then 'declined'
                       when v_reason = 'failed' then 'failed'
                       else 'ended' end,
         end_reason = case when v_was_ringing and v_me = s.caller_id and v_reason = 'hangup' then 'cancelled' else v_reason end,
         ended_at = now()
   where id = s.id returning * into s;
  perform private.call_push_state(s, v_was_ringing);
  return jsonb_build_object('ok', true, 'status', s.status, 'reason', s.end_reason,
    'duration_s', case when s.answered_at is not null then extract(epoch from s.ended_at - s.answered_at)::int end);
end $$;

-- current state of one of my sessions (used after subscribing, to close the race with fast answers)
create or replace function public.call_status(p_session uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_me uuid := private.call_me(); s public.call_sessions;
begin
  select * into s from public.call_sessions where id = p_session;
  if s.id is null or v_me not in (s.caller_id, s.callee_id) then raise exception 'call_not_found'; end if;
  return jsonb_build_object('session_id', s.id, 'status', s.status, 'reason', s.end_reason, 'kind', s.kind,
    'answered_at', s.answered_at, 'ended_at', s.ended_at,
    'role', case when s.caller_id = v_me then 'caller' else 'callee' end,
    'peer', private.call_party(case when s.caller_id = v_me then s.callee_id else s.caller_id end));
end $$;

-- my call history. Calls blocked before ringing are hidden from the callee.
create or replace function public.my_recent_calls(p_limit int default 30) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_me uuid := private.call_me();
begin
  return coalesce((
    select jsonb_agg(x.j order by x.created_at desc) from (
      select s.created_at, jsonb_build_object(
          'id', s.id, 'direction', case when s.caller_id = v_me then 'outgoing' else 'incoming' end,
          'kind', s.kind, 'status', s.status, 'reason', s.end_reason,
          'started_at', s.started_at, 'answered_at', s.answered_at, 'ended_at', s.ended_at,
          'duration_s', case when s.answered_at is not null and s.ended_at is not null
                             then extract(epoch from s.ended_at - s.answered_at)::int end,
          'peer', private.call_party(case when s.caller_id = v_me then s.callee_id else s.caller_id end)) j
        from public.call_sessions s
       where s.caller_id = v_me or (s.callee_id = v_me and s.status <> 'blocked')
       order by s.created_at desc
       limit least(greatest(coalesce(p_limit, 30), 1), 100)) x), '[]'::jsonb);
end $$;


-- ─────────────────────────────────────────────────────────────────────────────────────
-- 6. SERVER (service_role only) — called by the turn-credentials edge function
-- ─────────────────────────────────────────────────────────────────────────────────────
-- Records the request's IP country (from CF-IPCountry / x-vercel-ip-country) and returns the
-- calling configuration for that user.
create or replace function public.svc_calling_check(p_auth_uid uuid, p_country text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_c text := private.call_norm_country(p_country); v_cust uuid; v_reg record;
begin
  -- EXECUTE is granted to service_role only; defence in depth: refuse any end-user JWT
  if coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', 'service_role') <> 'service_role' then
    raise exception 'forbidden';
  end if;
  if p_auth_uid is null then raise exception 'auth_uid_required'; end if;
  if v_c is not null then
    insert into private.call_geo (auth_uid, country, seen_at) values (p_auth_uid, v_c, now())
    on conflict (auth_uid) do update set country = excluded.country, seen_at = excluded.seen_at;
  end if;
  select id into v_cust from public.customers where auth_user_id = p_auth_uid limit 1;
  select * into v_reg from private.call_region(p_auth_uid, v_cust, null);
  return jsonb_build_object('enabled', private.call_enabled(), 'blocked', coalesce(v_reg.blocked, false),
                            'country', v_reg.country, 'ip_country', v_c);
end $$;


-- ─────────────────────────────────────────────────────────────────────────────────────
-- 7. MISSED-CALL SWEEP
-- ─────────────────────────────────────────────────────────────────────────────────────
create or replace function private.sweep_calls() returns int
language plpgsql security definer set search_path = '' as $$
declare s public.call_sessions; n int := 0;
begin
  for s in select * from public.call_sessions
            where (status = 'ringing' and created_at < now() - make_interval(secs => private.call_ring_seconds()))
               or (status = 'accepted' and coalesce(answered_at, created_at) < now() - interval '4 hours')
            for update skip locked loop
    update public.call_sessions
       set status = case when s.status = 'ringing' then 'missed' else 'ended' end,
           end_reason = case when s.status = 'ringing' then 'no_answer' else 'timeout' end, ended_at = now()
     where id = s.id returning * into s;
    perform private.call_push_state(s, true);
    n := n + 1;
  end loop;
  return n;
end $$;
-- Schedule (orchestrator, needs pg_cron; every minute — the client also times out after 45 s):
-- select cron.schedule('primesim-sweep-calls', '* * * * *', $$select private.sweep_calls()$$);


-- ─────────────────────────────────────────────────────────────────────────────────────
-- 8. REALTIME AUTHORIZATION (private Broadcast channels)
-- ─────────────────────────────────────────────────────────────────────────────────────
-- call:<uuid> — caller and callee of a ringing/accepted session may receive and send.
-- user:<auth_uid> — only that user may receive; no client may send (rings come from the DB).
-- NOTE: other features that later use private channels need their own policies; these are additive.
drop policy if exists calls_receive on realtime.messages;
create policy calls_receive on realtime.messages for select to authenticated
using (
  realtime.messages.extension = 'broadcast'
  and (
    (select realtime.topic()) = 'user:' || (select auth.uid())::text
    or exists (
      select 1 from public.call_sessions s
       where s.id = (case when (select realtime.topic()) ~ '^call:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                          then substring((select realtime.topic()) from 6)::uuid end)
         and (select auth.uid()) in (s.caller_uid, s.callee_uid)
         and s.status in ('ringing','accepted'))
  )
);

drop policy if exists calls_send on realtime.messages;
create policy calls_send on realtime.messages for insert to authenticated
with check (
  realtime.messages.extension = 'broadcast'
  and exists (
    select 1 from public.call_sessions s
     where s.id = (case when (select realtime.topic()) ~ '^call:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                        then substring((select realtime.topic()) from 6)::uuid end)
       and (select auth.uid()) in (s.caller_uid, s.callee_uid)
       and s.status in ('ringing','accepted'))
);


-- ─────────────────────────────────────────────────────────────────────────────────────
-- 9. GRANTS
-- ─────────────────────────────────────────────────────────────────────────────────────
do $gr$
declare f text;
begin
  foreach f in array array[
    'private.call_setting(text)','private.call_setting_set(text,jsonb,boolean)','private.call_log(text,jsonb,text)',
    'private.call_notify(text,text,jsonb)','private.call_num(text,numeric)','private.call_enabled()',
    'private.call_ring_seconds()','private.call_norm_country(text)','private.call_country_blocked(text)',
    'private.call_ip_country(uuid)','private.call_region(uuid,uuid,text)','private.call_norm_handle(text)',
    'private.call_by_handle(text)','private.call_blocked_between(uuid,uuid)','private.call_visible(text,uuid)',
    'private.call_me()','private.call_party(uuid)','private.call_push_state(public.call_sessions,boolean)',
    'private.call_is_active(public.call_sessions)','private.sweep_calls()'] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
  foreach f in array array[
    'public.my_call_profile()','public.set_my_handle(text,text,boolean)','public.find_user(text)',
    'public.add_contact(text)','public.remove_contact(text)','public.block_contact(text,boolean)','public.my_contacts()',
    'public.start_call(text,text,text)','public.answer_call(uuid,boolean,text)','public.end_call(uuid,text)',
    'public.call_status(uuid)','public.my_recent_calls(integer)'] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
  execute 'revoke all on function public.svc_calling_check(uuid,text) from public, anon, authenticated';
  execute 'grant execute on function public.svc_calling_check(uuid,text) to service_role';
end
$gr$;
