-- =====================================================================================
-- 030_admin_rbac.sql — Separate admin console (admin.theprimesim.com): admin users, roles,
-- permissions (RBAC), mandatory MFA (aal2) and permission checks on the existing admin RPCs.
-- Owner: orchestrator / qa-security. PENDING: apply with apply_migration AFTER 010 (and 020).
-- Idempotent: safe to re-run. No DROP, no DELETE.
-- =====================================================================================
--
-- !!! ORCHESTRATOR: VERIFY AGAINST THE LIVE DB BEFORE APPLYING (written without DB access) !!!
--  V1  private.require_admin() and private.is_platform_admin() exist WITHOUT arguments.
--      require_admin's return type is read from pg_proc (void / boolean / uuid supported).
--      is_platform_admin must return boolean.
--        select oid::regprocedure, pg_get_function_result(oid) from pg_proc
--         where proname in ('require_admin','is_platform_admin') and pronamespace = 'private'::regnamespace;
--  V2  public.platform_admins has column user_id uuid (other columns ignored).
--  V3  Signatures of the wrapped RPCs (section 9). Exact lookup:
--        select oid::regprocedure, pg_get_function_result(oid) from pg_proc
--         where proname like 'admin\_%' and pronamespace = 'public'::regnamespace order by 1;
--      Assumed (from the repo / the brief):
--        admin_import_orders(jsonb,uuid)  admin_import_products(jsonb)  admin_import_bulk(jsonb)
--        admin_upsert_partner(text,text,public.tenant_type,text,character,numeric,text)
--        admin_refund_to_wallet(uuid,text)                          (from 010: legacy wrapper)
--        admin_refund_order(uuid,text,numeric,text)  admin_wallet_lookup(text)
--        admin_adjust_wallet(uuid,numeric,text)  admin_list_promos()  admin_upsert_promo(jsonb)
--        admin_delete_promo(uuid)  admin_wallet_settings()  admin_set_wallet_setting(text,numeric)
--        admin_run_cashback_expiry()  admin_wallet_report(integer)
--      A signature that is NOT found is skipped with a WARNING (that RPC then keeps working with
--      only the redefined require_admin = active admin + aal2, without its fine-grained permission).
--      Read the NOTICE "030 wrappers: ..." at the end of the run.
--  V4  agent_actions(agent, action, input jsonb, rationale, status, approved_by, executed_at) — as 010.
--      The audit viewer orders by created_at if that column exists, else executed_at.
--  V5  auth.sessions / auth.mfa_factors readable by the function owner (postgres). If not, the user list
--      shows sessions/MFA as null (handled, no error).
--  V6  Supabase Auth MFA (TOTP) enabled (default on). JWT carries claim "aal".
--
-- WHAT CHANGES FOR EXISTING CALLERS
--  * private.require_admin(): now = active admin (admin_users, or legacy platform_admins row that has no
--    admin_users row) AND JWT aal = 'aal2' (unless that admin has mfa_required = false). Error 42501
--    'forbidden' / 'mfa_required'. Every existing admin RPC therefore needs MFA after this migration.
--  * private.is_platform_admin(): same rule (used by RLS read policies and reply_ticket's admin path).
--    => admin reads through RLS also require aal2. The customer site no longer has /admin.
--  * supabase/tests/010_wallet_v2_test.sql: as_user claims for the admin must now include "aal":"aal2"
--    (see 030 test). The platform_admins insert there is mirrored into admin_users by trigger.
--  * Wrapped RPCs: public.<fn> is moved to private.<fn>_core (ALTER FUNCTION ... RENAME / SET SCHEMA,
--    body and grants untouched, EXECUTE revoked from API roles) and a new public.<fn> with the SAME
--    signature + return type checks the permission, then calls the core.
--    !! If 010 (or any older migration) is re-applied later, its "create or replace public.admin_*"
--    would overwrite a wrapper with the plain body (still admin+aal2 via require_admin, but without the
--    permission). Re-run this file after any such re-apply.
-- =====================================================================================


-- ─────────────────────────────────────────────────────────────────────────────────────
-- 0. PREFLIGHT
-- ─────────────────────────────────────────────────────────────────────────────────────
do $pre$
begin
  if to_regclass('public.platform_admins') is null then raise exception '030 preflight: public.platform_admins missing'; end if;
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'platform_admins'
                 and column_name = 'user_id') then
    raise exception '030 preflight: platform_admins.user_id missing';
  end if;
  if to_regprocedure('private.require_admin()') is null then raise exception '030 preflight: private.require_admin() missing'; end if;
  if to_regprocedure('private.is_platform_admin()') is null then raise exception '030 preflight: private.is_platform_admin() missing'; end if;
  if (select format_type(prorettype, null) from pg_proc where oid = 'private.is_platform_admin()'::regprocedure) <> 'boolean' then
    raise exception '030 preflight: private.is_platform_admin() does not return boolean';
  end if;
  if (select count(*) from information_schema.columns where table_schema='public' and table_name='agent_actions'
       and column_name in ('agent','action','input','rationale','status','approved_by','executed_at')) < 7 then
    raise exception '030 preflight: agent_actions lacks one of agent,action,input,rationale,status,approved_by,executed_at';
  end if;
  if to_regprocedure('auth.jwt()') is null or to_regprocedure('auth.uid()') is null then
    raise exception '030 preflight: auth.jwt()/auth.uid() missing';
  end if;
end
$pre$;


-- ─────────────────────────────────────────────────────────────────────────────────────
-- 1. TABLES (RPC-only access: RLS on, no policies, no grants to anon/authenticated)
-- ─────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.admin_permissions (
  key        text primary key check (key ~ '^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$'),
  label_tr   text not null,
  label_en   text not null,
  area       text not null,
  sort       integer not null default 0
);

