-- =====================================================================================
-- 060_email_outbox.sql — Transactional e-mail queue (BACKLOG #6). Design: docs/email-service.md
-- The database only QUEUES e-mails (public.email_outbox). The edge function `send-email`
-- (functions/send-email) claims queued rows, renders the template and sends over SMTP.
-- PENDING: orchestrator applies with apply_migration. Idempotent: safe to re-run.
-- No DROP, no DELETE.
-- =====================================================================================
--
-- !!! ORCHESTRATOR: VERIFY AGAINST THE LIVE DB BEFORE APPLYING (written without DB access) !!!
-- Column names were taken from the repo (web/app/esims/page.js, web/components/EsimCard.js,
-- 003/010/040 migrations, scripts/build_import.py). Section 0 checks A1-A3 and aborts with a
-- clear message; A4-A9 only produce a NOTICE (the feature degrades, nothing breaks).
--
--  A1  customers(id, email)                      full_name and locale are read if they exist.
--  A2  orders(id, customer_id, status, order_no, created_at); status is the enum order_status
--      {pending,paid,provisioning,completed,failed,refunded,cancelled} (or text).
--      An order reaches 'completed' through an UPDATE of orders.status (private.fulfil_order).
--      Orders INSERTED as completed (legacy imports) are deliberately NOT e-mailed.
--  A3  order_items(id, order_id, product_id), products(id, name), esims(order_item_id).
--  A4  esims install columns, as selected by the site:
--        activation_code  = full LPA string "LPA:1$<SM-DP+>$<matching id>"  → QR code
--        ios_install_url  = Apple universal link (one-tap install)          → button
--        smdp_address     = SM-DP+ address                                  → manual install
--        matching_id      = activation code shown for manual install        → manual install
--        iccid, status (… 'cancelled'), created_at
--      They are read with to_jsonb(e) ->> '<column>', so a missing column gives NULL instead of
--      an error. If activation_code is NULL it is rebuilt as 'LPA:1$'||smdp_address||'$'||matching_id;
--      if ios_install_url is NULL the edge function builds it from the LPA string.
--  A5  customers.locale (two-letter language, e.g. 'tr'; 'tr-TR' is accepted) — NOT in the repo
--      yet (BACKLOG #7). Until the column exists every e-mail is sent in 'en'.
--  A6  public.refunds (from 010): id, order_id, customer_id, method 'wallet'|'card', amount_usd,
--      status 'pending'|'processing'|'succeeded'|'failed'. Missing table → refund trigger skipped.
--      The LEGACY path private.admin_refund_to_wallet_v1 (plain orders through
--      admin_refund_to_wallet) writes no refunds row → no 'refund_processed' e-mail for it.
--      A card refund that stays 'processing' sends nothing until it becomes 'succeeded'.
--  A7  private.require_perm(text) and private.admin_log(text,jsonb,text,uuid) (from 030) for the two
--      admin RPCs. Without 030 they fail closed (function does not exist → error, no access).
--  A8  auth.role() returns 'service_role' for calls made with the service-role / secret key
--      (same check as svc_confirm_refund in 010).
--  A9  Scheduling (section 8, commented): pg_cron + pg_net + Vault secrets 'project_url' and
--      'email_cron_secret'. See docs/email-service.md §6.
--
-- DESIGN
--  * email_outbox stores WHO / WHICH TEMPLATE / REFERENCES (order_id, refund_id), never the eSIM
--    activation data. svc_email_claim() resolves the content at send time (private.email_resolve):
--    the eSIM rows certainly exist by then, a refunded/cancelled order is no longer e-mailed its
--    install codes, and activation codes are not copied into a second table.
--  * A trigger can never break a purchase or a refund: both trigger functions swallow every
--    error (RAISE WARNING) and return.
--  * Safety net against mass mailing: 'esim_ready' is only queued for orders created in the last
--    30 days and is skipped at send time unless the order is still 'completed' and has at least
--    one installable, non-cancelled eSIM. dedupe_key makes each e-mail unique per order / refund.
--  * Retry: attempts is incremented when a row is claimed. A failed attempt goes back to 'queued'
--    with a delay (2 min, 10 min, 1 h, 6 h); the 5th failure — or a permanent error such as an
--    unknown recipient — ends in 'failed'. Rows left in 'sending' for 10 minutes (worker died) are
--    recovered by the next claim.
--  * Columns beyond the brief: next_attempt_at, claimed_at, updated_at (needed for backoff and
--    recovery).
--
-- TEMPLATES known to the edge function: esim_ready, refund_processed, welcome, generic.
--   'welcome' and 'generic' have no trigger. Enqueue them explicitly, e.g.
--     select private.enqueue_email('a@b.com', 'welcome', 'tr', '{}'::jsonb, 'welcome:' || <customer id>);
--   Do NOT add a welcome trigger on customers: admin_import_* would e-mail every imported customer.
-- =====================================================================================


-- ─────────────────────────────────────────────────────────────────────────────────────
-- 0. PREFLIGHT
-- ─────────────────────────────────────────────────────────────────────────────────────
do $pre$
declare v_missing text;
begin
  if to_regprocedure('auth.role()') is null then raise exception '060 preflight: auth.role() missing'; end if;
  if to_regnamespace('private') is null then raise exception '060 preflight: schema private missing'; end if;
  if (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'customers'
       and column_name in ('id','email')) < 2 then
    raise exception '060 preflight: customers lacks one of id, email';
  end if;
  if (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'orders'
       and column_name in ('id','customer_id','status','order_no','created_at')) < 5 then
    raise exception '060 preflight: orders lacks one of id, customer_id, status, order_no, created_at';
  end if;
  if (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'order_items'
       and column_name in ('id','order_id','product_id')) < 3 then
    raise exception '060 preflight: order_items lacks one of id, order_id, product_id';
  end if;
  if (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'products'
       and column_name in ('id','name')) < 2 then
    raise exception '060 preflight: products lacks one of id, name';
  end if;
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'esims'
                 and column_name = 'order_item_id') then
    raise exception '060 preflight: esims.order_item_id missing';
  end if;

  select string_agg(c, ', ') into v_missing
    from unnest(array['activation_code','ios_install_url','smdp_address','matching_id','iccid','status']) c
   where not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'esims'
                     and column_name = c);
  if v_missing is not null then
    raise notice '060 preflight (A4): esims lacks column(s) % — those values will be empty in the eSIM e-mail', v_missing;
  end if;
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'customers'
                 and column_name = 'locale') then
    raise notice '060 preflight (A5): customers.locale missing — every e-mail is sent in ''en'' until it exists';
  end if;
  if to_regclass('public.refunds') is null then
    raise notice '060 preflight (A6): public.refunds missing — refund_processed trigger skipped (re-run after 010)';
  end if;
  if to_regprocedure('private.require_perm(text)') is null or to_regprocedure('private.admin_log(text,jsonb,text,uuid)') is null then
    raise notice '060 preflight (A7): private.require_perm / private.admin_log missing — admin_email_* RPCs fail closed until 030 is applied';
  end if;