create table if not exists public.admin_roles (
  key          text primary key check (key ~ '^[a-z][a-z0-9_]{2,31}$'),
  name         text not null,
  description  text,
  permissions  text[] not null default '{}',
  is_system    boolean not null default false,
  created_by   uuid,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create table if not exists public.admin_users (
  user_id       uuid primary key references auth.users(id) on delete cascade,
  role_key      text not null references public.admin_roles(key),
  full_name     text,
  active        boolean not null default true,
  mfa_required  boolean not null default true,
  tenant_id     uuid references public.tenants(id),          -- reseller scope (phase 2)
  invited_by    uuid references auth.users(id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  last_seen_at  timestamptz
);
create index if not exists admin_users_role_idx on public.admin_users (role_key);

comment on table public.admin_users is 'Admin console users (admin.theprimesim.com). Access only via admin_* / svc_admin_* RPCs.';
comment on column public.admin_users.mfa_required is 'true = every admin RPC/RLS read needs JWT aal2 (TOTP). Change only by SQL, deliberately.';

alter table public.admin_permissions enable row level security;
alter table public.admin_roles       enable row level security;
alter table public.admin_users       enable row level security;
revoke all on public.admin_permissions, public.admin_roles, public.admin_users from anon, authenticated;
grant all on public.admin_permissions, public.admin_roles, public.admin_users to service_role;


-- ─────────────────────────────────────────────────────────────────────────────────────
-- 2. PERMISSION CATALOGUE (upsert labels; never removes)
-- ─────────────────────────────────────────────────────────────────────────────────────
insert into public.admin_permissions (key, label_tr, label_en, area, sort) values
  ('dashboard.view',     'Genel bakış panosunu görme',                 'View dashboard',                     'dashboard',    10),
  ('reports.view',       'Raporları görme',                            'View reports',                       'reports',      20),
  ('finance.export',     'Finans verisi dışa aktarma',                 'Export finance data',                'reports',      21),
  ('orders.view',        'Siparişleri görme',                          'View orders',                        'orders',       30),
  ('orders.edit',        'Sipariş düzenleme / iptal',                  'Edit / cancel orders',               'orders',       31),
  ('esims.view',         'eSIM''leri görme',                           'View eSIMs',                         'orders',       32),
  ('esims.manage',       'eSIM yönetimi (yeniden gönder, askıya al)',  'Manage eSIMs (resend, suspend)',     'orders',       33),
  ('customers.view',     'Müşterileri görme',                          'View customers',                     'customers',    40),
  ('customers.pii',      'Müşteri kişisel verisini açık görme',        'See customer personal data',         'customers',    41),
  ('support.view',       'Destek taleplerini görme',                   'View support tickets',               'support',      50),
  ('support.reply',      'Destek taleplerine yanıt verme',             'Reply to support tickets',           'support',      51),
  ('wallet.view',        'Cüzdanları görme',                           'View wallets',                       'finance',      60),
  ('wallet.adjust',      'Cüzdan manuel düzeltme',                     'Adjust wallets',                     'finance',      61),
  ('refunds.request',    'İade talebi açma (karta: onaya düşer)',      'Request refunds',                    'finance',      62),
  ('refunds.approve',    'İade onaylama / yürütme',                    'Approve / execute refunds',          'finance',      63),
  ('promos.manage',      'Kampanya ve promosyon kodları',              'Manage promo codes',                 'finance',      64),
  ('reviews.moderate',   'Müşteri yorumlarını onaylama / reddetme',    'Moderate customer reviews',          'support',      52),
  ('partners.view',      'Partnerleri görme',                          'View partners',                      'partners',     70),
  ('partners.edit',      'Partner ekleme / düzenleme',                 'Edit partners',                      'partners',     71),
  ('settlement.view',    'Partner hak edişini görme',                  'View partner settlement',            'partners',     72),
  ('reseller.portal',    'Bayi portalı (kendi verisi)',                'Reseller portal (own data)',         'partners',     73),
  ('catalog.view',       'eSIM paket kataloğunu görme',                'View eSIM catalogue',                'catalog',      80),
  ('catalog.edit',       'Paket ekleme / revizyon',                    'Edit packages / revisions',          'catalog',      81),
  ('pricing.edit',       'Fiyat değiştirme',                           'Change prices',                      'catalog',      82),
  ('import.run',         'Veri aktarımı (Excel/CSV)',                  'Run data imports',                   'integrations', 90),
  ('supplier_api.manage','Tedarikçi API ayarları',                     'Manage supplier APIs',               'integrations', 91),
  ('content.web.edit',   'Web sitesi içeriği ekle / kaldır',           'Edit website content',               'content',     100),
  ('content.app.edit',   'Uygulama içeriği ekle / kaldır',             'Edit app content',                   'content',     101),
  ('calling.manage',     'Uygulama içi arama ayarları',                'Manage in-app calling',              'calling',     110),
  ('settings.edit',      'Platform ayarlarını değiştirme',             'Edit platform settings',             'system',      120),
  ('users.manage',       'Yönetici kullanıcıları yönetme',             'Manage admin users',                 'system',      121),
  ('roles.manage',       'Rolleri ve yetkileri düzenleme',             'Edit roles & permissions',           'system',      122),
  ('audit.view',         'Denetim kaydını görme',                      'View audit log',                     'system',      123)
on conflict (key) do update set label_tr = excluded.label_tr, label_en = excluded.label_en,
                                area = excluded.area, sort = excluded.sort;


-- ─────────────────────────────────────────────────────────────────────────────────────
-- 3. SYSTEM ROLES (owner always = every permission; other system roles are inserted once and are
--    read-only in the console — the owner clones them into custom roles to change bundles)
-- ─────────────────────────────────────────────────────────────────────────────────────
insert into public.admin_roles (key, name, description, permissions, is_system) values
  ('owner', 'Sahip (Owner)', 'Tam yetki. Rolleri ve yöneticileri yönetir.', '{}', true),
  ('operations', 'Operasyon', 'Sipariş, eSIM, veri aktarımı ve günlük operasyon.',
     array['dashboard.view','reports.view','orders.view','orders.edit','esims.view','esims.manage','customers.view','customers.pii',
           'support.view','support.reply','wallet.view','refunds.request','partners.view','catalog.view','import.run','calling.manage'], true),
  ('support', 'Destek', 'Destek kuyruğu, müşteri ve sipariş görüntüleme, iade talebi.',
     array['dashboard.view','support.view','support.reply','customers.view','customers.pii','orders.view','esims.view',
           'wallet.view','refunds.request','reviews.moderate'], true),
  ('finance', 'Finans', 'Cüzdan, iade onayı, kampanyalar, hak ediş ve raporlar.',
     array['dashboard.view','reports.view','finance.export','orders.view','customers.view','customers.pii','wallet.view',
           'wallet.adjust','refunds.request','refunds.approve','promos.manage','partners.view','settlement.view','audit.view'], true),
  ('reseller', 'Bayi (Reseller)', 'Yalnızca bayi portalı (kendi satışları; aşama 2).',
     array['reseller.portal'], true),
  ('api_integrations', 'API / Entegrasyon', 'Tedarikçi API ayarları ve veri yüklemeleri.',
     array['dashboard.view','import.run','supplier_api.manage','catalog.view','orders.view','esims.view'], true),
  ('catalog', 'Katalog', 'eSIM paket değişiklikleri, revizyonlar ve fiyatlar.',
     array['dashboard.view','catalog.view','catalog.edit','pricing.edit','import.run','esims.view'], true),
  ('content', 'İçerik', 'Web ve uygulama içeriği ekleme / kaldırma.',
     array['content.web.edit','content.app.edit','catalog.view'], true)
on conflict (key) do nothing;

update public.admin_roles r
   set permissions = (select array_agg(p.key order by p.sort, p.key) from public.admin_permissions p),
       is_system = true, updated_at = now()
 where r.key = 'owner';


-- ─────────────────────────────────────────────────────────────────────────────────────
-- 4. MIGRATE platform_admins → admin_users (owner) + keep them in sync for future inserts
-- ─────────────────────────────────────────────────────────────────────────────────────
insert into public.admin_users (user_id, role_key, full_name)
select pa.user_id, 'owner', nullif(u.raw_user_meta_data ->> 'full_name', '')
  from public.platform_admins pa join auth.users u on u.id = pa.user_id
on conflict (user_id) do nothing;

create or replace function private.admin_sync_platform_admin()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.admin_users (user_id, role_key) values (new.user_id, 'owner') on conflict (user_id) do nothing;
  return new;
end $$;
revoke all on function private.admin_sync_platform_admin() from public, anon, authenticated;

do $trg$
begin
  if not exists (select 1 from pg_trigger where tgname = 'platform_admins_sync_admin_users'
                 and tgrelid = 'public.platform_admins'::regclass) then
    create trigger platform_admins_sync_admin_users after insert on public.platform_admins
      for each row execute function private.admin_sync_platform_admin();
  end if;
end $trg$;


-- ─────────────────────────────────────────────────────────────────────────────────────
-- 5. AUDIT LOG HELPER (agent_actions; agent label resolved like 010)
-- ─────────────────────────────────────────────────────────────────────────────────────
do $gen$
declare v_agent_typ regtype; v_agent text := 'admin';
begin
  select a.atttypid::regtype into v_agent_typ from pg_attribute a
   where a.attrelid = 'public.agent_actions'::regclass and a.attname = 'agent';
  if exists (select 1 from pg_type t where t.oid = v_agent_typ and t.typtype = 'e') then
    select l into v_agent from unnest(array['admin','ops','support','payments','wallet','fraud','qa']) with ordinality u(l, o)
     where exists (select 1 from pg_enum e where e.enumtypid = v_agent_typ and e.enumlabel = l) order by o limit 1;
    if v_agent is null then
      select e.enumlabel into v_agent from pg_enum e where e.enumtypid = v_agent_typ order by e.enumsortorder limit 1;
    end if;
  end if;
  execute format($f$
    create or replace function private.admin_log(p_action text, p_input jsonb, p_rationale text default null, p_actor uuid default null)
    returns void language sql security definer set search_path = '' as $b$
      insert into public.agent_actions (agent, action, input, rationale, status, approved_by, executed_at)
      values (%L, p_action, coalesce(p_input, '{}'::jsonb), p_rationale, 'executed', coalesce(p_actor, auth.uid()), now())
    $b$ $f$, v_agent);
end
$gen$;
revoke all on function private.admin_log(text, jsonb, text, uuid) from public, anon, authenticated;


-- ─────────────────────────────────────────────────────────────────────────────────────
-- 6. CORE HELPERS
-- ─────────────────────────────────────────────────────────────────────────────────────
-- Admin status of a user, independent of the JWT: 'active' | 'inactive' | 'legacy' (platform_admins only) | null
create or replace function private.admin_status(p_uid uuid)
returns text language sql stable security definer set search_path = '' as $$
  select case
    when p_uid is null then null
    when exists (select 1 from public.admin_users where user_id = p_uid and active) then 'active'
    when exists (select 1 from public.admin_users where user_id = p_uid) then 'inactive'
    when exists (select 1 from public.platform_admins where user_id = p_uid) then 'legacy'
    else null end
$$;

-- Effective permission keys of a user (owner / legacy = all). Empty for non-admins and inactive admins.
create or replace function private.admin_perms_of(p_uid uuid)
returns text[] language sql stable security definer set search_path = '' as $$
  select case private.admin_status(p_uid)
    when 'legacy' then (select coalesce(array_agg(key order by sort, key), '{}') from public.admin_permissions)
    when 'active' then (
      select case when u.role_key = 'owner'
                  then (select coalesce(array_agg(key order by sort, key), '{}') from public.admin_permissions)
                  else coalesce(r.permissions, '{}') end
        from public.admin_users u join public.admin_roles r on r.key = u.role_key where u.user_id = p_uid)
    else '{}'::text[] end
$$;

create or replace function private.admin_is_owner_uid(p_uid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.admin_status(p_uid) = 'legacy'
      or exists (select 1 from public.admin_users where user_id = p_uid and active and role_key = 'owner')
$$;

-- MFA level of the current request is good enough for this admin.
create or replace function private.admin_aal_ok()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
      or exists (select 1 from public.admin_users where user_id = auth.uid() and active and not mfa_required)
$$;

-- Used by RLS read policies and reply_ticket: active (or legacy) admin AND aal2.
create or replace function private.is_platform_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(private.admin_status(auth.uid()) in ('active', 'legacy'), false) and private.admin_aal_ok()
$$;

create or replace function private.require_aal2()
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.admin_aal_ok() then
    raise exception 'mfa_required' using errcode = '42501', detail = 'Two-factor verification (aal2) is required for admin actions.';
  end if;
end $$;

create or replace function private.admin_has(p_perm text)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.is_platform_admin() and p_perm = any(private.admin_perms_of(auth.uid()))
$$;

create or replace function private.admin_has_any(p_perms text[])
returns boolean language sql stable security definer set search_path = '' as $$
  select private.is_platform_admin() and private.admin_perms_of(auth.uid()) && p_perms
$$;

create or replace function private.require_perm(p_perm text)
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if coalesce(private.admin_status(auth.uid()) in ('active', 'legacy'), false) is false then
    raise exception 'forbidden' using errcode = '42501', detail = 'Admin console users only.';
  end if;
  perform private.require_aal2();
  if not (p_perm = any(private.admin_perms_of(auth.uid()))) then
    raise exception 'forbidden' using errcode = '42501', detail = 'Missing permission: ' || p_perm;
  end if;
end $$;

create or replace function private.require_any_perm(p_perms text[])
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if coalesce(private.admin_status(auth.uid()) in ('active', 'legacy'), false) is false then
    raise exception 'forbidden' using errcode = '42501', detail = 'Admin console users only.';
  end if;
  perform private.require_aal2();
  if not (private.admin_perms_of(auth.uid()) && p_perms) then
    raise exception 'forbidden' using errcode = '42501', detail = 'Missing permission: one of ' || array_to_string(p_perms, ', ');
  end if;
end $$;

-- private.require_admin(): keep name + return type, new rule = active admin + aal2.
do $ra$
declare v_ret text := (select format_type(prorettype, null) from pg_proc where oid = 'private.require_admin()'::regprocedure);
        v_body text;
begin
  v_body := $b$
    if coalesce(private.admin_status(auth.uid()) in ('active', 'legacy'), false) is false then
      raise exception 'forbidden' using errcode = '42501', detail = 'Admin console users only.';
    end if;
    perform private.require_aal2();$b$;
  if v_ret = 'void' then
    execute format('create or replace function private.require_admin() returns void language plpgsql stable security definer '
                   'set search_path = '''' as $f$ begin %s end $f$', v_body);
  elsif v_ret = 'boolean' then
    execute format('create or replace function private.require_admin() returns boolean language plpgsql stable security definer '
                   'set search_path = '''' as $f$ begin %s return true; end $f$', v_body);
  elsif v_ret = 'uuid' then
    execute format('create or replace function private.require_admin() returns uuid language plpgsql stable security definer '
                   'set search_path = '''' as $f$ begin %s return auth.uid(); end $f$', v_body);
  else
    raise exception '030: private.require_admin() returns % — adapt section 6', v_ret;
  end if;
end $ra$;

revoke all on function private.admin_status(uuid), private.admin_perms_of(uuid), private.admin_is_owner_uid(uuid),
                       private.admin_aal_ok(), private.require_aal2(), private.admin_has(text), private.admin_has_any(text[]),
                       private.require_perm(text), private.require_any_perm(text[])
  from public, anon;
-- authenticated keeps EXECUTE on private helpers only if it already has USAGE on schema private (it should not).


-- ─────────────────────────────────────────────────────────────────────────────────────
-- 7. USER-MANAGEMENT RULES (shared by the console RPCs and the admin-users edge function)
-- ─────────────────────────────────────────────────────────────────────────────────────
-- p_actor may grant p_role if: owner, or the role's permissions are a subset of the actor's own and the
-- role carries neither users.manage nor roles.manage (no privilege escalation by non-owners).
create or replace function private.admin_can_grant(p_actor uuid, p_role text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admin_roles where key = p_role)
     and (private.admin_is_owner_uid(p_actor)
          or (p_role <> 'owner'
              and (select permissions from public.admin_roles where key = p_role) <@ private.admin_perms_of(p_actor)
              and not ((select permissions from public.admin_roles where key = p_role) && array['users.manage','roles.manage'])))
$$;

create or replace function private.admin_check_target(p_actor uuid, p_target uuid)
returns public.admin_users language plpgsql stable security definer set search_path = '' as $$
declare t public.admin_users;
begin
  if p_actor = p_target then raise exception 'cannot_change_self' using errcode = '42501'; end if;
  select * into t from public.admin_users where user_id = p_target;
  if not found then raise exception 'admin_user_not_found'; end if;
  if not private.admin_is_owner_uid(p_actor) and not private.admin_can_grant(p_actor, t.role_key) then
    raise exception 'forbidden' using errcode = '42501', detail = 'Only the owner can change this admin.';
  end if;
  return t;
end $$;

create or replace function private.admin_set_role_core(p_actor uuid, p_user uuid, p_role text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare t public.admin_users;
begin
  t := private.admin_check_target(p_actor, p_user);
  if not private.admin_can_grant(p_actor, p_role) then
    raise exception 'forbidden' using errcode = '42501', detail = 'You cannot grant role ' || coalesce(p_role, 'null');
  end if;
  if t.role_key = 'owner' and p_role <> 'owner' and t.active
     and not exists (select 1 from public.admin_users where role_key = 'owner' and active and user_id <> p_user) then
    raise exception 'last_owner' using detail = 'At least one active owner must remain.';
  end if;
  update public.admin_users set role_key = p_role, updated_at = now() where user_id = p_user;
  perform private.admin_log('admin_user_role', jsonb_build_object('user_id', p_user, 'from', t.role_key, 'to', p_role), null, p_actor);
  return jsonb_build_object('ok', true, 'user_id', p_user, 'role_key', p_role);
end $$;

create or replace function private.admin_set_active_core(p_actor uuid, p_user uuid, p_active boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare t public.admin_users;
begin
  if p_active is null then raise exception 'invalid_value'; end if;
  t := private.admin_check_target(p_actor, p_user);
  if t.role_key = 'owner' and not p_active and t.active
     and not exists (select 1 from public.admin_users where role_key = 'owner' and active and user_id <> p_user) then
    raise exception 'last_owner' using detail = 'At least one active owner must remain.';
  end if;
  update public.admin_users set active = p_active, updated_at = now() where user_id = p_user;
  perform private.admin_log(case when p_active then 'admin_user_activate' else 'admin_user_deactivate' end,
                            jsonb_build_object('user_id', p_user, 'role_key', t.role_key), null, p_actor);
  return jsonb_build_object('ok', true, 'user_id', p_user, 'active', p_active);
end $$;

-- Optional auth.* details; never fail the caller if the owner lacks privileges on them (V5).
create or replace function private.admin_sessions_of(p_uid uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  return (select coalesce(jsonb_agg(jsonb_build_object(
            'created_at', j -> 'created_at', 'updated_at', j -> 'updated_at', 'refreshed_at', j -> 'refreshed_at',
            'not_after', j -> 'not_after', 'aal', j -> 'aal', 'user_agent', j -> 'user_agent', 'ip', j -> 'ip')
            order by coalesce(j ->> 'refreshed_at', j ->> 'updated_at', j ->> 'created_at') desc), '[]'::jsonb)
            from (select to_jsonb(s) as j from auth.sessions s where s.user_id = p_uid
                   order by s.created_at desc limit 10) x);
exception when insufficient_privilege or undefined_table or undefined_column then
  return null;
end $$;

create or replace function private.admin_mfa_of(p_uid uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  return (select jsonb_build_object('verified_factors', count(*) filter (where f.status::text = 'verified'),
                                    'factor_types', coalesce(jsonb_agg(distinct f.factor_type::text)
                                                             filter (where f.status::text = 'verified'), '[]'::jsonb))
            from auth.mfa_factors f where f.user_id = p_uid);
exception when insufficient_privilege or undefined_table or undefined_column then
  return null;
end $$;

revoke all on function private.admin_can_grant(uuid, text), private.admin_check_target(uuid, uuid),
                       private.admin_set_role_core(uuid, uuid, text), private.admin_set_active_core(uuid, uuid, boolean),
                       private.admin_sessions_of(uuid), private.admin_mfa_of(uuid)
  from public, anon, authenticated;


-- ─────────────────────────────────────────────────────────────────────────────────────
-- 8. CONSOLE RPCs (authenticated; each checks identity/permission first)
-- ─────────────────────────────────────────────────────────────────────────────────────
-- Who am I in the console? Callable at aal1 (the console needs it to decide: no access / enrol MFA /
-- verify MFA / ok). Never raises for non-admins. Updates last_seen_at only when fully authorised.
create or replace function public.admin_me()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); v_status text; u public.admin_users; r public.admin_roles; v_aal text := coalesce(auth.jwt() ->> 'aal', 'aal1');
        v_ok boolean;
begin
  if v_uid is null then return jsonb_build_object('is_admin', false, 'reason', 'not_signed_in'); end if;
  v_status := private.admin_status(v_uid);
  if v_status is null then return jsonb_build_object('is_admin', false, 'reason', 'not_admin'); end if;
  if v_status = 'inactive' then return jsonb_build_object('is_admin', false, 'reason', 'deactivated'); end if;
  select * into u from public.admin_users where user_id = v_uid;
  select * into r from public.admin_roles where key = coalesce(u.role_key, 'owner');
  v_ok := private.admin_aal_ok();
  if v_ok and u.user_id is not null and (u.last_seen_at is null or u.last_seen_at < now() - interval '1 minute') then
    update public.admin_users set last_seen_at = now() where user_id = v_uid;
  end if;
  return jsonb_build_object(
    'is_admin', true, 'active', true, 'legacy', v_status = 'legacy',
    'user_id', v_uid, 'email', (select email from auth.users where id = v_uid),
    'full_name', u.full_name, 'role_key', r.key, 'role_name', r.name, 'is_owner', private.admin_is_owner_uid(v_uid),
    'permissions', to_jsonb(private.admin_perms_of(v_uid)),
    'mfa_required', coalesce(u.mfa_required, true), 'aal', v_aal, 'aal_ok', v_ok);
end $$;

create or replace function public.admin_list_permissions()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return coalesce((select jsonb_agg(to_jsonb(p) order by p.sort, p.key) from public.admin_permissions p), '[]'::jsonb);
end $$;

create or replace function public.admin_list_roles()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_any_perm(array['roles.manage', 'users.manage']);
  return coalesce((select jsonb_agg(jsonb_build_object(
      'key', r.key, 'name', r.name, 'description', r.description, 'is_system', r.is_system,
      'permissions', to_jsonb(case when r.key = 'owner'
                                   then (select array_agg(key order by sort, key) from public.admin_permissions)
                                   else r.permissions end),
      'users', (select count(*) from public.admin_users u where u.role_key = r.key and u.active),
      'grantable', private.admin_can_grant(auth.uid(), r.key),
      'updated_at', r.updated_at)
    order by r.is_system desc, case r.key when 'owner' then 0 else 1 end, r.name) from public.admin_roles r), '[]'::jsonb);
end $$;

create or replace function public.admin_upsert_role(p_key text, p_name text, p_description text, p_permissions text[])
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_key text := lower(trim(p_key)); v_perms text[]; v_bad text[]; v_old public.admin_roles;
begin
  perform private.require_perm('roles.manage');
  if not private.admin_is_owner_uid(auth.uid()) then
    raise exception 'forbidden' using errcode = '42501', detail = 'Only the owner can edit roles.';
  end if;
  if v_key is null or v_key !~ '^[a-z][a-z0-9_]{2,31}$' then
    raise exception 'invalid_role_key' using detail = 'Lowercase letters, digits, _ ; 3-32 characters, starting with a letter.';
  end if;
  if coalesce(length(trim(p_name)), 0) < 2 then raise exception 'invalid_role_name'; end if;
  select array_agg(distinct x order by x) into v_perms from unnest(coalesce(p_permissions, '{}')) x where x is not null;
  v_perms := coalesce(v_perms, '{}');
  select array_agg(x) into v_bad from unnest(v_perms) x where not exists (select 1 from public.admin_permissions p where p.key = x);
  if v_bad is not null then raise exception 'unknown_permission' using detail = array_to_string(v_bad, ', '); end if;

  select * into v_old from public.admin_roles where key = v_key for update;
  if found and v_old.is_system then
    raise exception 'system_role_read_only' using detail = 'System roles cannot be edited; create a custom role instead.';
  end if;
  insert into public.admin_roles (key, name, description, permissions, is_system, created_by)
  values (v_key, trim(p_name), nullif(trim(p_description), ''), v_perms, false, auth.uid())
  on conflict (key) do update set name = excluded.name, description = excluded.description,
                                  permissions = excluded.permissions, updated_at = now();
  perform private.admin_log('admin_role_upsert', jsonb_build_object('role_key', v_key, 'name', trim(p_name), 'permissions', to_jsonb(v_perms),
                            'previous_permissions', to_jsonb(v_old.permissions)));
  return jsonb_build_object('ok', true, 'key', v_key, 'permissions', to_jsonb(v_perms));
end $$;

create or replace function public.admin_list_users()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_perm('users.manage');
  return coalesce((select jsonb_agg(jsonb_build_object(
      'user_id', a.user_id, 'email', u.email, 'full_name', a.full_name, 'role_key', a.role_key, 'role_name', r.name,
      'active', a.active, 'mfa_required', a.mfa_required, 'created_at', a.created_at, 'last_seen_at', a.last_seen_at,
      'invited_by_email', (select i.email from auth.users i where i.id = a.invited_by),
      'invited_at', u.invited_at, 'email_confirmed_at', u.email_confirmed_at, 'last_sign_in_at', u.last_sign_in_at,
      'pending_invite', u.email_confirmed_at is null and u.last_sign_in_at is null,
      'mfa', private.admin_mfa_of(a.user_id), 'sessions', private.admin_sessions_of(a.user_id),
      'is_me', a.user_id = auth.uid(), 'manageable', a.user_id <> auth.uid() and
        (private.admin_is_owner_uid(auth.uid()) or private.admin_can_grant(auth.uid(), a.role_key)))
    order by a.active desc, a.created_at)
    from public.admin_users a join auth.users u on u.id = a.user_id join public.admin_roles r on r.key = a.role_key), '[]'::jsonb);
end $$;

create or replace function public.admin_set_user_role(p_user_id uuid, p_role_key text)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_perm('users.manage');
  return private.admin_set_role_core(auth.uid(), p_user_id, p_role_key);
end $$;

-- DB flag only. The console uses the admin-users edge function (deactivate/activate), which also bans /
-- unbans the auth user so open sessions cannot refresh.
create or replace function public.admin_set_user_active(p_user_id uuid, p_active boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_perm('users.manage');
  return private.admin_set_active_core(auth.uid(), p_user_id, p_active);
end $$;

-- Audit log viewer: agent_actions (admin writes + AI/system agents), newest first.
do $audit$
declare v_ts text := case when exists (select 1 from information_schema.columns where table_schema = 'public'
                                        and table_name = 'agent_actions' and column_name = 'created_at')
                          then 'coalesce(a.created_at, a.executed_at)' else 'a.executed_at' end;
begin
  execute format($f$
    create or replace function public.admin_audit_log(p_limit integer default 100, p_before timestamptz default null,
                                                      p_action text default null)
    returns jsonb language plpgsql stable security definer set search_path = '' as $b$
    begin
      perform private.require_perm('audit.view');
      return coalesce((select jsonb_agg(x.j order by x.at desc) from (
        select %1$s as at,
               to_jsonb(a) || jsonb_build_object('at', %1$s, 'actor_email', (select u.email from auth.users u where u.id = a.approved_by)) as j
          from public.agent_actions a
         where (p_before is null or %1$s < p_before)
           and (p_action is null or a.action::text ilike '%%' || p_action || '%%' or a.agent::text ilike '%%' || p_action || '%%')
         order by %1$s desc nulls last
         limit greatest(1, least(coalesce(p_limit, 100), 500))) x), '[]'::jsonb);
    end $b$ $f$, v_ts);
end $audit$;

-- Service-role only (edge functions admin-users, payments)
create or replace function public.svc_admin_has(p_uid uuid, p_perm text)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(private.admin_status(p_uid) in ('active', 'legacy'), false) and p_perm = any(private.admin_perms_of(p_uid))
$$;

create or replace function public.svc_admin_lookup_email(p_email text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce((
    select jsonb_build_object('exists', true, 'user_id', u.id, 'email', u.email,
                              'confirmed', u.email_confirmed_at is not null or u.last_sign_in_at is not null,
                              'admin_status', private.admin_status(u.id))
      from auth.users u where lower(u.email) = lower(trim(p_email)) order by u.created_at limit 1),
    jsonb_build_object('exists', false))
$$;

create or replace function public.svc_admin_can_grant(p_actor uuid, p_role text)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.admin_can_grant(p_actor, p_role)
$$;

-- After auth.admin.inviteUserByEmail: register the invited auth user as an admin.
create or replace function public.svc_admin_register(p_user_id uuid, p_role_key text, p_full_name text, p_actor uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if not public.svc_admin_has(p_actor, 'users.manage') then raise exception 'forbidden' using errcode = '42501'; end if;
  if not private.admin_can_grant(p_actor, p_role_key) then
    raise exception 'forbidden' using errcode = '42501', detail = 'You cannot grant role ' || coalesce(p_role_key, 'null');
  end if;
  if exists (select 1 from public.admin_users where user_id = p_user_id) then
    update public.admin_users set full_name = coalesce(nullif(trim(p_full_name), ''), full_name), updated_at = now()
     where user_id = p_user_id;
    perform private.admin_log('admin_user_invite_resent', jsonb_build_object('user_id', p_user_id), null, p_actor);
  else
    insert into public.admin_users (user_id, role_key, full_name, invited_by)
    values (p_user_id, p_role_key, nullif(trim(p_full_name), ''), p_actor);
    perform private.admin_log('admin_user_invited', jsonb_build_object('user_id', p_user_id, 'role_key', p_role_key,
                              'email', (select email from auth.users where id = p_user_id)), null, p_actor);
  end if;
  return jsonb_build_object('ok', true, 'user_id', p_user_id);
end $$;

create or replace function public.svc_admin_set_active(p_user_id uuid, p_active boolean, p_actor uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if not public.svc_admin_has(p_actor, 'users.manage') then raise exception 'forbidden' using errcode = '42501'; end if;
  return private.admin_set_active_core(p_actor, p_user_id, p_active);
end $$;

create or replace function public.svc_admin_log(p_action text, p_input jsonb, p_actor uuid)
returns void language sql security definer set search_path = '' as $$
  select private.admin_log(p_action, p_input, null, p_actor)
$$;

-- grants
revoke all on function public.admin_me(), public.admin_list_permissions(), public.admin_list_roles(),
                       public.admin_upsert_role(text, text, text, text[]), public.admin_list_users(),
                       public.admin_set_user_role(uuid, text), public.admin_set_user_active(uuid, boolean),
                       public.admin_audit_log(integer, timestamptz, text)
  from public, anon;
grant execute on function public.admin_me(), public.admin_list_permissions(), public.admin_list_roles(),
                          public.admin_upsert_role(text, text, text, text[]), public.admin_list_users(),
                          public.admin_set_user_role(uuid, text), public.admin_set_user_active(uuid, boolean),
                          public.admin_audit_log(integer, timestamptz, text)
  to authenticated, service_role;
revoke all on function public.svc_admin_has(uuid, text), public.svc_admin_lookup_email(text), public.svc_admin_can_grant(uuid, text),
                       public.svc_admin_register(uuid, text, text, uuid), public.svc_admin_set_active(uuid, boolean, uuid),
                       public.svc_admin_log(text, jsonb, uuid)
  from public, anon, authenticated;
grant execute on function public.svc_admin_has(uuid, text), public.svc_admin_lookup_email(text), public.svc_admin_can_grant(uuid, text),
                          public.svc_admin_register(uuid, text, text, uuid), public.svc_admin_set_active(uuid, boolean, uuid),
                          public.svc_admin_log(text, jsonb, uuid)
  to service_role;


-- ─────────────────────────────────────────────────────────────────────────────────────
-- 9. PERMISSION WRAPPERS FOR THE EXISTING ADMIN RPCs
--    public.<fn>(sig)  →  private.<fn>_core(sig)  (ALTER ... RENAME + SET SCHEMA; body untouched)
--    new public.<fn>(sig): guard → call core (→ optional audit line) ; same args/defaults/return type.
-- ─────────────────────────────────────────────────────────────────────────────────────
do $wrap$
declare
  m record; v_core regprocedure; v_old regprocedure; v_args text; v_n int; v_retset boolean; v_res text; v_rettype text;
  v_call text; v_body text; v_done text[] := '{}'; v_skipped text[] := '{}';
begin
  for m in select * from (values
    -- fname,                     signature,                                                   guard (plpgsql),                                                          audit input (null = core logs itself / read-only)
    ('admin_import_orders',       'jsonb, uuid',                                                $g$perform private.require_perm('import.run');$g$,                        $l$jsonb_build_object('rows', case when jsonb_typeof($1) = 'array' then jsonb_array_length($1) end)$l$),
    ('admin_import_products',     'jsonb',                                                      $g$perform private.require_any_perm(array['import.run','catalog.edit']);$g$, $l$jsonb_build_object('rows', case when jsonb_typeof($1) = 'array' then jsonb_array_length($1) end)$l$),
    ('admin_import_bulk',         'jsonb',                                                      $g$perform private.require_perm('import.run');$g$,                        $l$jsonb_build_object('rows', case when jsonb_typeof($1) = 'array' then jsonb_array_length($1) end)$l$),
    ('admin_upsert_partner',      'text, text, public.tenant_type, text, character, numeric, text', $g$perform private.require_perm('partners.edit');$g$,                  $l$jsonb_build_object('name', $1, 'slug', $2, 'type', $3::text, 'share_pct', $6)$l$),
    ('admin_refund_to_wallet',    'uuid, text',                                                 $g$perform private.require_perm('refunds.approve');$g$,                   $l$jsonb_build_object('order_id', $1, 'reason', $2)$l$),
    ('admin_refund_order',        'uuid, text, numeric, text',                                  $g$perform private.require_perm(case when $2 = 'card' then 'refunds.request' else 'refunds.approve' end);$g$, null),
    ('admin_wallet_lookup',       'text',                                                       $g$perform private.require_perm('wallet.view');$g$,                       $l$jsonb_build_object('email', $1)$l$),
    ('admin_adjust_wallet',       'uuid, numeric, text',                                        $g$perform private.require_perm('wallet.adjust');$g$,                     null),
    ('admin_list_promos',         '',                                                           $g$perform private.require_any_perm(array['promos.manage','wallet.view','reports.view']);$g$, null),
    ('admin_upsert_promo',        'jsonb',                                                      $g$perform private.require_perm('promos.manage');$g$,                     null),
    ('admin_delete_promo',        'uuid',                                                       $g$perform private.require_perm('promos.manage');$g$,                     null),
    ('admin_wallet_settings',     '',                                                           $g$perform private.require_any_perm(array['settings.edit','wallet.view','promos.manage','reports.view']);$g$, null),
    ('admin_set_wallet_setting',  'text, numeric',                                              $g$perform private.require_perm('settings.edit');$g$,                     null),
    ('admin_run_cashback_expiry', '',                                                           $g$perform private.require_perm('settings.edit');$g$,                     null),
    ('admin_wallet_report',       'integer',                                                    $g$perform private.require_any_perm(array['reports.view','wallet.view','finance.export']);$g$, null)
  ) as t(fname, sig, guard, audit)
  loop
    v_core := to_regprocedure(format('private.%I(%s)', m.fname || '_core', m.sig));
    if v_core is null then
      v_old := to_regprocedure(format('public.%I(%s)', m.fname, m.sig));
      if v_old is null then
        raise warning '030: public.%(%) not found — wrapper skipped (verify signature, V3)', m.fname, m.sig;
        v_skipped := v_skipped || m.fname;
        continue;
      end if;
      if to_regprocedure(format('public.%I(%s)', m.fname || '_core', m.sig)) is not null then
        raise exception '030: public.%_core(%) already exists — resolve manually', m.fname, m.sig;
      end if;
      execute format('alter function public.%I(%s) rename to %I', m.fname, m.sig, m.fname || '_core');
      execute format('alter function public.%I(%s) set schema private', m.fname || '_core', m.sig);
      v_core := to_regprocedure(format('private.%I(%s)', m.fname || '_core', m.sig));
    end if;
    execute format('revoke all on function %s from public, anon, authenticated', v_core::text);

    select pg_get_function_arguments(p.oid), p.pronargs, p.proretset, pg_get_function_result(p.oid), format_type(p.prorettype, null)
      into v_args, v_n, v_retset, v_res, v_rettype
      from pg_proc p where p.oid = v_core;
    if exists (select 1 from pg_proc p where p.oid = v_core and p.proargmodes is not null and not v_retset) then
      raise exception '030: %_core has OUT parameters — adapt wrapper', m.fname;
    end if;
    v_call := format('private.%I(%s)', m.fname || '_core',
                     coalesce((select string_agg('$' || i, ', ' order by i) from generate_series(1, v_n) i), ''));

    if v_retset then
      v_body := format('begin %s return query select * from %s; %s end', m.guard, v_call,
                       case when m.audit is null then '' else format('perform private.admin_log(%L, %s);', m.fname, m.audit) end);
    elsif v_rettype = 'void' then
      v_body := format('begin %s perform %s; %s end', m.guard, v_call,
                       case when m.audit is null then '' else format('perform private.admin_log(%L, %s);', m.fname, m.audit) end);
    elsif m.audit is null then
      v_body := format('begin %s return %s; end', m.guard, v_call);
    else
      v_body := format('declare v_result %s; begin %s v_result := %s; perform private.admin_log(%L, %s); return v_result; end',
                       v_rettype, m.guard, v_call, m.fname, m.audit);
    end if;

    execute format('create or replace function public.%I(%s) returns %s language plpgsql security definer set search_path = '''' '
                   'as $fn$ %s $fn$', m.fname, v_args, v_res, v_body);
    execute format('revoke all on function public.%I(%s) from public, anon', m.fname, m.sig);
    execute format('grant execute on function public.%I(%s) to authenticated, service_role', m.fname, m.sig);
    execute format('comment on function public.%I(%s) is %L', m.fname, m.sig,
                   '030 RBAC wrapper: permission check, then private.' || m.fname || '_core');
    v_done := v_done || m.fname;
  end loop;
  raise notice '030 wrappers: wrapped=% skipped=%', v_done, v_skipped;
end
$wrap$;

-- =====================================================================================
-- After applying: get_advisors(security). Expected INFO only: "RLS enabled, no policy" on admin_* tables
-- (intended: RPC-only access).
-- =====================================================================================