end
$pre$;


-- ─────────────────────────────────────────────────────────────────────────────────────
-- 1. TABLE (RLS on, no policies: service role + security definer functions only)
-- ─────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.email_outbox (
  id                  uuid primary key default gen_random_uuid(),
  to_email            text not null check (char_length(to_email) <= 254
                                           and to_email ~ '^[^@[:space:]<>(),;:"\\]+@[^@[:space:]<>(),;:"\\]+\.[^@[:space:]<>(),;:"\\.]{2,}$'),
  to_name             text check (to_name is null or char_length(to_name) <= 120),
  template            text not null check (template ~ '^[a-z][a-z0-9_]{1,39}$'),
  locale              text not null default 'en' check (locale ~ '^[a-z]{2}$'),
  payload             jsonb not null default '{}'::jsonb check (jsonb_typeof(payload) = 'object'),
  status              text not null default 'queued' check (status in ('queued','sending','sent','failed')),
  attempts            integer not null default 0 check (attempts >= 0),
  last_error          text,
  provider_message_id text,
  dedupe_key          text unique check (dedupe_key is null or char_length(dedupe_key) between 1 and 200),
  created_at          timestamptz not null default now(),
  sent_at             timestamptz,
  next_attempt_at     timestamptz not null default now(),
  claimed_at          timestamptz,
  updated_at          timestamptz not null default now()
);
-- re-run on an older version of the table
alter table public.email_outbox add column if not exists next_attempt_at timestamptz not null default now();
alter table public.email_outbox add column if not exists claimed_at timestamptz;
alter table public.email_outbox add column if not exists updated_at timestamptz not null default now();

create index if not exists email_outbox_due_idx on public.email_outbox (next_attempt_at, created_at) where status = 'queued';
create index if not exists email_outbox_sending_idx on public.email_outbox (claimed_at) where status = 'sending';
create index if not exists email_outbox_status_idx on public.email_outbox (status, created_at desc);

comment on table public.email_outbox is 'Transactional e-mail queue. Written by private.enqueue_email (triggers), delivered by the send-email edge function through svc_email_claim / svc_email_result. Holds references only — eSIM activation data is resolved at send time.';
comment on column public.email_outbox.payload is 'Template input: references such as order_id / refund_id (resolved by private.email_resolve at claim time) or the full content for welcome / generic.';
comment on column public.email_outbox.dedupe_key is 'Idempotency: a second enqueue with the same key is ignored (e.g. esim_ready:<order id>).';
comment on column public.email_outbox.next_attempt_at is 'Earliest time of the next send attempt (backoff after a failure).';

alter table public.email_outbox enable row level security;
revoke all on public.email_outbox from public, anon, authenticated;
grant all on public.email_outbox to service_role;


-- ─────────────────────────────────────────────────────────────────────────────────────
-- 2. HELPERS (private)
-- ─────────────────────────────────────────────────────────────────────────────────────
create or replace function private.email_max_attempts()
returns integer language sql immutable set search_path = '' as $$ select 5 $$;

-- Delay before the next attempt, after the n-th failed attempt.
create or replace function private.email_backoff(p_attempts integer)
returns interval language sql immutable set search_path = '' as $$
  select case
    when coalesce(p_attempts, 0) <= 1 then interval '2 minutes'
    when p_attempts = 2 then interval '10 minutes'
    when p_attempts = 3 then interval '1 hour'
    else interval '6 hours' end
$$;

-- 'tr-TR' → 'tr', 'ZH_cn' → 'zh'; anything that is not a supported e-mail language → 'en'.
create or replace function private.email_norm_locale(p_locale text)
returns text language sql immutable set search_path = '' as $$
  select coalesce(
    (select l from unnest(array['en','tr','es','it','de','fr','ru','ar','ja','zh','sr','sq']) as l
      where l = lower(left(btrim(coalesce(p_locale, '')), 2))
        and btrim(coalesce(p_locale, '')) ~* '^[a-z]{2}([-_][a-z0-9]+)*$'),
    'en')
$$;

-- customers.locale if the column exists and holds a supported language, else 'en'.
create or replace function private.email_customer_locale(p_customer uuid)
returns text language sql stable security definer set search_path = '' as $$
  select coalesce((select private.email_norm_locale(to_jsonb(c) ->> 'locale') from public.customers c where c.id = p_customer), 'en')
$$;

-- Queue one e-mail. Returns the outbox id (the existing row's id when p_dedupe_key was already used).
-- p_payload: references / template input (jsonb object). p_locale is normalised to a supported language.
create or replace function private.enqueue_email(p_to text, p_template text, p_locale text, p_payload jsonb,
                                                 p_dedupe_key text default null, p_to_name text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_to text := btrim(coalesce(p_to, ''));
  v_name text := nullif(left(btrim(regexp_replace(coalesce(p_to_name, ''), '[[:cntrl:]]+', ' ', 'g')), 120), '');
  v_key text := nullif(btrim(coalesce(p_dedupe_key, '')), '');
  v_id uuid;
begin
  if char_length(v_to) > 254 or v_to !~ '^[^@[:space:]<>(),;:"\\]+@[^@[:space:]<>(),;:"\\]+\.[^@[:space:]<>(),;:"\\.]{2,}$' then
    raise exception 'invalid_email' using detail = 'Recipient address is missing or malformed.';
  end if;
  if p_template is null or p_template !~ '^[a-z][a-z0-9_]{1,39}$' then raise exception 'invalid_template'; end if;
  if p_payload is not null and jsonb_typeof(p_payload) <> 'object' then
    raise exception 'invalid_payload' using detail = 'payload must be a JSON object.';
  end if;

  insert into public.email_outbox (to_email, to_name, template, locale, payload, dedupe_key)
  values (v_to, v_name, p_template, private.email_norm_locale(p_locale), coalesce(p_payload, '{}'::jsonb), v_key)
  on conflict (dedupe_key) do nothing
  returning id into v_id;

  if v_id is null and v_key is not null then
    select id into v_id from public.email_outbox where dedupe_key = v_key;
  end if;
  return v_id;
end $$;

-- Content of an e-mail at SEND time. Returns {"ok": true, "data": {...}} (data is merged over the
-- stored payload) or {"ok": false, "reason": "..."} (the e-mail is not sent and ends as 'failed'
-- with last_error 'skipped: <reason>').
create or replace function private.email_resolve(p_template text, p_payload jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_order uuid; v_refund uuid; o record; v_esims jsonb; v_plan text; v_data jsonb;
begin
  if p_template = 'esim_ready' then
    begin
      v_order := nullif(p_payload ->> 'order_id', '')::uuid;
    exception when others then
      return jsonb_build_object('ok', false, 'reason', 'bad_order_id');
    end;
    if v_order is null then return jsonb_build_object('ok', false, 'reason', 'order_id_missing'); end if;
    select ord.id, ord.order_no, ord.status::text as status into o from public.orders ord where ord.id = v_order;
    if not found then return jsonb_build_object('ok', false, 'reason', 'order_not_found'); end if;
    if o.status <> 'completed' then return jsonb_build_object('ok', false, 'reason', 'order_' || o.status); end if;

    select jsonb_agg(x.j order by x.ord), min(x.plan) filter (where x.ord = 1)
      into v_esims, v_plan
      from (
        select row_number() over (order by e.j ->> 'created_at', e.j ->> 'iccid') as ord,
               p.name as plan,
               jsonb_strip_nulls(jsonb_build_object(
                 'plan',            p.name,
                 'iccid',           e.j ->> 'iccid',
                 'lpa',             e.lpa,
                 'smdp_address',    nullif(e.j ->> 'smdp_address', ''),
                 'matching_id',     nullif(e.j ->> 'matching_id', ''),
                 'ios_install_url', nullif(e.j ->> 'ios_install_url', ''),
                 'is_test',         case when coalesce(e.j ->> 'smdp_address', e.lpa, '') like '%.test.%' then true end)) as j
          from (
            select es.order_item_id, to_jsonb(es) as j,
                   coalesce(nullif(to_jsonb(es) ->> 'activation_code', ''),
                            case when nullif(to_jsonb(es) ->> 'smdp_address', '') is not null
                                  and nullif(to_jsonb(es) ->> 'matching_id', '') is not null
                                 then 'LPA:1$' || (to_jsonb(es) ->> 'smdp_address') || '$' || (to_jsonb(es) ->> 'matching_id') end) as lpa
              from public.esims es
          ) e
          join public.order_items oi on oi.id = e.order_item_id
          left join public.products p on p.id = oi.product_id
         where oi.order_id = v_order
           and e.lpa is not null
           and coalesce(e.j ->> 'status', '') <> 'cancelled'
         limit 10
      ) x;
    if v_esims is null then return jsonb_build_object('ok', false, 'reason', 'no_installable_esim'); end if;
    return jsonb_build_object('ok', true, 'data', jsonb_build_object(
      'order_id', o.id, 'order_no', o.order_no, 'plan', v_plan, 'esims', v_esims));

  elsif p_template = 'refund_processed' then
    if to_regclass('public.refunds') is null then return jsonb_build_object('ok', false, 'reason', 'refunds_table_missing'); end if;
    begin
      v_refund := nullif(p_payload ->> 'refund_id', '')::uuid;
    exception when others then
      return jsonb_build_object('ok', false, 'reason', 'bad_refund_id');
    end;
    if v_refund is null then return jsonb_build_object('ok', false, 'reason', 'refund_id_missing'); end if;
    execute $q$
      select jsonb_build_object(
               'refund_id', r.id, 'order_id', r.order_id, 'status', r.status::text,
               'method', r.method::text, 'amount_usd', to_char(r.amount_usd, 'FM999999990.00'),
               'order_no', ord.order_no, 'full_refund', ord.status::text = 'refunded',
               'plan', (select p.name from public.order_items oi join public.products p on p.id = oi.product_id
                         where oi.order_id = r.order_id order by oi.id limit 1))
        from public.refunds r join public.orders ord on ord.id = r.order_id
       where r.id = $1 $q$ into v_data using v_refund;
    if v_data is null then return jsonb_build_object('ok', false, 'reason', 'refund_not_found'); end if;
    if v_data ->> 'status' <> 'succeeded' then
      return jsonb_build_object('ok', false, 'reason', 'refund_' || (v_data ->> 'status'));
    end if;
    return jsonb_build_object('ok', true, 'data', jsonb_strip_nulls(v_data - 'status'));
  end if;

  -- welcome, generic, future templates: the stored payload is the content
  return jsonb_build_object('ok', true, 'data', '{}'::jsonb);
end $$;


-- ─────────────────────────────────────────────────────────────────────────────────────
-- 3. TRIGGERS (never raise: an e-mail problem must not break a purchase or a refund)
-- ─────────────────────────────────────────────────────────────────────────────────────
create or replace function private.email_on_order_completed()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_email text; v_name text;
begin
  -- safety net: imports / status back-fills of old orders must never send e-mail
  if coalesce(new.created_at, now()) < now() - interval '30 days' then return new; end if;
  select nullif(btrim(c.email), ''), nullif(btrim(to_jsonb(c) ->> 'full_name'), '') into v_email, v_name
    from public.customers c where c.id = new.customer_id;
  if v_email is null then return new; end if;
  perform private.enqueue_email(v_email, 'esim_ready', private.email_customer_locale(new.customer_id),
                                jsonb_build_object('order_id', new.id, 'order_no', new.order_no),
                                'esim_ready:' || new.id, v_name);
  return new;
exception when others then
  raise warning '060 email_on_order_completed: order % not queued (%)', new.id, sqlerrm;
  return new;
end $$;

create or replace function private.email_on_refund_succeeded()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_email text; v_name text;
begin
  select nullif(btrim(c.email), ''), nullif(btrim(to_jsonb(c) ->> 'full_name'), '') into v_email, v_name
    from public.customers c where c.id = new.customer_id;
  if v_email is null then return new; end if;
  perform private.enqueue_email(v_email, 'refund_processed', private.email_customer_locale(new.customer_id),
                                jsonb_build_object('refund_id', new.id, 'order_id', new.order_id),
                                'refund_processed:' || new.id, v_name);
  return new;
exception when others then
  raise warning '060 email_on_refund_succeeded: refund % not queued (%)', new.id, sqlerrm;
  return new;
end $$;

do $trg$
begin
  if not exists (select 1 from pg_trigger where tgname = 'orders_email_esim_ready' and tgrelid = 'public.orders'::regclass) then
    create trigger orders_email_esim_ready after update of status on public.orders
      for each row when (new.status::text = 'completed' and old.status is distinct from new.status)
      execute function private.email_on_order_completed();
  end if;

  if to_regclass('public.refunds') is not null then
    -- wallet refunds are inserted as 'succeeded'; card refunds become 'succeeded' by update (svc_confirm_refund)
    if not exists (select 1 from pg_trigger where tgname = 'refunds_email_processed_ins' and tgrelid = 'public.refunds'::regclass) then
      create trigger refunds_email_processed_ins after insert on public.refunds
        for each row when (new.status::text = 'succeeded')
        execute function private.email_on_refund_succeeded();
    end if;
    if not exists (select 1 from pg_trigger where tgname = 'refunds_email_processed_upd' and tgrelid = 'public.refunds'::regclass) then
      create trigger refunds_email_processed_upd after update of status on public.refunds
        for each row when (new.status::text = 'succeeded' and old.status is distinct from new.status)
        execute function private.email_on_refund_succeeded();
    end if;
  end if;
end
$trg$;


-- ─────────────────────────────────────────────────────────────────────────────────────
-- 4. SERVICE-ROLE RPCs (edge function send-email)
-- ─────────────────────────────────────────────────────────────────────────────────────
-- Claims up to p_limit due e-mails (1..50, default 10): status → 'sending', attempts + 1.
-- FOR UPDATE SKIP LOCKED: concurrent workers never get the same row.
-- Returns [{id, to_email, to_name, template, locale, payload, attempts, max_attempts, created_at}]
-- where payload = stored payload || content resolved now (private.email_resolve).
-- E-mails that no longer apply (order refunded, no eSIM, …) end as 'failed' / 'skipped: <reason>'
-- without being returned and without using an attempt.
create or replace function public.svc_email_claim(p_limit integer default 10)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_limit integer := greatest(1, least(coalesce(p_limit, 10), 50));
  v_max integer := private.email_max_attempts();
  r public.email_outbox; v_res jsonb; v_out jsonb := '[]'::jsonb;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception 'forbidden' using errcode = '42501'; end if;

  -- a worker that died after claiming: give its rows back (or give up after the last attempt)
  update public.email_outbox o
     set status = case when o.attempts >= v_max then 'failed' else 'queued' end,
         next_attempt_at = now(),
         last_error = left('stale: worker did not report a result' || coalesce(' | ' || o.last_error, ''), 500),
         updated_at = now()
   where o.status = 'sending' and o.claimed_at < now() - interval '10 minutes';

  for r in
    select * from public.email_outbox
     where status = 'queued' and next_attempt_at <= now()
     order by next_attempt_at, created_at
     limit v_limit
     for update skip locked
  loop
    begin
      v_res := private.email_resolve(r.template, r.payload);
    exception when others then
      v_res := jsonb_build_object('ok', false, 'reason', 'resolve_error: ' || sqlerrm);
    end;
    if coalesce((v_res ->> 'ok')::boolean, false) is not true then
      update public.email_outbox
         set status = 'failed', last_error = left('skipped: ' || coalesce(v_res ->> 'reason', 'unknown'), 500), updated_at = now()
       where id = r.id;
      continue;
    end if;
    update public.email_outbox
       set status = 'sending', attempts = attempts + 1, claimed_at = now(), updated_at = now()
     where id = r.id;
    v_out := v_out || jsonb_build_object(
      'id', r.id, 'to_email', r.to_email, 'to_name', r.to_name, 'template', r.template, 'locale', r.locale,
      'payload', r.payload || coalesce(v_res -> 'data', '{}'::jsonb),
      'attempts', r.attempts + 1, 'max_attempts', v_max, 'created_at', r.created_at);
  end loop;
  return v_out;
end $$;

-- Result of one send attempt.
--   p_ok = true                      → 'sent' (provider_message_id = the SMTP server's queue reply)
--   p_ok = false, p_permanent = true → 'failed' at once (e.g. recipient does not exist)
--   p_ok = false                     → back to 'queued' after private.email_backoff(attempts);
--                                      'failed' when attempts reached private.email_max_attempts()
-- Only acts on a row that is 'sending'; a late or repeated report is ignored (idempotent: true).
create or replace function public.svc_email_result(p_id uuid, p_ok boolean, p_provider_id text default null,
                                                   p_error text default null, p_permanent boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare r public.email_outbox; v_status text; v_err text;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_ok is null then raise exception 'invalid_result'; end if;
  select * into r from public.email_outbox where id = p_id for update;
  if not found then raise exception 'email_not_found'; end if;
  if r.status <> 'sending' then
    return jsonb_build_object('id', r.id, 'status', r.status, 'attempts', r.attempts, 'idempotent', true);
  end if;

  if p_ok then
    update public.email_outbox
       set status = 'sent', sent_at = now(), last_error = null, updated_at = now(),
           provider_message_id = nullif(left(btrim(regexp_replace(coalesce(p_provider_id, ''), '[[:cntrl:]]+', ' ', 'g')), 300), '')
     where id = r.id;
    v_status := 'sent';
  else
    v_err := coalesce(nullif(left(btrim(regexp_replace(coalesce(p_error, ''), '[[:cntrl:]]+', ' ', 'g')), 500), ''), 'unknown error');
    v_status := case when coalesce(p_permanent, false) or r.attempts >= private.email_max_attempts() then 'failed' else 'queued' end;
    update public.email_outbox
       set status = v_status, last_error = v_err, updated_at = now(),
           next_attempt_at = case when v_status = 'queued' then now() + private.email_backoff(r.attempts) else next_attempt_at end
     where id = r.id;
  end if;
  return jsonb_build_object('id', r.id, 'status', v_status, 'attempts', r.attempts);
end $$;


-- ─────────────────────────────────────────────────────────────────────────────────────
-- 5. ADMIN RPCs (permission settings.edit; recipient addresses are personal data)
-- ─────────────────────────────────────────────────────────────────────────────────────
-- {counts: {queued, sending, sent, failed}, rows: [...]} — rows newest first, max 500.
-- p_status: 'queued' | 'sending' | 'sent' | 'failed' | null (all).
create or replace function public.admin_email_outbox(p_status text default null, p_limit integer default 100)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_perm('settings.edit');
  if p_status is not null and p_status not in ('queued','sending','sent','failed') then raise exception 'invalid_status'; end if;
  return jsonb_build_object(
    'counts', (select jsonb_build_object(
                 'queued',  count(*) filter (where status = 'queued'),
                 'sending', count(*) filter (where status = 'sending'),
                 'sent',    count(*) filter (where status = 'sent'),
                 'failed',  count(*) filter (where status = 'failed'))
                 from public.email_outbox),
    'rows', coalesce((select jsonb_agg(x.j order by x.created_at desc) from (
                select o.created_at, jsonb_build_object(
                         'id', o.id, 'to_email', o.to_email, 'to_name', o.to_name, 'template', o.template,
                         'locale', o.locale, 'payload', o.payload, 'status', o.status, 'attempts', o.attempts,
                         'last_error', o.last_error, 'provider_message_id', o.provider_message_id,
                         'dedupe_key', o.dedupe_key, 'created_at', o.created_at, 'sent_at', o.sent_at,
                         'next_attempt_at', o.next_attempt_at) as j
                  from public.email_outbox o
                 where p_status is null or o.status = p_status
                 order by o.created_at desc
                 limit greatest(1, least(coalesce(p_limit, 100), 500))) x), '[]'::jsonb));
end $$;

-- Put a 'failed' e-mail (or one stuck in 'sending' for 10+ minutes) back in the queue with a fresh
-- set of attempts. A 'sent' e-mail is never sent again by this function.
create or replace function public.admin_email_retry(p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare r public.email_outbox;
begin
  perform private.require_perm('settings.edit');
  select * into r from public.email_outbox where id = p_id for update;
  if not found then raise exception 'email_not_found'; end if;
  if not (r.status = 'failed' or (r.status = 'sending' and r.claimed_at < now() - interval '10 minutes')) then
    raise exception 'not_retryable' using detail = 'Only failed e-mails can be retried. Current status: ' || r.status;
  end if;
  update public.email_outbox
     set status = 'queued', attempts = 0, next_attempt_at = now(), last_error = null, updated_at = now()
   where id = p_id;
  perform private.admin_log('email_retry', jsonb_build_object('email_id', r.id, 'template', r.template,
                            'previous_status', r.status, 'previous_attempts', r.attempts, 'previous_error', r.last_error));
  return jsonb_build_object('id', r.id, 'status', 'queued');
end $$;


-- ─────────────────────────────────────────────────────────────────────────────────────
-- 6. SCHEDULER HOOK (used by the pg_cron job in section 8)
-- ─────────────────────────────────────────────────────────────────────────────────────
-- Calls the send-email edge function ONLY when something is due, so an empty queue costs no
-- function invocation and the cron secret is not put on the wire every minute.
-- Needs pg_net and two Vault secrets: 'project_url' (https://<ref>.supabase.co) and
-- 'email_cron_secret' (= edge function secret EMAIL_CRON_SECRET). Returns the pg_net request id.
create or replace function private.email_kick()
returns bigint language plpgsql security definer set search_path = '' as $$
declare v_url text; v_secret text; v_req bigint;
begin
  if not exists (select 1 from public.email_outbox
                  where (status = 'queued' and next_attempt_at <= now())
                     or (status = 'sending' and claimed_at < now() - interval '10 minutes')) then
    return null;
  end if;
  if to_regnamespace('net') is null or to_regclass('vault.decrypted_secrets') is null then
    raise warning '060 email_kick: pg_net or Vault is not available — e-mails stay queued';
    return null;
  end if;
  execute $q$select decrypted_secret from vault.decrypted_secrets where name = 'project_url' limit 1$q$ into v_url;
  execute $q$select decrypted_secret from vault.decrypted_secrets where name = 'email_cron_secret' limit 1$q$ into v_secret;
  if coalesce(v_url, '') = '' or coalesce(v_secret, '') = '' then
    raise warning '060 email_kick: Vault secret project_url or email_cron_secret is missing — e-mails stay queued';
    return null;
  end if;
  execute $q$select net.http_post(url := $1, headers := $2, body := $3, timeout_milliseconds := 60000)$q$
     into v_req
    using rtrim(v_url, '/') || '/functions/v1/send-email',
          jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secret),
          jsonb_build_object('action', 'run', 'source', 'pg_cron');
  return v_req;
end $$;


-- ─────────────────────────────────────────────────────────────────────────────────────
-- 7. GRANTS
-- ─────────────────────────────────────────────────────────────────────────────────────
do $grants$
declare f text;
begin
  foreach f in array array[
    'private.email_max_attempts()', 'private.email_backoff(integer)', 'private.email_norm_locale(text)',
    'private.email_customer_locale(uuid)', 'private.enqueue_email(text,text,text,jsonb,text,text)',
    'private.email_resolve(text,jsonb)', 'private.email_on_order_completed()', 'private.email_on_refund_succeeded()',
    'private.email_kick()'] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
  -- service role only
  foreach f in array array['public.svc_email_claim(integer)', 'public.svc_email_result(uuid,boolean,text,text,boolean)'] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
  -- admin console (permission checked in the first line)
  foreach f in array array['public.admin_email_outbox(text,integer)', 'public.admin_email_retry(uuid)'] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
end
$grants$;


-- ─────────────────────────────────────────────────────────────────────────────────────
-- 8. SCHEDULE — orchestrator / owner enables AFTER the edge function is deployed and the SMTP test
--    e-mail arrived (docs/email-service.md §6). Nothing below runs as part of this migration.
-- ─────────────────────────────────────────────────────────────────────────────────────
-- a) Extensions (Dashboard → Integrations → Cron, and Database → Extensions → pg_net), or:
--      create extension if not exists pg_cron;
--      create extension if not exists pg_net with schema extensions;
-- b) Vault secrets. The OWNER types the cron secret in Dashboard → Integrations → Vault → Add secret
--    (name: email_cron_secret, value: the same random string as edge function secret EMAIL_CRON_SECRET).
--    The secret value must never appear in this file, in git or in chat. Only the URL may be set by SQL:
--      select vault.create_secret('https://lqcoqzqagdejxwnywaxq.supabase.co', 'project_url');
-- c) Every minute (a named job is replaced when scheduled again):
--      select cron.schedule('primesim-send-email', '* * * * *', $$select private.email_kick()$$);
--    Faster delivery (pg_cron 1.5+): use '30 seconds' instead of '* * * * *'.
-- d) Checks:
--      select jobname, schedule, active from cron.job where jobname = 'primesim-send-email';
--      select status, return_message, start_time from cron.job_run_details
--       where jobid = (select jobid from cron.job where jobname = 'primesim-send-email') order by start_time desc limit 5;
--      select id, status_code, timed_out, error_msg, created from net._http_response order by created desc limit 5;
-- e) Stop:  select cron.unschedule('primesim-send-email');
--
-- ALTERNATIVE without pg_cron / Vault: Dashboard → Integrations → Cron → Create job → type
-- "Supabase Edge Function", function send-email, method POST, header x-cron-secret, body {"action":"run"},
-- every minute. (It invokes the function every minute even when the queue is empty.)
--
-- =====================================================================================
-- After applying: get_advisors(security). Expected INFO only: "RLS enabled, no policy" on
-- public.email_outbox (intended: service role + RPC-only access).
-- Test: supabase/tests/060_email_outbox_test.sql
-- =====================================================================================
