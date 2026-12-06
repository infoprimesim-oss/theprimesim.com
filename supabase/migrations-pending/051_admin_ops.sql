-- =====================================================================================
-- 051_admin_ops.sql — Admin console operations: dashboard KPIs, orders, customers, eSIMs,
-- support queue, refund queue, partners & settlement, reports centre, supplier API settings,
-- site content, reseller portal, audit search, export log, calling / platform settings.
-- Owner: admin-ops agent. PENDING: orchestrator applies with apply_migration AFTER 010, 020, 030, 040
-- (and 003/011 views). Idempotent: safe to re-run. NO DROP, NO DELETE (also not inside functions).
-- Test: supabase/tests/051_admin_ops_test.sql  ->  ends with the exception "ADMIN OPS TESTS PASSED".
-- =====================================================================================
--
-- WRITTEN WITHOUT DB ACCESS. Every table/column used below was looked up in the repo; the source is
-- listed so the orchestrator can verify quickly. Section 0 (preflight) checks all "hard" columns and
-- helper functions and aborts with ONE message listing everything that is missing.
--
-- HARD DEPENDENCIES (referenced by name in SQL; evidence in brackets)
--   orders        id, order_no, customer_id, tenant_id, channel, status, gross_usd, discount_usd,
--                 payment_fee_usd, tax_usd, paid_at, completed_at, created_at, promo_code_id
--                 [003/011 views, 010 (adds discount_usd, promo_code_id; admin_wallet_lookup), 040 preflight,
--                  scripts/build_import.py]
--   order_items   id, order_id, product_id, quantity, unit_price_usd, unit_cost_usd      [003, 010, build_import.py]
--   products      id, name, countries, data_mb, validity_days, retail_price_usd, is_active [003]
--   payments      id, order_id, customer_id, provider, provider_ref, amount_usd, status, created_at,
--                 updated_at, refund_status, refunded_usd        [010 statements + header; functions/payments]
--   refunds, promo_codes, promo_redemptions, wallet_ledger (+expires_at)                  [010 DDL]
--   customers     id, tenant_id, auth_user_id, email, full_name, country_iso2, referral_code,
--                 referred_by, created_at                [010, 010 test, 020/040 preflights]
--   tenants       id, name, slug, type, market, partner_share_pct, created_at
--                 [003, build_import.py, admin/app/(console)/partners]
--   bulk_batches  (only through v_sales_ledger)                                           [003/011]
--   esims         tenant_id, order_item_id, product_id, iccid, status, data_total_mb, data_used_mb,
--                 installed_at, created_at            [003 v_usage_breakage, 010, 040, build_import.py]
--   tickets       id, case_no, customer_id, tenant_id, subject, category, status, priority, assignee,
--                 handled_by_ai, created_at, resolved_at  [003 v_support_health, admin support screen (live)]
--   ticket_messages id, ticket_id, author, body, created_at   [031 (table), admin/web support screens (live)]
--   agent_actions agent, action, input, rationale, status, approved_by, executed_at       [010/020/030/040 preflights]
--   admin_users, admin_roles, admin_permissions + private.require_perm / require_any_perm / admin_log /
--                 admin_has / admin_has_any / admin_perms_of / admin_is_owner_uid / admin_check_target   [030]
--   private.w2_balance, w2_post, w2_paid_usd, w2_card_paid, w2_refunded_usd, w2_tier, w2_expiring,
--                 w2_wallet_fifo, public.admin_wallet_lookup(text)                         [010]
--   user_handles, call_sessions                                                           [020]
--   views v_sales_ledger, v_partner_settlement_monthly, v_support_health                  [003, 011]
--   public.reply_ticket(p_ticket, p_body)  — called by name with named arguments          [console + web (live)]
--
-- SOFT DEPENDENCIES (read through to_jsonb(row) ->> 'col' or guarded by to_regclass: a missing one
-- yields null / an empty section, never an error)
--   products.destination, products.cost_is_estimate, products.coverage      [build_import.py, 040]
--   customers.phone, customers.legacy_source                                 [020 header, build_import.py]
--   orders.legacy_source                                                     [build_import.py]
--   esims.expires_at, activated_at, activation_code, ios_install_url, smdp_address, matching_id
--                                                                            [web/app/esims, functions/support-ai (live)]
--   payments.purpose, payments.raw ->> 'livemode'                            [functions/payments]
--   suppliers (code/slug, name, status, priority)                            [build_import.py, CLAUDE.md]
--   reviews                                                                  [040]
--   v_monthly_overview (month, orders, successful, failed, revenue_usd, lost_usd, free_or_partner)
--                                                                            [old dashboard screen (live); not in repo SQL]
--   email_outbox — owned by feat/email, NOT in this repo branch. private.ops_enqueue_email() inspects its
--                  columns at run time (recipient: to_email|recipient|recipient_email|email|to_address|to;
--                  template: template|template_key|kind|type|email_type|event; payload: payload|data|vars|
--                  variables|params|context; optional order_id, customer_id, locale|lang|language).
--                  Template key = settings.email_template_esim_resend (default 'esim_delivery').
--
-- !!! ASSUMPTIONS TO VERIFY LIVE (orchestrator) !!!
--  A1  settings lives in public or private with columns (key text, value jsonb)  — same as 010/020.
--  A2  tickets.assignee accepts 'human' (console filter uses it); tickets.status has 'open', 'in_progress',
--      'waiting_customer' and one of 'resolved'|'closed'|'solved'|'done' (first existing label is used when the
--      column is an enum); tickets.priority has 'urgent' or 'high'. Enum or text both work (labels are looked
--      up in pg_enum at run time; writes use literals so the column type coerces them).
--  A3  public.reply_ticket(p_ticket uuid, p_body text): for an active admin (aal2) it stores the message as
--      support agent. admin_ticket_reply() only adds the support.reply check + audit + auto-assignment.
--      NOTE: reply_ticket itself still accepts ANY active admin when called directly through the API.
--  A4  admin_order_cancel(): a 'pending' order can only have 'pending' card payments and (optionally)
--      succeeded 'wallet' payments. Pending payments are set to 'failed', the wallet part is posted back
--      (private.w2_post kind 'refund' + refunds row), order -> 'cancelled'. If a Stripe Checkout session was
--      attached in the last 25 h the call is refused unless p_force = true, because the customer could still
--      pay that session; what svc_confirm_payment does for a 'failed' payment / 'cancelled' order is unknown
--      here (expected: it refuses). Expiring the Stripe session needs a payments edge-function action (open item).
--  A5  Function owner (postgres) bypasses RLS and may read auth.users (as in 010/030).
--  A6  Day / month boundaries of all reports use settings.report_timezone (default 'Europe/Istanbul'), set
--      with a transaction-local set_config('TimeZone', ...) at the start of each report RPC. Views evaluated
--      inside these RPCs therefore use local days; the same views read directly through the API use UTC.
--  A7  v_sales_ledger is the single source of revenue / cost / profit (paid, provisioning, completed orders +
--      bulk batches; revenue net of promo discounts per 011). Fully refunded orders drop out of it; partial
--      refunds are NOT subtracted (shown separately in the refunds report).
--  A8  esims has no dependable primary-key name in the repo: ICCID is used as the identifier.
--
-- PERMISSIONS (all from 030; nothing new is added to the catalogue)
--   dashboard.view  admin_dashboard_kpis          orders.view   admin_orders_search / admin_order_detail
--   orders.edit     admin_order_cancel            esims.manage  admin_order_resend_esim, eSIM activation data
--   customers.view  admin_customers_search / admin_customer_detail  (customers.pii = clear e-mail / name / phone)
--   esims.view      admin_esims_search / admin_esim_detail
--   support.view    admin_tickets_search / admin_ticket_detail     support.reply  assign / reply / status / escalate
--   refunds.approve | refunds.request | wallet.view   admin_refunds_queue        wallet.view  admin_customer_wallet
--   partners.view | partners.edit | settlement.view   admin_partners_list        partners.edit  admin_partner_set_archived
--   settlement.view admin_report_settlement       reports.view  admin_report_* (calling also calling.manage)
--   supplier_api.manage  admin_supplier_config_get / _set
--   content.web.edit / content.app.edit   admin_site_content_*      (anon)  public_site_content
--   reseller.portal admin_reseller_*  (tenant = admin_users.tenant_id; staff with settlement.view may preview a tenant)
--   users.manage    admin_user_tenants / admin_set_user_tenant      audit.view  admin_audit_search
--   finance.export | reports.view   admin_log_export   (+ reseller.portal for reports named 'reseller…')
--   settings.edit | calling.manage  admin_platform_settings, admin_set_calling_setting (calling.manage),
--                                   admin_set_platform_setting (settings.edit)
-- =====================================================================================


-- ─────────────────────────────────────────────────────────────────────────────────────
-- 0. PREFLIGHT
-- ─────────────────────────────────────────────────────────────────────────────────────
do $pre$
declare m record; v_missing text[] := '{}'; f text;
begin
  for m in select * from (values
    ('orders',          array['id','order_no','customer_id','tenant_id','channel','status','gross_usd','discount_usd',
                              'payment_fee_usd','tax_usd','paid_at','completed_at','created_at','promo_code_id']),
    ('order_items',     array['id','order_id','product_id','quantity','unit_price_usd','unit_cost_usd']),
    ('products',        array['id','name','countries','data_mb','validity_days','retail_price_usd','is_active']),
    ('payments',        array['id','order_id','customer_id','provider','provider_ref','amount_usd','status','created_at',
                              'updated_at','refund_status','refunded_usd']),
    ('refunds',         array['id','order_id','customer_id','payment_id','method','amount_usd','status','reason','clawback_usd',
                              'clawback_shortfall_usd','stripe_refund_id','error','requested_by','created_at','confirmed_at']),
    ('promo_codes',     array['id','code','type','value','active','tenant_id','starts_at','ends_at','max_uses']),
    ('promo_redemptions', array['id','promo_id','customer_id','order_id','tenant_id','discount_usd','bonus_cashback_pct','created_at']),
    ('wallet_ledger',   array['id','customer_id','amount_usd','kind','order_id','note','created_at','expires_at']),
    ('customers',       array['id','tenant_id','auth_user_id','email','full_name','country_iso2','referral_code','referred_by','created_at']),
    ('tenants',         array['id','name','slug','type','market','partner_share_pct','created_at']),
    ('esims',           array['tenant_id','order_item_id','product_id','iccid','status','data_total_mb','data_used_mb','installed_at','created_at']),
    ('tickets',         array['id','case_no','customer_id','tenant_id','subject','category','status','priority','assignee',
                              'handled_by_ai','created_at','resolved_at']),
    ('ticket_messages', array['id','ticket_id','author','body','created_at']),
    ('agent_actions',   array['agent','action','input','rationale','status','approved_by','executed_at']),
    ('admin_users',     array['user_id','role_key','full_name','active','tenant_id']),
    ('user_handles',    array['customer_id','handle']),
    ('call_sessions',   array['id','caller_id','kind','status','answered_at','ended_at','end_reason','caller_country','created_at']),
    ('v_sales_ledger',  array['source','source_id','tenant_id','channel','sale_date','units','gross_usd','cost_usd','fees_usd','net_profit_usd']),
    ('v_partner_settlement_monthly', array['month','tenant_id','tenant','tenant_type','market','transactions','units','gross_usd','cost_usd',
                              'fees_usd','net_profit_usd','partner_payout_usd','primesim_profit_usd','net_margin_pct']),
    ('v_support_health', array['month','tenant_id','category','tickets','ai_handled','ai_share_pct','avg_resolution_hours'])
  ) as t(tbl, cols)
  loop
    if to_regclass('public.' || m.tbl) is null then
      v_missing := v_missing || ('relation public.' || m.tbl);
    else
      v_missing := v_missing || coalesce((
        select array_agg('public.' || m.tbl || '.' || c) from unnest(m.cols) c
         where not exists (select 1 from information_schema.columns i
                            where i.table_schema = 'public' and i.table_name = m.tbl and i.column_name = c)), '{}');
    end if;
  end loop;
  foreach f in array array[
    'private.require_perm(text)', 'private.require_any_perm(text[])', 'private.require_admin()', 'private.admin_log(text,jsonb,text,uuid)',
    'private.admin_has(text)', 'private.admin_has_any(text[])', 'private.admin_perms_of(uuid)', 'private.admin_is_owner_uid(uuid)',
    'private.admin_check_target(uuid,uuid)', 'private.w2_balance(uuid)', 'private.w2_post(uuid,numeric,text,uuid,text)',
    'private.w2_paid_usd(uuid)', 'private.w2_card_paid(uuid)', 'private.w2_refunded_usd(uuid)', 'private.w2_tier(uuid,uuid)',
    'private.w2_expiring(uuid)', 'private.w2_wallet_fifo(uuid)', 'public.admin_wallet_lookup(text)', 'auth.uid()', 'auth.jwt()'] loop
    if to_regprocedure(f) is null then v_missing := v_missing || ('function ' || f); end if;
  end loop;
  if to_regclass('public.settings') is null and to_regclass('private.settings') is null then
    v_missing := v_missing || 'relation settings (public or private)'::text;
  end if;
  if not exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'reply_ticket'
                   and p.proargnames @> array['p_ticket','p_body']) then
    v_missing := v_missing || 'function public.reply_ticket(p_ticket, p_body)'::text;
  end if;
  if array_length(v_missing, 1) > 0 then
    raise exception '051 preflight: missing % — apply 003/010/011/020/030/040 first or adapt 051', array_to_string(v_missing, ', ');
  end if;
end
$pre$;


-- ─────────────────────────────────────────────────────────────────────────────────────
-- 1. SCHEMA (additive only)
-- ─────────────────────────────────────────────────────────────────────────────────────
-- Storefront / app content edited in the console (campaign ticker items, home banners, app announcements).
create table if not exists public.site_content (
  id          uuid primary key default gen_random_uuid(),
  key         text not null check (key ~ '^[a-z][a-z0-9_]{1,39}$'),          -- 'marquee' | 'home_banner' | 'app_announcement'
  locale      text not null check (locale ~ '^[a-z]{2}$'),
  value       jsonb not null default '{}'::jsonb check (jsonb_typeof(value) = 'object'),
  active      boolean not null default true,
  sort        integer not null default 0,
  starts_at   timestamptz,
  ends_at     timestamptz,
  archived_at timestamptz,                                                    -- "removed" (soft: nothing is ever deleted)
  created_by  uuid,
  created_at  timestamptz not null default now(),
  updated_by  uuid,
  updated_at  timestamptz not null default now(),
  constraint site_content_window check (ends_at is null or starts_at is null or ends_at > starts_at)
);
create index if not exists site_content_lookup_idx on public.site_content (key, locale, sort) where archived_at is null;
comment on table public.site_content is 'Console-managed storefront/app content. Read by anyone through public_site_content(locale); written only by admin_site_content_* RPCs.';

-- Console-only state of a support ticket (who took it, second-level escalation). Kept beside tickets so the
-- customer-readable tickets table does not change.
create table if not exists public.ticket_ops (
  ticket_id         uuid primary key references public.tickets(id) on delete cascade,
  assigned_admin    uuid references auth.users(id) on delete set null,
  assigned_at       timestamptz,
  assigned_by       uuid,
  escalated_at      timestamptz,
  escalated_by      uuid,
  escalation_reason text,
  updated_at        timestamptz not null default now()
);
create index if not exists ticket_ops_admin_idx on public.ticket_ops (assigned_admin) where assigned_admin is not null;
comment on table public.ticket_ops is 'Admin console: ticket assignment + escalation. RPC-only (admin_ticket_*).';

alter table public.site_content enable row level security;
alter table public.ticket_ops   enable row level security;
revoke all on public.site_content, public.ticket_ops from public, anon, authenticated;
grant all on public.site_content, public.ticket_ops to service_role;

-- Partner "removal" = archive flag (history and settlement stay intact).
alter table public.tenants add column if not exists archived_at timestamptz;
comment on column public.tenants.archived_at is 'Admin console: archived partner (hidden from pickers; sales history kept).';

-- Search / report indexes. Created only when no index already starts with the same column.
do $ix$
declare m record;
begin
  for m in select * from (values
    ('orders',        'created_at',    'ops_orders_created_idx',       '(created_at desc)'),
    ('orders',        'customer_id',   'ops_orders_customer_idx',      '(customer_id)'),
    ('order_items',   'order_id',      'ops_order_items_order_idx',    '(order_id)'),
    ('esims',         'order_item_id', 'ops_esims_order_item_idx',     '(order_item_id)'),
    ('esims',         'created_at',    'ops_esims_created_idx',        '(created_at desc)'),
    ('payments',      'order_id',      'ops_payments_order_idx',       '(order_id)'),
    ('tickets',       'customer_id',   'ops_tickets_customer_idx',     '(customer_id)'),
    ('tickets',       'created_at',    'ops_tickets_created_idx',      '(created_at desc)'),
    ('ticket_messages','ticket_id',    'ops_ticket_messages_ticket_idx','(ticket_id, created_at)'),
    ('agent_actions', 'executed_at',   'ops_agent_actions_executed_idx','(executed_at desc)')
  ) as t(tbl, col, idx, def)
  loop
    if not exists (select 1 from pg_index i join pg_attribute a on a.attrelid = i.indrelid and a.attnum = i.indkey[0]
                    where i.indrelid = ('public.' || m.tbl)::regclass and a.attname = m.col) then
      execute format('create index if not exists %I on public.%I %s', m.idx, m.tbl, m.def);
    end if;
  end loop;
  if not exists (select 1 from pg_indexes where schemaname = 'public' and tablename = 'customers' and indexdef ilike '%lower%email%') then
    create index if not exists ops_customers_email_lower_idx on public.customers (lower(email));
  end if;
end
$ix$;


-- ─────────────────────────────────────────────────────────────────────────────────────
-- 2. HELPERS (private; not exposed through the API)
-- ─────────────────────────────────────────────────────────────────────────────────────
-- settings reader / writer for whichever schema the settings table lives in (as 010 / 020)
do $gen$
declare s_schema text := case when to_regclass('private.settings') is not null then 'private' else 'public' end;
begin
  execute format($f$
    create or replace function private.ops_setting(p_key text) returns jsonb
    language sql stable security definer set search_path = '' as $b$
      select value from %1$I.settings where key = p_key $b$ $f$, s_schema);
  execute format($f$
    create or replace function private.ops_setting_set(p_key text, p_value jsonb) returns void
    language plpgsql security definer set search_path = '' as $b$
    begin
      if exists (select 1 from %1$I.settings where key = p_key) then
        update %1$I.settings set value = p_value where key = p_key;
      else
        insert into %1$I.settings (key, value) values (p_key, p_value);
      end if;
    end $b$ $f$, s_schema);
end
$gen$;

create or replace function private.ops_setting_text(p_key text, p_default text default null)
returns text language sql stable security definer set search_path = '' as $$
  select coalesce(nullif(private.ops_setting(p_key) #>> '{}', ''), p_default)
$$;

-- Report time zone: local day / month boundaries for every report RPC (transaction-local).
create or replace function private.ops_set_tz()
returns text language plpgsql security definer set search_path = '' as $$
declare v text := private.ops_setting_text('report_timezone', 'Europe/Istanbul');
begin
  begin
    perform set_config('TimeZone', v, true);
  exception when others then
    v := 'Europe/Istanbul';
    perform set_config('TimeZone', v, true);
  end;
  return v;
end $$;

-- Date range with defaults (last 30 days), swapped when reversed, capped to p_max_days.
create or replace function private.ops_range(p_from date, p_to date, p_max_days integer default 1830,
                                             out d_from date, out d_to date)
language plpgsql stable set search_path = '' as $$
begin
  d_to := coalesce(p_to, current_date);
  d_from := coalesce(p_from, d_to - 29);
  if d_from > d_to then select d_to, d_from into d_from, d_to; end if;
  if d_to - d_from > p_max_days then
    raise exception 'range_too_long' using detail = format('Choose at most %s days.', p_max_days);
  end if;
end $$;

create or replace function private.ops_limit(p_limit integer, p_default integer default 50, p_max integer default 200)
returns integer language sql immutable set search_path = '' as $$
  select least(greatest(coalesce(p_limit, p_default), 1), p_max)
$$;

-- ILIKE pattern for a user-typed fragment (%, _ and \ are taken literally)
create or replace function private.ops_like(p_q text)
returns text language sql immutable set search_path = '' as $$
  select '%' || replace(replace(replace(p_q, '\', '\\'), '%', '\%'), '_', '\_') || '%'
$$;

create or replace function private.ops_uuid(p text)
returns uuid language plpgsql immutable set search_path = '' as $$
begin
  if p ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then return p::uuid; end if;
  return null;
end $$;

-- PII masking (customers.pii missing): a***@example.com / A*** Y*** / ***47
create or replace function private.ops_mask_email(p text)
returns text language sql immutable set search_path = '' as $$
  select case when p is null or btrim(p) = '' then p
              when position('@' in p) < 2 then '***'
              else left(p, 1) || '***@' || split_part(p, '@', 2) end
$$;
create or replace function private.ops_mask_name(p text)
returns text language sql immutable set search_path = '' as $$
  select case when p is null or btrim(p) = '' then p
              else (select string_agg(left(w, 1) || '***', ' ') from regexp_split_to_table(btrim(p), '\s+') w) end
$$;
create or replace function private.ops_mask_phone(p text)
returns text language sql immutable set search_path = '' as $$
  select case when p is null or btrim(p) = '' then p
              else '***' || right(regexp_replace(p, '\D', '', 'g'), 2) end
$$;
create or replace function private.ops_email(p text, p_pii boolean)
returns text language sql immutable set search_path = '' as $$
  select case when p_pii then p else private.ops_mask_email(p) end
$$;
create or replace function private.ops_name(p text, p_pii boolean)
returns text language sql immutable set search_path = '' as $$
  select case when p_pii then p else private.ops_mask_name(p) end
$$;

-- Destination label of a product: products.destination when the column exists, else the part of the plan
-- name before " · " (same rule as 040).
create or replace function private.ops_destination(p public.products)
returns text language sql stable set search_path = '' as $$
  select coalesce(nullif(to_jsonb(p) ->> 'destination', ''), nullif(btrim(split_part(p.name, '·', 1)), ''), p.name)
$$;

-- First candidate that is a valid value of table.column (enum labels looked up; plain text: first candidate).
create or replace function private.ops_col_label(p_table regclass, p_column text, p_candidates text[])
returns text language plpgsql stable security definer set search_path = '' as $$
declare v_typ oid; v text;
begin
  select a.atttypid into v_typ from pg_catalog.pg_attribute a
   where a.attrelid = p_table and a.attname = p_column and not a.attisdropped;
  if v_typ is null then return null; end if;
  if exists (select 1 from pg_catalog.pg_type t where t.oid = v_typ and t.typtype = 'e') then
    select u.c into v from unnest(p_candidates) with ordinality u(c, o)
     where exists (select 1 from pg_catalog.pg_enum e where e.enumtypid = v_typ and e.enumlabel = u.c)
     order by u.o limit 1;
    return v;
  end if;
  return p_candidates[1];
end $$;

-- All values of table.column for filter pickers: enum labels, else the given fallback.
create or replace function private.ops_col_values(p_table regclass, p_column text, p_fallback text[])
returns text[] language plpgsql stable security definer set search_path = '' as $$
declare v_typ oid; v text[];
begin
  select a.atttypid into v_typ from pg_catalog.pg_attribute a
   where a.attrelid = p_table and a.attname = p_column and not a.attisdropped;
  if v_typ is not null and exists (select 1 from pg_catalog.pg_type t where t.oid = v_typ and t.typtype = 'e') then
    select array_agg(e.enumlabel::text order by e.enumsortorder) into v from pg_catalog.pg_enum e where e.enumtypid = v_typ;
    return coalesce(v, p_fallback);
  end if;
  return p_fallback;
end $$;

create or replace function private.ops_is_paid(p_status text)
returns boolean language sql immutable set search_path = '' as $$
  select p_status in ('paid', 'provisioning', 'completed')
$$;

create or replace function private.ops_admin_label(p_uid uuid)
returns text language sql stable security definer set search_path = '' as $$
  select coalesce((select nullif(btrim(a.full_name), '') from public.admin_users a where a.user_id = p_uid),
                  (select u.email::text from auth.users u where u.id = p_uid))
$$;

-- Sales KPIs of a period from v_sales_ledger (+ eSIMs issued). p_tenant = one partner only.
create or replace function private.ops_sales_kpi(p_from date, p_to date, p_tenant uuid default null)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'from', p_from, 'to', p_to,
    'revenue_usd', round(coalesce(sum(l.gross_usd), 0), 2),
    'orders', count(*) filter (where l.source = 'order'),
    'bulk_batches', count(*) filter (where l.source <> 'order'),
    'units', coalesce(sum(l.units), 0),
    'cost_usd', round(coalesce(sum(l.cost_usd), 0), 2),
    'fees_usd', round(coalesce(sum(l.fees_usd), 0), 2),
    'net_profit_usd', round(coalesce(sum(l.net_profit_usd), 0), 2),
    'margin_pct', round(100 * sum(l.net_profit_usd) / nullif(sum(l.gross_usd), 0), 1),
    'esims', (select count(*) from public.esims e
               where e.created_at >= p_from and e.created_at < p_to + 1 and (p_tenant is null or e.tenant_id = p_tenant)),
    'esims_installed', (select count(*) from public.esims e
               where e.created_at >= p_from and e.created_at < p_to + 1 and e.installed_at is not null
                 and (p_tenant is null or e.tenant_id = p_tenant)))
    from public.v_sales_ledger l
   where l.sale_date between p_from and p_to and (p_tenant is null or l.tenant_id = p_tenant)
$$;

-- Tenant a reseller-portal call is scoped to. A user bound to a tenant (admin_users.tenant_id) ALWAYS gets
-- that tenant; unbound staff with settlement.view may preview any tenant; everyone else is refused.
create or replace function private.ops_reseller_tenant(p_tenant uuid default null)
returns uuid language plpgsql stable security definer set search_path = '' as $$
declare v_own uuid;
begin
  select a.tenant_id into v_own from public.admin_users a where a.user_id = auth.uid() and a.active;
  if v_own is not null then
    if p_tenant is not null and p_tenant <> v_own then
      raise exception 'forbidden' using errcode = '42501', detail = 'Reseller users only see their own partner account.';
    end if;
    return v_own;
  end if;
  if not private.admin_has('settlement.view') then
    raise exception 'no_tenant_assigned' using errcode = '42501',
      detail = 'This reseller user is not linked to a partner yet. Ask the owner to set it in Users.';
  end if;
  if p_tenant is null or not exists (select 1 from public.tenants t where t.id = p_tenant) then
    raise exception 'tenant_required' using detail = 'Choose a partner to preview.';
  end if;
  return p_tenant;
end $$;

-- Queue an e-mail in public.email_outbox when that table exists (feat/email). Columns are discovered at run
-- time; any mismatch is reported in the result instead of failing the caller.
create or replace function private.ops_enqueue_email(p_template text, p_to text, p_payload jsonb,
                                                     p_order uuid default null, p_customer uuid default null,
                                                     p_locale text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_cols text[]; v_to text; v_tpl text; v_pl text; v_loc text; v_names text[]; v_vals text[];
begin
  if to_regclass('public.email_outbox') is null then
    return jsonb_build_object('queued', false, 'reason', 'no_outbox');
  end if;
  if coalesce(btrim(p_to), '') = '' then return jsonb_build_object('queued', false, 'reason', 'no_recipient'); end if;
  select array_agg(a.attname::text) into v_cols from pg_catalog.pg_attribute a
   where a.attrelid = 'public.email_outbox'::regclass and a.attnum > 0 and not a.attisdropped;
  select u.c into v_to  from unnest(array['to_email','recipient','recipient_email','email','to_address','to']) with ordinality u(c, o)
   where u.c = any(v_cols) order by u.o limit 1;
  select u.c into v_tpl from unnest(array['template','template_key','kind','type','email_type','event']) with ordinality u(c, o)
   where u.c = any(v_cols) order by u.o limit 1;
  select u.c into v_pl  from unnest(array['payload','data','vars','variables','params','context']) with ordinality u(c, o)
   where u.c = any(v_cols) order by u.o limit 1;
  select u.c into v_loc from unnest(array['locale','lang','language']) with ordinality u(c, o)
   where u.c = any(v_cols) order by u.o limit 1;
  if v_to is null or v_tpl is null then
    return jsonb_build_object('queued', false, 'reason', 'outbox_schema_unknown', 'columns', to_jsonb(v_cols));
  end if;
  v_names := array[format('%I', v_to), format('%I', v_tpl)];
  v_vals  := array[format('%L', btrim(p_to)), format('%L', p_template)];
  if v_pl is not null then
    v_names := v_names || format('%I', v_pl); v_vals := v_vals || format('%L::jsonb', coalesce(p_payload, '{}'::jsonb)::text);
  end if;
  if 'order_id' = any(v_cols) and p_order is not null then
    v_names := v_names || 'order_id'::text; v_vals := v_vals || format('%L::uuid', p_order);
  end if;
  if 'customer_id' = any(v_cols) and p_customer is not null then
    v_names := v_names || 'customer_id'::text; v_vals := v_vals || format('%L::uuid', p_customer);
  end if;
  if v_loc is not null and p_locale is not null then
    v_names := v_names || format('%I', v_loc); v_vals := v_vals || format('%L', p_locale);
  end if;
  begin
    execute format('insert into public.email_outbox (%s) values (%s)', array_to_string(v_names, ', '), array_to_string(v_vals, ', '));
  exception when others then
    return jsonb_build_object('queued', false, 'reason', 'outbox_insert_failed', 'detail', sqlerrm);
  end;
  return jsonb_build_object('queued', true, 'template', p_template);
end $$;


-- ─────────────────────────────────────────────────────────────────────────────────────
-- 3. FILTER FACETS + DASHBOARD
-- ─────────────────────────────────────────────────────────────────────────────────────
create or replace function public.admin_ops_meta()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_tz text;
begin
  perform private.require_admin();
  v_tz := private.ops_set_tz();
  return jsonb_build_object(
    'timezone', v_tz, 'today', current_date,
    'order_statuses', to_jsonb(private.ops_col_values('public.orders', 'status',
        array['pending','paid','provisioning','completed','failed','refunded','cancelled'])),
    'channels', to_jsonb(coalesce(private.ops_col_values('public.orders', 'channel', null),
        (select array_agg(distinct o.channel::text) from public.orders o))),
    'esim_statuses', to_jsonb(private.ops_col_values('public.esims', 'status',
        array['created','installed','active','depleted','expired','cancelled'])),
    'ticket_statuses', to_jsonb(private.ops_col_values('public.tickets', 'status',
        array['open','in_progress','waiting_customer','resolved'])),
    'ticket_priorities', to_jsonb(private.ops_col_values('public.tickets', 'priority', array['urgent','high','medium','low'])),
    'tenants', case when private.admin_has_any(array['orders.view','esims.view','customers.view','partners.view','partners.edit',
                                                      'settlement.view','reports.view','promos.manage','users.manage','wallet.view'])
      then coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'slug', t.slug, 'type', t.type::text,
                                                         'archived', t.archived_at is not null) order by t.name)
                       from public.tenants t), '[]'::jsonb)
      else '[]'::jsonb end,
    'email_outbox', to_regclass('public.email_outbox') is not null);
end $$;

-- Overview: KPIs for the chosen range, the previous period of equal length, today / 7 d / 30 d,
-- daily series, channels, top destinations, partner split, support health, things waiting for action.
create or replace function public.admin_dashboard_kpis(p_from date default null, p_to date default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_tz text; v_from date; v_to date; v_today date; v_days int; v_monthly jsonb := '[]'::jsonb;
        v_partners jsonb; v_support jsonb; v_m_from date;
begin
  perform private.require_perm('dashboard.view');
  v_tz := private.ops_set_tz();
  v_today := current_date;
  select d_from, d_to into v_from, v_to from private.ops_range(p_from, p_to, 1100);
  v_days := v_to - v_from + 1;
  v_m_from := date_trunc('month', v_from)::date;

  if to_regclass('public.v_monthly_overview') is not null then
    execute $q$select coalesce(jsonb_agg(to_jsonb(m) order by m.month), '[]'::jsonb) from public.v_monthly_overview m
                where m.month >= (date_trunc('month', $1::timestamp) - interval '11 months')::date$q$
      into v_monthly using v_today;
  end if;

  if private.admin_has_any(array['settlement.view','partners.view','reports.view']) then
    select coalesce(jsonb_agg(x.j order by x.gross desc), '[]'::jsonb) into v_partners from (
      select sum(l.gross_usd) as gross, jsonb_build_object(
               'tenant_id', t.id, 'tenant', t.name, 'tenant_type', t.type::text, 'share_pct', t.partner_share_pct,
               'units', sum(l.units), 'gross_usd', round(sum(l.gross_usd), 2), 'net_profit_usd', round(sum(l.net_profit_usd), 2),
               'partner_payout_usd', round(case when t.type::text = 'house' then 0 else sum(l.net_profit_usd) * t.partner_share_pct / 100 end, 2),
               'primesim_profit_usd', round(sum(l.net_profit_usd) - case when t.type::text = 'house' then 0
                                            else sum(l.net_profit_usd) * t.partner_share_pct / 100 end, 2)) as j
        from public.v_sales_ledger l join public.tenants t on t.id = l.tenant_id
       where l.sale_date between v_from and v_to group by t.id) x;
  end if;

  if private.admin_has_any(array['support.view','reports.view']) then
    select jsonb_build_object(
      'opened', (select count(*) from public.tickets k where k.created_at >= v_from and k.created_at < v_to + 1),
      'ai_handled', (select count(*) from public.tickets k where k.created_at >= v_from and k.created_at < v_to + 1 and k.handled_by_ai),
      'avg_resolution_hours', (select round(avg(extract(epoch from (k.resolved_at - k.created_at)) / 3600)::numeric, 1)
                                 from public.tickets k where k.created_at >= v_from and k.created_at < v_to + 1 and k.resolved_at is not null),
      'open_now', (select count(*) from public.tickets k where k.status::text in ('open','in_progress','waiting_customer')),
      'needs_human_now', (select count(*) from public.tickets k where k.assignee::text = 'human' and k.status::text in ('open','in_progress')),
      'unassigned_now', (select count(*) from public.tickets k left join public.ticket_ops op on op.ticket_id = k.id
                          where k.assignee::text = 'human' and k.status::text in ('open','in_progress') and op.assigned_admin is null),
      'monthly', coalesce((select jsonb_agg(jsonb_build_object('month', h.month, 'category', h.category, 'tickets', h.tickets,
                             'ai_handled', h.ai_handled, 'ai_share_pct', h.ai_share_pct, 'avg_resolution_hours', h.avg_resolution_hours)
                             order by h.month, h.category)
                            from (select s.month, s.category, sum(s.tickets) as tickets, sum(s.ai_handled) as ai_handled,
                                         round(100.0 * sum(s.ai_handled) / nullif(sum(s.tickets), 0), 1) as ai_share_pct,
                                         round(avg(s.avg_resolution_hours), 1) as avg_resolution_hours
                                    from public.v_support_health s where s.month between v_m_from and v_to group by 1, 2) h), '[]'::jsonb))
      into v_support;
  end if;

  return jsonb_build_object(
    'range', jsonb_build_object('from', v_from, 'to', v_to, 'days', v_days, 'prev_from', v_from - v_days, 'prev_to', v_from - 1,
                                'today', v_today, 'timezone', v_tz),
    'kpis', jsonb_build_object(
      'range', private.ops_sales_kpi(v_from, v_to),
      'prev',  private.ops_sales_kpi(v_from - v_days, v_from - 1),
      'today', private.ops_sales_kpi(v_today, v_today),
      'd7',    private.ops_sales_kpi(v_today - 6, v_today),
      'd30',   private.ops_sales_kpi(v_today - 29, v_today)),
    'daily', (select coalesce(jsonb_agg(jsonb_build_object('day', d.day, 'revenue_usd', coalesce(s.revenue, 0), 'orders', coalesce(s.orders, 0),
                              'units', coalesce(s.units, 0), 'net_profit_usd', coalesce(s.net, 0)) order by d.day), '[]'::jsonb)
                from (select g::date as day from generate_series(v_from::timestamp, v_to::timestamp, interval '1 day') g) d
                left join (select l.sale_date, round(sum(l.gross_usd), 2) as revenue, count(*) filter (where l.source = 'order') as orders,
                                  sum(l.units) as units, round(sum(l.net_profit_usd), 2) as net
                             from public.v_sales_ledger l where l.sale_date between v_from and v_to group by 1) s on s.sale_date = d.day),
    'monthly_overview', v_monthly,
    'channels', (select coalesce(jsonb_agg(jsonb_build_object('channel', c.channel, 'orders', c.n, 'units', c.units,
                              'revenue_usd', c.revenue, 'net_profit_usd', c.net) order by c.revenue desc), '[]'::jsonb)
                   from (select l.channel, count(*) as n, sum(l.units) as units, round(sum(l.gross_usd), 2) as revenue,
                                round(sum(l.net_profit_usd), 2) as net
                           from public.v_sales_ledger l where l.sale_date between v_from and v_to group by 1) c),
    'top_destinations', (select coalesce(jsonb_agg(jsonb_build_object('destination', x.destination, 'country_iso2', x.iso,
                              'units', x.units, 'revenue_usd', x.revenue) order by x.units desc, x.revenue desc), '[]'::jsonb)
                   from (select coalesce(private.ops_destination(p), '—') as destination,
                                case when cardinality(p.countries) = 1 then (p.countries)[1]::text end as iso,
                                sum(oi.quantity) as units, round(sum(oi.quantity * oi.unit_price_usd), 2) as revenue
                           from public.orders o join public.order_items oi on oi.order_id = o.id
                           left join public.products p on p.id = oi.product_id
                          where private.ops_is_paid(o.status::text)
                            and coalesce(o.paid_at, o.created_at) >= v_from and coalesce(o.paid_at, o.created_at) < v_to + 1
                          group by 1, 2 order by 3 desc, 4 desc limit 10) x),
    'partners', v_partners,
    'support', v_support,
    'attention', jsonb_build_object(
      'pending_orders', (select count(*) from public.orders o where o.status::text = 'pending'),
      'failed_orders', (select count(*) from public.orders o where o.status::text = 'failed' and o.created_at >= v_from and o.created_at < v_to + 1),
      'failed_usd', (select coalesce(sum(o.gross_usd - o.discount_usd), 0) from public.orders o
                      where o.status::text = 'failed' and o.created_at >= v_from and o.created_at < v_to + 1),
      'pending_card_refunds', case when private.admin_has_any(array['refunds.approve','refunds.request','wallet.view'])
                                   then (select count(*) from public.refunds r where r.method = 'card' and r.status = 'pending') end,
      'pending_reviews', case when private.admin_has('reviews.moderate') and to_regclass('public.reviews') is not null
                              then (select count(*) from public.reviews v where v.status = 'pending') end));
end $$;


-- ─────────────────────────────────────────────────────────────────────────────────────
-- 4. ORDERS
-- ─────────────────────────────────────────────────────────────────────────────────────
-- p_q: order no (part), order / customer uuid, customer e-mail or name (part with customers.pii, exact e-mail
-- without it), ICCID, Stripe session id. p_status: one status or a comma-separated list.
create or replace function public.admin_orders_search(
  p_q text default null, p_from date default null, p_to date default null, p_status text default null,
  p_channel text default null, p_tenant uuid default null, p_limit integer default 50, p_offset integer default 0)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_pii boolean; v_q text := nullif(btrim(coalesce(p_q, '')), ''); v_like text; v_uuid uuid;
        v_status text[] := case when nullif(btrim(coalesce(p_status, '')), '') is not null then string_to_array(replace(p_status, ' ', ''), ',') end;
        v_channel text := nullif(btrim(coalesce(p_channel, '')), '');
        v_lim int := private.ops_limit(p_limit); v_off int := greatest(coalesce(p_offset, 0), 0); v jsonb;
begin
  perform private.require_perm('orders.view');
  perform private.ops_set_tz();
  v_pii := private.admin_has('customers.pii');
  if v_q is not null then v_like := private.ops_like(v_q); v_uuid := private.ops_uuid(v_q); end if;

  with f as (
    select o.id, o.created_at, o.status::text as status, o.gross_usd - o.discount_usd as net
      from public.orders o
      left join public.customers c on c.id = o.customer_id
     where (p_from is null or o.created_at >= p_from)
       and (p_to is null or o.created_at < p_to + 1)
       and (v_status is null or o.status::text = any(v_status))
       and (v_channel is null or o.channel::text = v_channel)
       and (p_tenant is null or o.tenant_id = p_tenant)
       and (v_q is null
            or o.order_no ilike v_like
            or (v_uuid is not null and (o.id = v_uuid or o.customer_id = v_uuid))
            or (v_pii and (c.email ilike v_like or c.full_name ilike v_like))
            or (not v_pii and lower(c.email) = lower(v_q))
            or exists (select 1 from public.esims e join public.order_items oi on oi.id = e.order_item_id
                        where oi.order_id = o.id and e.iccid = v_q)
            or exists (select 1 from public.payments p where p.order_id = o.id and p.provider_ref = v_q))
  ), page as (
    select f.id from f order by f.created_at desc, f.id limit v_lim offset v_off
  )
  select jsonb_build_object(
    'total', (select count(*) from f), 'limit', v_lim, 'offset', v_off,
    'paid_count', (select count(*) from f where private.ops_is_paid(f.status)),
    'paid_net_usd', (select coalesce(sum(f.net), 0) from f where private.ops_is_paid(f.status)),
    'rows', coalesce((
      select jsonb_agg(jsonb_build_object(
          'id', o.id, 'order_no', o.order_no, 'created_at', o.created_at, 'paid_at', o.paid_at, 'status', o.status::text,
          'channel', o.channel::text, 'tenant_id', o.tenant_id, 'tenant', t.name, 'tenant_type', t.type::text,
          'customer_id', o.customer_id, 'email', private.ops_email(c.email, v_pii), 'customer_name', private.ops_name(c.full_name, v_pii),
          'gross_usd', o.gross_usd, 'discount_usd', o.discount_usd, 'net_usd', o.gross_usd - o.discount_usd,
          'units', (select coalesce(sum(oi.quantity), 0) from public.order_items oi where oi.order_id = o.id),
          'product', (select p.name from public.order_items oi left join public.products p on p.id = oi.product_id
                       where oi.order_id = o.id order by oi.id limit 1),
          'esims', (select count(*) from public.esims e join public.order_items oi on oi.id = e.order_item_id where oi.order_id = o.id),
          'refunded_usd', private.w2_refunded_usd(o.id),
          'pending_refund', exists (select 1 from public.refunds r where r.order_id = o.id and r.status = 'pending'))
        order by o.created_at desc, o.id)
        from page join public.orders o on o.id = page.id
        left join public.customers c on c.id = o.customer_id
        left join public.tenants t on t.id = o.tenant_id), '[]'::jsonb))
    into v;
  return v;
end $$;

create or replace function public.admin_order_detail(p_order uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare o public.orders; c public.customers; v_pii boolean; v_fin boolean; v_secret boolean; v_wallet_view boolean;
        v_paid numeric; v_card numeric; v_stripe numeric; v_wallet numeric; v_refunded numeric; v_card_refunded numeric;
        v_cost numeric; v_status text; v_live int; v_esims int; v_timeline jsonb; v_outbox boolean := to_regclass('public.email_outbox') is not null;
begin
  perform private.require_perm('orders.view');
  perform private.ops_set_tz();
  select * into o from public.orders where id = p_order;
  if not found then raise exception 'order_not_found'; end if;
  select * into c from public.customers where id = o.customer_id;
  v_status := o.status::text;
  v_pii := private.admin_has('customers.pii');
  v_fin := private.admin_has_any(array['reports.view','finance.export','settlement.view','pricing.edit']);
  v_secret := private.admin_has('esims.manage');
  v_wallet_view := private.admin_has('wallet.view');
  v_paid := private.w2_paid_usd(p_order);
  v_card := private.w2_card_paid(p_order);
  select coalesce(sum(p.amount_usd) filter (where p.provider = 'stripe'), 0), coalesce(sum(p.amount_usd) filter (where p.provider = 'wallet'), 0)
    into v_stripe, v_wallet from public.payments p where p.order_id = p_order and p.status = 'succeeded';
  v_refunded := private.w2_refunded_usd(p_order);
  select coalesce(sum(r.amount_usd), 0) into v_card_refunded from public.refunds r
   where r.order_id = p_order and r.method = 'card' and r.status <> 'failed';
  select coalesce(sum(oi.quantity * oi.unit_cost_usd), 0) into v_cost from public.order_items oi where oi.order_id = p_order;
  select count(*) into v_live from public.payments p
   where p.order_id = p_order and p.status = 'pending' and p.provider = 'stripe' and p.provider_ref is not null
     and greatest(p.created_at, p.updated_at) > now() - interval '25 hours';
  select count(*) into v_esims from public.esims e join public.order_items oi on oi.id = e.order_item_id where oi.order_id = p_order;

  select coalesce(jsonb_agg(ev.j order by ev.at, ev.ord), '[]'::jsonb) into v_timeline from (
    select o.created_at as at, 0 as ord, jsonb_build_object('at', o.created_at, 'kind', 'order_created', 'channel', o.channel::text) as j
    union all
    select p.created_at, 1, jsonb_build_object('at', p.created_at, 'kind', 'payment_started', 'provider', p.provider, 'amount_usd', p.amount_usd)
      from public.payments p where p.order_id = p_order
    union all
    select p.updated_at, 2, jsonb_build_object('at', p.updated_at, 'kind', 'payment_' || p.status, 'provider', p.provider, 'amount_usd', p.amount_usd)
      from public.payments p where p.order_id = p_order and p.status <> 'pending'
    union all
    select e.created_at, 3, jsonb_build_object('at', e.created_at, 'kind', 'esim_created', 'iccid', e.iccid)
      from public.esims e join public.order_items oi on oi.id = e.order_item_id where oi.order_id = p_order
    union all
    select e.installed_at, 4, jsonb_build_object('at', e.installed_at, 'kind', 'esim_installed', 'iccid', e.iccid)
      from public.esims e join public.order_items oi on oi.id = e.order_item_id where oi.order_id = p_order and e.installed_at is not null
    union all
    select o.completed_at, 5, jsonb_build_object('at', o.completed_at, 'kind', 'order_completed') where o.completed_at is not null
    union all
    select l.created_at, 6, jsonb_build_object('at', l.created_at, 'kind', 'wallet_' || l.kind::text, 'amount_usd', l.amount_usd, 'note', l.note)
      from public.wallet_ledger l where l.order_id = p_order
    union all
    select r.created_at, 7, jsonb_build_object('at', r.created_at, 'kind', 'refund_requested', 'method', r.method, 'amount_usd', r.amount_usd,
                                               'reason', r.reason, 'actor', private.ops_admin_label(r.requested_by))
      from public.refunds r where r.order_id = p_order
    union all
    select r.confirmed_at, 8, jsonb_build_object('at', r.confirmed_at, 'kind', 'refund_' || r.status, 'method', r.method,
                                                 'amount_usd', r.amount_usd, 'error', r.error)
      from public.refunds r where r.order_id = p_order and r.confirmed_at is not null
    union all
    select a.executed_at, 9, jsonb_build_object('at', a.executed_at, 'kind', 'audit', 'action', a.action::text, 'note', a.rationale,
                                                'actor', private.ops_admin_label(a.approved_by))
      from public.agent_actions a
     where a.input ->> 'order_id' = p_order::text and a.action::text in ('order_cancel', 'order_resend_esim') and a.executed_at is not null
  ) ev where ev.at is not null;

  return jsonb_build_object(
    'order', jsonb_build_object(
      'id', o.id, 'order_no', o.order_no, 'status', v_status, 'channel', o.channel::text, 'created_at', o.created_at,
      'paid_at', o.paid_at, 'completed_at', o.completed_at, 'tenant_id', o.tenant_id,
      'tenant', (select t.name from public.tenants t where t.id = o.tenant_id),
      'gross_usd', o.gross_usd, 'discount_usd', o.discount_usd, 'net_usd', o.gross_usd - o.discount_usd,
      'payment_fee_usd', o.payment_fee_usd, 'tax_usd', o.tax_usd,
      'promo_code', (select pc.code from public.promo_codes pc where pc.id = o.promo_code_id),
      'legacy_source', to_jsonb(o) ->> 'legacy_source',
      'paid_usd', v_paid, 'card_usd', v_card, 'stripe_usd', v_stripe, 'wallet_usd', v_wallet, 'refunded_usd', v_refunded,
      'cost_usd', case when v_fin then v_cost end,
      'net_profit_usd', case when v_fin and private.ops_is_paid(v_status)
                             then o.gross_usd - o.discount_usd - v_cost - o.payment_fee_usd - o.tax_usd end),
    'customer', case when c.id is null then null else jsonb_build_object(
      'id', c.id, 'email', private.ops_email(c.email, v_pii), 'full_name', private.ops_name(c.full_name, v_pii),
      'country_iso2', c.country_iso2, 'masked', not v_pii) end,
    'items', coalesce((select jsonb_agg(jsonb_build_object(
        'id', oi.id, 'product_id', oi.product_id, 'product', p.name, 'destination', private.ops_destination(p),
        'data_mb', p.data_mb, 'validity_days', p.validity_days, 'quantity', oi.quantity, 'unit_price_usd', oi.unit_price_usd,
        'unit_cost_usd', case when v_fin then oi.unit_cost_usd end) order by oi.id)
      from public.order_items oi left join public.products p on p.id = oi.product_id where oi.order_id = p_order), '[]'::jsonb),
    'payments', coalesce((select jsonb_agg(jsonb_build_object(
        'id', p.id, 'provider', p.provider, 'purpose', to_jsonb(p) ->> 'purpose', 'amount_usd', p.amount_usd, 'status', p.status,
        'provider_ref', p.provider_ref, 'refund_status', p.refund_status, 'refunded_usd', p.refunded_usd,
        'livemode', to_jsonb(p) #>> '{raw,livemode}', 'created_at', p.created_at, 'updated_at', p.updated_at) order by p.created_at)
      from public.payments p where p.order_id = p_order), '[]'::jsonb),
    'esims', coalesce((select jsonb_agg(jsonb_build_object(
        'iccid', e.iccid, 'status', e.status::text, 'product', p.name, 'data_total_mb', e.data_total_mb, 'data_used_mb', e.data_used_mb,
        'installed_at', e.installed_at, 'expires_at', to_jsonb(e) ->> 'expires_at', 'created_at', e.created_at,
        'smdp_address', to_jsonb(e) ->> 'smdp_address',
        'activation_code', case when v_secret then to_jsonb(e) ->> 'activation_code' end,
        'matching_id', case when v_secret then to_jsonb(e) ->> 'matching_id' end,
        'ios_install_url', case when v_secret then to_jsonb(e) ->> 'ios_install_url' end) order by e.created_at)
      from public.esims e join public.order_items oi on oi.id = e.order_item_id left join public.products p on p.id = e.product_id
      where oi.order_id = p_order), '[]'::jsonb),
    'refunds', coalesce((select jsonb_agg(jsonb_build_object(
        'id', r.id, 'method', r.method, 'amount_usd', r.amount_usd, 'status', r.status, 'reason', r.reason,
        'clawback_usd', r.clawback_usd, 'clawback_shortfall_usd', r.clawback_shortfall_usd, 'stripe_refund_id', r.stripe_refund_id,
        'error', r.error, 'requested_by', private.ops_admin_label(r.requested_by), 'created_at', r.created_at,
        'confirmed_at', r.confirmed_at) order by r.created_at)
      from public.refunds r where r.order_id = p_order), '[]'::jsonb),
    'wallet', case when v_wallet_view then coalesce((select jsonb_agg(jsonb_build_object(
        'id', l.id, 'kind', l.kind::text, 'amount_usd', l.amount_usd, 'note', l.note, 'created_at', l.created_at) order by l.created_at, l.id)
      from public.wallet_ledger l where l.order_id = p_order), '[]'::jsonb) end,
    'timeline', v_timeline,
    'secrets_visible', v_secret,
    'actions', jsonb_build_object(
      'can_cancel', v_status = 'pending' and private.admin_has('orders.edit'),
      'payment_in_progress', v_live > 0,
      'can_refund', private.ops_is_paid(v_status) and v_paid - v_refunded > 0 and private.admin_has_any(array['refunds.request','refunds.approve']),
      'refundable_usd', case when private.ops_is_paid(v_status) then greatest(v_paid - v_refunded, 0) else 0 end,
      'card_refundable_usd', case when private.ops_is_paid(v_status) then greatest(least(v_paid - v_refunded, v_stripe - v_card_refunded), 0) else 0 end,
      'can_resend', v_secret and v_outbox and v_esims > 0 and private.ops_is_paid(v_status) and coalesce(c.email, '') <> '',
      'email_outbox', v_outbox));
end $$;

-- Cancel an unpaid order (see A4 in the header). Wallet part (if any) goes back to the wallet.
create or replace function public.admin_order_cancel(p_order uuid, p_reason text, p_force boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare o record; v_reason text := btrim(coalesce(p_reason, '')); v_wallet numeric; v_card numeric; v_refunded numeric;
        v_back numeric := 0; v_live int; v_closed int;
begin
  perform private.require_perm('orders.edit');
  if length(v_reason) < 5 then raise exception 'reason_required' using detail = 'Give a reason (min. 5 characters).'; end if;
  perform 1 from public.payments p where p.order_id = p_order for update;          -- same lock order as a payment confirmation
  select id, customer_id, order_no, status::text as status into o from public.orders where id = p_order for update;
  if not found then raise exception 'order_not_found'; end if;
  if o.status <> 'pending' then
    raise exception 'order_not_cancellable' using detail = 'Only unpaid (pending) orders can be cancelled. Status: ' || o.status;
  end if;
  select coalesce(sum(p.amount_usd) filter (where p.provider = 'wallet'), 0), coalesce(sum(p.amount_usd) filter (where p.provider <> 'wallet'), 0)
    into v_wallet, v_card from public.payments p where p.order_id = p_order and p.status = 'succeeded';
  if v_card > 0 then
    raise exception 'order_has_card_payment' using detail = 'A card payment was already captured for this order; refund it instead.';
  end if;
  select count(*) into v_live from public.payments p
   where p.order_id = p_order and p.status = 'pending' and p.provider = 'stripe' and p.provider_ref is not null
     and greatest(p.created_at, p.updated_at) > now() - interval '25 hours';
  if v_live > 0 and not coalesce(p_force, false) then
    raise exception 'payment_in_progress'
      using detail = 'A Stripe checkout was opened for this order in the last 24 hours; the customer may still pay it.';
  end if;

  update public.payments set status = 'failed', updated_at = now() where order_id = p_order and status = 'pending';
  get diagnostics v_closed = row_count;

  select coalesce(sum(l.amount_usd), 0) into v_refunded from public.wallet_ledger l
   where l.order_id = p_order and l.kind = 'refund' and l.amount_usd > 0;
  v_back := round(v_wallet - v_refunded, 2);
  if v_back > 0 then
    insert into public.refunds (order_id, customer_id, method, amount_usd, status, reason, requested_by, confirmed_at)
    values (p_order, o.customer_id, 'wallet', v_back, 'succeeded', 'Order cancelled: ' || v_reason, auth.uid(), now());
    perform private.w2_post(o.customer_id, v_back, 'refund', p_order, 'Order cancelled: ' || v_reason);
  end if;

  update public.orders set status = 'cancelled' where id = p_order;
  perform private.admin_log('order_cancel', jsonb_build_object('order_id', p_order, 'order_no', o.order_no,
      'wallet_refund_usd', greatest(v_back, 0), 'payments_closed', v_closed, 'forced', v_live > 0), v_reason);
  return jsonb_build_object('ok', true, 'order_id', p_order, 'status', 'cancelled', 'wallet_refund_usd', greatest(v_back, 0),
                            'payments_closed', v_closed, 'forced', v_live > 0);
end $$;

-- Queue the eSIM delivery e-mail again (needs public.email_outbox from the e-mail infrastructure).
create or replace function public.admin_order_resend_esim(p_order uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare o record; v_email text; v_iccids jsonb; v_res jsonb;
begin
  perform private.require_perm('esims.manage');
  select id, order_no, customer_id, status::text as status into o from public.orders where id = p_order;
  if not found then raise exception 'order_not_found'; end if;
  if not private.ops_is_paid(o.status) then raise exception 'order_not_paid' using detail = 'Order status: ' || o.status; end if;
  select jsonb_agg(e.iccid order by e.created_at) into v_iccids
    from public.esims e join public.order_items oi on oi.id = e.order_item_id where oi.order_id = p_order;
  if v_iccids is null then raise exception 'no_esims' using detail = 'This order has no eSIM yet.'; end if;
  select c.email into v_email from public.customers c where c.id = o.customer_id;
  v_res := private.ops_enqueue_email(private.ops_setting_text('email_template_esim_resend', 'esim_delivery'), v_email,
             jsonb_build_object('order_id', p_order, 'order_no', o.order_no, 'iccids', v_iccids, 'resend', true, 'requested_by', auth.uid()),
             p_order, o.customer_id);
  perform private.admin_log('order_resend_esim', jsonb_build_object('order_id', p_order, 'order_no', o.order_no) || v_res);
  return v_res || jsonb_build_object('order_id', p_order);
end $$;


-- ─────────────────────────────────────────────────────────────────────────────────────
-- 5. CUSTOMERS
-- ─────────────────────────────────────────────────────────────────────────────────────
-- Without customers.pii: e-mail / name are masked and only an EXACT e-mail (or id, referral code, order no)
-- finds a customer, so masked users cannot enumerate addresses. p_sort: recent | spend | orders.
create or replace function public.admin_customers_search(p_q text default null, p_tenant uuid default null,
  p_sort text default 'recent', p_limit integer default 50, p_offset integer default 0)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_pii boolean; v_wallet boolean; v_q text := nullif(btrim(coalesce(p_q, '')), ''); v_like text; v_uuid uuid;
        v_lim int := private.ops_limit(p_limit); v_off int := greatest(coalesce(p_offset, 0), 0); v jsonb;
begin
  perform private.require_perm('customers.view');
  perform private.ops_set_tz();
  v_pii := private.admin_has('customers.pii');
  v_wallet := private.admin_has('wallet.view');
  if v_q is not null then v_like := private.ops_like(v_q); v_uuid := private.ops_uuid(v_q); end if;

  with f as (
    select c.id, c.created_at from public.customers c
     where (p_tenant is null or c.tenant_id = p_tenant)
       and (v_q is null
            or (v_uuid is not null and c.id = v_uuid)
            or upper(c.referral_code) = upper(v_q)
            or (v_pii and (c.email ilike v_like or c.full_name ilike v_like))
            or (not v_pii and lower(c.email) = lower(v_q))
            or exists (select 1 from public.orders o where o.customer_id = c.id and lower(o.order_no) = lower(v_q)))
  ), agg as (
    select f.id, f.created_at,
           count(o.id) filter (where private.ops_is_paid(o.status::text)) as orders,
           coalesce(sum(o.gross_usd - o.discount_usd) filter (where private.ops_is_paid(o.status::text)), 0) as spend,
           max(o.created_at) as last_order_at
      from f left join public.orders o on o.customer_id = f.id group by f.id, f.created_at
  ), page as (
    select a.* from agg a
     order by case when p_sort = 'spend' then a.spend end desc nulls last,
              case when p_sort = 'orders' then a.orders end desc nulls last, a.created_at desc, a.id
     limit v_lim offset v_off
  )
  select jsonb_build_object('total', (select count(*) from f), 'limit', v_lim, 'offset', v_off, 'masked', not v_pii,
    'rows', coalesce((select jsonb_agg(jsonb_build_object(
        'id', c.id, 'email', private.ops_email(c.email, v_pii), 'full_name', private.ops_name(c.full_name, v_pii),
        'country_iso2', c.country_iso2, 'created_at', c.created_at, 'tenant', t.name, 'has_account', c.auth_user_id is not null,
        'orders', pg.orders, 'spend_usd', pg.spend, 'last_order_at', pg.last_order_at,
        'wallet_usd', case when v_wallet then private.w2_balance(c.id) end,
        'open_tickets', (select count(*) from public.tickets k where k.customer_id = c.id and k.status::text in ('open','in_progress','waiting_customer')))
        order by case when p_sort = 'spend' then pg.spend end desc nulls last,
                 case when p_sort = 'orders' then pg.orders end desc nulls last, c.created_at desc, c.id)
      from page pg join public.customers c on c.id = pg.id left join public.tenants t on t.id = c.tenant_id), '[]'::jsonb))
    into v;
  return v;
end $$;

-- Profile + orders + eSIMs + wallet (wallet.view) + tickets (support.view) + referral. Each view is audited.
create or replace function public.admin_customer_detail(p_customer uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare c public.customers; v_pii boolean; v_wallet boolean; v_support boolean; v jsonb;
begin
  perform private.require_perm('customers.view');
  perform private.ops_set_tz();
  select * into c from public.customers where id = p_customer;
  if not found then raise exception 'customer_not_found'; end if;
  v_pii := private.admin_has('customers.pii');
  v_wallet := private.admin_has('wallet.view');
  v_support := private.admin_has('support.view');

  v := jsonb_build_object(
    'customer', jsonb_build_object(
      'id', c.id, 'email', private.ops_email(c.email, v_pii), 'full_name', private.ops_name(c.full_name, v_pii),
      'phone', case when v_pii then to_jsonb(c) ->> 'phone' else private.ops_mask_phone(to_jsonb(c) ->> 'phone') end,
      'country_iso2', c.country_iso2, 'created_at', c.created_at, 'tenant_id', c.tenant_id,
      'tenant', (select t.name from public.tenants t where t.id = c.tenant_id),
      'has_account', c.auth_user_id is not null, 'legacy_source', to_jsonb(c) ->> 'legacy_source',
      'handle', (select h.handle from public.user_handles h where h.customer_id = c.id), 'masked', not v_pii),
    'stats', (select jsonb_build_object(
        'orders', count(*), 'paid_orders', count(*) filter (where private.ops_is_paid(o.status::text)),
        'spend_usd', coalesce(sum(o.gross_usd - o.discount_usd) filter (where private.ops_is_paid(o.status::text)), 0),
        'first_order_at', min(o.created_at), 'last_order_at', max(o.created_at),
        'esims', (select count(*) from public.esims e join public.order_items oi on oi.id = e.order_item_id
                   join public.orders o2 on o2.id = oi.order_id where o2.customer_id = c.id),
        'tickets', (select count(*) from public.tickets k where k.customer_id = c.id))
      from public.orders o where o.customer_id = c.id),
    'referral', jsonb_build_object(
      'code', c.referral_code,
      'referred_by', (select jsonb_build_object('id', r.id, 'email', private.ops_email(r.email, v_pii)) from public.customers r where r.id = c.referred_by),
      'referred_count', (select count(*) from public.customers r where r.referred_by = c.id),
      'referred', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'email', private.ops_email(r.email, v_pii), 'created_at', r.created_at,
                     'first_paid_at', (select min(coalesce(o.paid_at, o.created_at)) from public.orders o
                                        where o.customer_id = r.id and private.ops_is_paid(o.status::text))) order by r.created_at desc)
                   from (select * from public.customers r0 where r0.referred_by = c.id order by r0.created_at desc limit 50) r), '[]'::jsonb),
      'bonus_usd', (select coalesce(sum(l.amount_usd), 0) from public.wallet_ledger l where l.customer_id = c.id and l.kind = 'referral')),
    'orders', coalesce((select jsonb_agg(jsonb_build_object(
        'id', o.id, 'order_no', o.order_no, 'created_at', o.created_at, 'status', o.status::text, 'channel', o.channel::text,
        'net_usd', o.gross_usd - o.discount_usd, 'refunded_usd', private.w2_refunded_usd(o.id),
        'product', (select p.name from public.order_items oi left join public.products p on p.id = oi.product_id
                     where oi.order_id = o.id order by oi.id limit 1)) order by o.created_at desc)
      from (select * from public.orders o0 where o0.customer_id = c.id order by o0.created_at desc limit 50) o), '[]'::jsonb),
    'esims', case when private.admin_has('esims.view') then coalesce((select jsonb_agg(x.j order by x.created_at desc) from (
        select e.created_at, jsonb_build_object('iccid', e.iccid, 'status', e.status::text, 'product', p.name,
                 'data_total_mb', e.data_total_mb, 'data_used_mb', e.data_used_mb, 'installed_at', e.installed_at,
                 'created_at', e.created_at, 'order_id', o.id, 'order_no', o.order_no) as j
          from public.esims e join public.order_items oi on oi.id = e.order_item_id join public.orders o on o.id = oi.order_id
          left join public.products p on p.id = e.product_id
         where o.customer_id = c.id order by e.created_at desc limit 50) x), '[]'::jsonb) end,
    'wallet', case when v_wallet then jsonb_build_object(
        'balance_usd', private.w2_balance(c.id), 'tier', private.w2_tier(c.id), 'expiring', private.w2_expiring(c.id),
        'ledger', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'created_at', l.created_at, 'kind', l.kind::text,
                     'amount_usd', l.amount_usd, 'note', l.note, 'order_id', l.order_id, 'expires_at', l.expires_at)
                     order by l.created_at desc, l.id desc)
                   from (select * from public.wallet_ledger l0 where l0.customer_id = c.id order by l0.created_at desc, l0.id desc limit 50) l), '[]'::jsonb)) end,
    'tickets', case when v_support then coalesce((select jsonb_agg(jsonb_build_object(
        'id', k.id, 'case_no', k.case_no, 'subject', k.subject, 'status', k.status::text, 'priority', k.priority::text,
        'created_at', k.created_at) order by k.created_at desc)
      from (select * from public.tickets k0 where k0.customer_id = c.id order by k0.created_at desc limit 20) k), '[]'::jsonb) end);
  perform private.admin_log('admin_customer_view', jsonb_build_object('customer_id', c.id, 'pii', v_pii));
  return v;
end $$;

-- Same shape as admin_wallet_lookup(e-mail), by customer id (Customers screen -> Wallet without knowing the address).
create or replace function public.admin_customer_wallet(p_customer uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_email text; v jsonb;
begin
  perform private.require_perm('wallet.view');
  select c.email into v_email from public.customers c where c.id = p_customer;
  if not found then raise exception 'customer_not_found'; end if;
  if coalesce(v_email, '') = '' then raise exception 'customer_has_no_email'; end if;
  v := public.admin_wallet_lookup(v_email);
  if coalesce((v ->> 'found')::boolean, false) is false or (v #>> '{customer,id}')::uuid <> p_customer then
    raise exception 'customer_email_ambiguous' using detail = 'Another customer record uses the same e-mail.';
  end if;
  if not private.admin_has('customers.pii') then
    v := jsonb_set(v, '{customer,email}', to_jsonb(private.ops_mask_email(v_email)));
  end if;
  return v;
end $$;


-- ─────────────────────────────────────────────────────────────────────────────────────
-- 6. eSIMs
-- ─────────────────────────────────────────────────────────────────────────────────────
-- p_q: ICCID (full, start, or last 4+ digits), order no, customer id / exact e-mail.
create or replace function public.admin_esims_search(p_q text default null, p_status text default null, p_tenant uuid default null,
  p_limit integer default 50, p_offset integer default 0)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_pii boolean; v_q text := nullif(btrim(coalesce(p_q, '')), ''); v_uuid uuid; v_digits boolean;
        v_status text := nullif(btrim(coalesce(p_status, '')), '');
        v_lim int := private.ops_limit(p_limit); v_off int := greatest(coalesce(p_offset, 0), 0); v jsonb;
begin
  perform private.require_perm('esims.view');
  perform private.ops_set_tz();
  v_pii := private.admin_has('customers.pii');
  if v_q is not null then v_uuid := private.ops_uuid(v_q); v_digits := v_q ~ '^[0-9]{4,22}$'; end if;

  with f as (
    select e.iccid, e.created_at, e.order_item_id, e.status::text as status, e.installed_at is not null as installed
      from public.esims e
      left join public.order_items oi on oi.id = e.order_item_id
      left join public.orders o on o.id = oi.order_id
      left join public.customers c on c.id = o.customer_id
     where (v_status is null or e.status::text = v_status)
       and (p_tenant is null or e.tenant_id = p_tenant)
       and (v_q is null
            or (v_digits and (e.iccid like v_q || '%' or e.iccid like '%' || v_q))
            or e.iccid = v_q
            or lower(o.order_no) = lower(v_q)
            or (v_uuid is not null and (o.id = v_uuid or o.customer_id = v_uuid))
            or lower(c.email) = lower(v_q))
  ), page as (
    select f.iccid, f.created_at, f.order_item_id from f order by f.created_at desc, f.iccid limit v_lim offset v_off
  )
  select jsonb_build_object('total', (select count(*) from f), 'limit', v_lim, 'offset', v_off,
    'installed', (select count(*) from f where f.installed),
    'rows', coalesce((select jsonb_agg(jsonb_build_object(
        'iccid', e.iccid, 'status', e.status::text, 'product', p.name, 'data_total_mb', e.data_total_mb, 'data_used_mb', e.data_used_mb,
        'installed_at', e.installed_at, 'expires_at', to_jsonb(e) ->> 'expires_at', 'created_at', e.created_at,
        'tenant', t.name, 'order_id', o.id, 'order_no', o.order_no, 'order_status', o.status::text,
        'customer_id', o.customer_id, 'email', private.ops_email(c.email, v_pii)) order by e.created_at desc, e.iccid)
      from page pg
      join public.esims e on e.iccid is not distinct from pg.iccid and e.created_at = pg.created_at
                         and e.order_item_id is not distinct from pg.order_item_id
      left join public.order_items oi on oi.id = e.order_item_id
      left join public.orders o on o.id = oi.order_id
      left join public.customers c on c.id = o.customer_id
      left join public.products p on p.id = e.product_id
      left join public.tenants t on t.id = e.tenant_id), '[]'::jsonb))
    into v;
  return v;
end $$;

create or replace function public.admin_esim_detail(p_iccid text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare e public.esims; o public.orders; c public.customers; p public.products; v_pii boolean; v_secret boolean;
begin
  perform private.require_perm('esims.view');
  perform private.ops_set_tz();
  select * into e from public.esims where iccid = btrim(p_iccid) order by created_at desc limit 1;
  if not found then raise exception 'esim_not_found'; end if;
  select o2.* into o from public.order_items oi join public.orders o2 on o2.id = oi.order_id where oi.id = e.order_item_id;
  select * into c from public.customers where id = o.customer_id;
  select * into p from public.products where id = e.product_id;
  v_pii := private.admin_has('customers.pii');
  v_secret := private.admin_has('esims.manage');
  return jsonb_build_object(
    'esim', jsonb_build_object(
      'iccid', e.iccid, 'status', e.status::text, 'data_total_mb', e.data_total_mb, 'data_used_mb', e.data_used_mb,
      'usage_pct', case when coalesce(e.data_total_mb, 0) > 0 then round(100.0 * coalesce(e.data_used_mb, 0) / e.data_total_mb, 1) end,
      'installed_at', e.installed_at, 'activated_at', to_jsonb(e) ->> 'activated_at', 'expires_at', to_jsonb(e) ->> 'expires_at',
      'created_at', e.created_at, 'smdp_address', to_jsonb(e) ->> 'smdp_address',
      'tenant', (select t.name from public.tenants t where t.id = e.tenant_id),
      'activation_code', case when v_secret then to_jsonb(e) ->> 'activation_code' end,
      'matching_id', case when v_secret then to_jsonb(e) ->> 'matching_id' end,
      'ios_install_url', case when v_secret then to_jsonb(e) ->> 'ios_install_url' end),
    'secrets_visible', v_secret,
    'product', case when p.id is null then null else jsonb_build_object('id', p.id, 'name', p.name, 'destination', private.ops_destination(p),
                 'data_mb', p.data_mb, 'validity_days', p.validity_days) end,
    'order', case when o.id is null or not private.admin_has('orders.view') then null else jsonb_build_object(
                 'id', o.id, 'order_no', o.order_no, 'status', o.status::text, 'created_at', o.created_at, 'net_usd', o.gross_usd - o.discount_usd) end,
    'customer', case when c.id is null then null else jsonb_build_object('id', c.id, 'email', private.ops_email(c.email, v_pii),
                 'full_name', private.ops_name(c.full_name, v_pii), 'masked', not v_pii) end);
end $$;


-- ─────────────────────────────────────────────────────────────────────────────────────
-- 7. SUPPORT QUEUE
-- ─────────────────────────────────────────────────────────────────────────────────────
-- p_view: needs_human | mine | unassigned | escalated | waiting | open | resolved | all
create or replace function public.admin_tickets_search(p_view text default 'needs_human', p_q text default null,
  p_priority text default null, p_category text default null, p_limit integer default 50, p_offset integer default 0)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_pii boolean; v_q text := nullif(btrim(coalesce(p_q, '')), ''); v_like text; v_uuid uuid; v_me uuid := auth.uid();
        v_view text := coalesce(nullif(btrim(p_view), ''), 'needs_human');
        v_prio text := nullif(btrim(coalesce(p_priority, '')), ''); v_cat text := nullif(btrim(coalesce(p_category, '')), '');
        v_lim int := private.ops_limit(p_limit); v_off int := greatest(coalesce(p_offset, 0), 0); v jsonb;
begin
  perform private.require_perm('support.view');
  perform private.ops_set_tz();
  v_pii := private.admin_has('customers.pii');
  if v_q is not null then v_like := private.ops_like(v_q); v_uuid := private.ops_uuid(v_q); end if;

  with base as (
    select k.id, k.created_at, k.status::text as status, k.priority::text as priority, k.assignee::text as assignee,
           op.assigned_admin, op.escalated_at,
           k.status::text in ('open','in_progress','waiting_customer') as is_open,
           k.assignee::text = 'human' and k.status::text in ('open','in_progress') as needs_human
      from public.tickets k left join public.ticket_ops op on op.ticket_id = k.id
  ), f as (
    select b.* from base b join public.tickets k on k.id = b.id left join public.customers c on c.id = k.customer_id
     where case v_view
             when 'needs_human' then b.needs_human
             when 'mine'        then b.is_open and b.assigned_admin = v_me
             when 'unassigned'  then b.needs_human and b.assigned_admin is null
             when 'escalated'   then b.is_open and b.escalated_at is not null
             when 'waiting'     then b.status = 'waiting_customer'
             when 'open'        then b.is_open
             when 'resolved'    then not b.is_open
             else true end
       and (v_prio is null or b.priority = v_prio)
       and (v_cat is null or k.category::text = v_cat)
       and (v_q is null or k.case_no ilike v_like or k.subject ilike v_like
            or (v_uuid is not null and (k.id = v_uuid or k.customer_id = v_uuid))
            or (v_pii and c.email ilike v_like) or (not v_pii and lower(c.email) = lower(v_q)))
  ), page as (
    select f.* from f
     order by case when v_view in ('resolved','all') then null else coalesce(array_position(array['urgent','high','medium','low'], f.priority), 9) end,
              case when v_view in ('resolved','all') then f.created_at end desc, f.created_at, f.id
     limit v_lim offset v_off
  )
  select jsonb_build_object('total', (select count(*) from f), 'limit', v_lim, 'offset', v_off, 'view', v_view,
    'counts', (select jsonb_build_object(
        'needs_human', count(*) filter (where b.needs_human),
        'mine', count(*) filter (where b.is_open and b.assigned_admin = v_me),
        'unassigned', count(*) filter (where b.needs_human and b.assigned_admin is null),
        'escalated', count(*) filter (where b.is_open and b.escalated_at is not null),
        'waiting', count(*) filter (where b.status = 'waiting_customer'),
        'open', count(*) filter (where b.is_open)) from base b),
    'categories', (select coalesce(jsonb_agg(distinct k.category::text), '[]'::jsonb) from public.tickets k where k.category is not null),
    'rows', coalesce((select jsonb_agg(jsonb_build_object(
        'id', k.id, 'case_no', k.case_no, 'subject', k.subject, 'status', pg.status, 'priority', pg.priority, 'category', k.category::text,
        'assignee', pg.assignee, 'handled_by_ai', k.handled_by_ai, 'created_at', k.created_at, 'resolved_at', k.resolved_at,
        'customer_id', k.customer_id, 'email', private.ops_email(c.email, v_pii),
        'assigned_admin', pg.assigned_admin, 'assigned_to', private.ops_admin_label(pg.assigned_admin),
        'assigned_to_me', pg.assigned_admin = v_me, 'escalated_at', pg.escalated_at,
        'last_at', lm.created_at, 'last_author', lm.author, 'messages', (select count(*) from public.ticket_messages m where m.ticket_id = k.id))
        order by case when v_view in ('resolved','all') then null else coalesce(array_position(array['urgent','high','medium','low'], pg.priority), 9) end,
                 case when v_view in ('resolved','all') then k.created_at end desc, k.created_at, k.id)
      from page pg join public.tickets k on k.id = pg.id left join public.customers c on c.id = k.customer_id
      left join lateral (select m.created_at, m.author::text as author from public.ticket_messages m
                          where m.ticket_id = k.id order by m.created_at desc limit 1) lm on true), '[]'::jsonb))
    into v;
  return v;
end $$;

-- Ticket + conversation + customer context (orders: orders.view, eSIMs: esims.view, wallet: wallet.view).
create or replace function public.admin_ticket_detail(p_ticket uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare k public.tickets; c public.customers; op public.ticket_ops; v_pii boolean;
begin
  perform private.require_perm('support.view');
  perform private.ops_set_tz();
  select * into k from public.tickets where id = p_ticket;
  if not found then raise exception 'ticket_not_found'; end if;
  select * into c from public.customers where id = k.customer_id;
  select * into op from public.ticket_ops where ticket_id = p_ticket;
  v_pii := private.admin_has('customers.pii');
  return jsonb_build_object(
    'ticket', jsonb_build_object('id', k.id, 'case_no', k.case_no, 'subject', k.subject, 'status', k.status::text,
        'priority', k.priority::text, 'category', k.category::text, 'assignee', k.assignee::text, 'handled_by_ai', k.handled_by_ai,
        'created_at', k.created_at, 'resolved_at', k.resolved_at, 'esim_iccid', to_jsonb(k) ->> 'esim_iccid',
        'is_open', k.status::text in ('open','in_progress','waiting_customer')),
    'ops', jsonb_build_object('assigned_admin', op.assigned_admin, 'assigned_to', private.ops_admin_label(op.assigned_admin),
        'assigned_to_me', coalesce(op.assigned_admin = auth.uid(), false), 'assigned_at', op.assigned_at,
        'escalated_at', op.escalated_at, 'escalated_by', private.ops_admin_label(op.escalated_by), 'escalation_reason', op.escalation_reason),
    'can_reply', private.admin_has('support.reply'),
    'messages', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'author', m.author::text, 'body', m.body, 'created_at', m.created_at)
                            order by m.created_at, m.id)
                          from public.ticket_messages m where m.ticket_id = p_ticket), '[]'::jsonb),
    'replies_by', coalesce((select jsonb_agg(jsonb_build_object('at', a.executed_at, 'actor', private.ops_admin_label(a.approved_by)) order by a.executed_at)
                          from public.agent_actions a where a.action::text = 'ticket_reply' and a.input ->> 'ticket_id' = p_ticket::text), '[]'::jsonb),
    'customer', case when c.id is null then null else jsonb_build_object(
        'id', c.id, 'email', private.ops_email(c.email, v_pii), 'full_name', private.ops_name(c.full_name, v_pii),
        'country_iso2', c.country_iso2, 'created_at', c.created_at, 'masked', not v_pii,
        'tickets', (select count(*) from public.tickets x where x.customer_id = c.id),
        'wallet_usd', case when private.admin_has('wallet.view') then private.w2_balance(c.id) end,
        'orders', case when private.admin_has('orders.view') then coalesce((select jsonb_agg(jsonb_build_object(
            'id', o.id, 'order_no', o.order_no, 'status', o.status::text, 'created_at', o.created_at, 'net_usd', o.gross_usd - o.discount_usd,
            'product', (select p.name from public.order_items oi left join public.products p on p.id = oi.product_id
                         where oi.order_id = o.id order by oi.id limit 1)) order by o.created_at desc)
          from (select * from public.orders o0 where o0.customer_id = c.id order by o0.created_at desc limit 5) o), '[]'::jsonb) end,
        'esims', case when private.admin_has('esims.view') then coalesce((select jsonb_agg(x.j order by x.created_at desc) from (
            select e.created_at, jsonb_build_object('iccid', e.iccid, 'status', e.status::text, 'product', p.name,
                     'data_total_mb', e.data_total_mb, 'data_used_mb', e.data_used_mb, 'installed_at', e.installed_at) as j
              from public.esims e join public.order_items oi on oi.id = e.order_item_id join public.orders o on o.id = oi.order_id
              left join public.products p on p.id = e.product_id
             where o.customer_id = c.id order by e.created_at desc limit 5) x), '[]'::jsonb) end) end);
end $$;

-- Assign to me (default), to another support agent (p_admin), or release (p_release).
create or replace function public.admin_ticket_assign(p_ticket uuid, p_admin uuid default null, p_release boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare k record; v_target uuid := coalesce(p_admin, auth.uid()); v_label text;
begin
  perform private.require_perm('support.reply');
  select id, case_no, status::text as status into k from public.tickets where id = p_ticket for update;
  if not found then raise exception 'ticket_not_found'; end if;
  if coalesce(p_release, false) then
    insert into public.ticket_ops (ticket_id, assigned_by) values (p_ticket, auth.uid())
    on conflict (ticket_id) do update set assigned_admin = null, assigned_at = null, assigned_by = auth.uid(), updated_at = now();
    perform private.admin_log('ticket_release', jsonb_build_object('ticket_id', p_ticket, 'case_no', k.case_no));
    return jsonb_build_object('ok', true, 'ticket_id', p_ticket, 'assigned_admin', null);
  end if;
  if not ('support.reply' = any(private.admin_perms_of(v_target))) then
    raise exception 'assignee_not_allowed' using detail = 'The assignee must be an active admin who may reply to tickets.';
  end if;
  insert into public.ticket_ops (ticket_id, assigned_admin, assigned_at, assigned_by) values (p_ticket, v_target, now(), auth.uid())
  on conflict (ticket_id) do update set assigned_admin = excluded.assigned_admin, assigned_at = now(), assigned_by = auth.uid(), updated_at = now();
  update public.tickets set assignee = 'human' where id = p_ticket and assignee::text <> 'human';
  if k.status = 'open' then
    v_label := private.ops_col_label('public.tickets', 'status', array['in_progress']);
    if v_label is not null then execute format('update public.tickets set status = %L where id = $1', v_label) using p_ticket; end if;
  end if;
  perform private.admin_log('ticket_assign', jsonb_build_object('ticket_id', p_ticket, 'case_no', k.case_no, 'assigned_admin', v_target));
  return jsonb_build_object('ok', true, 'ticket_id', p_ticket, 'assigned_admin', v_target, 'assigned_to', private.ops_admin_label(v_target));
end $$;

-- Reply as support agent: permission + audit around the existing reply_ticket (A3). Takes the ticket if nobody has it.
create or replace function public.admin_ticket_reply(p_ticket uuid, p_body text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_body text := btrim(coalesce(p_body, '')); k record;
begin
  perform private.require_perm('support.reply');
  if length(v_body) < 1 or length(v_body) > 4000 then raise exception 'invalid_body' using detail = 'Reply must be 1 to 4000 characters.'; end if;
  select id, case_no into k from public.tickets where id = p_ticket;
  if not found then raise exception 'ticket_not_found'; end if;
  perform public.reply_ticket(p_ticket => p_ticket, p_body => v_body);
  insert into public.ticket_ops (ticket_id, assigned_admin, assigned_at, assigned_by) values (p_ticket, auth.uid(), now(), auth.uid())
  on conflict (ticket_id) do update set assigned_admin = coalesce(public.ticket_ops.assigned_admin, excluded.assigned_admin),
        assigned_at = coalesce(public.ticket_ops.assigned_at, now()), updated_at = now();
  update public.tickets set assignee = 'human' where id = p_ticket and assignee::text <> 'human';
  perform private.admin_log('ticket_reply', jsonb_build_object('ticket_id', p_ticket, 'case_no', k.case_no, 'chars', length(v_body)));
  return jsonb_build_object('ok', true, 'ticket_id', p_ticket);
end $$;

-- p_status: resolved | open (reopen) | in_progress | waiting_customer
create or replace function public.admin_ticket_set_status(p_ticket uuid, p_status text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare k record; v_label text;
begin
  perform private.require_perm('support.reply');
  if p_status is null or p_status not in ('resolved','open','in_progress','waiting_customer') then raise exception 'invalid_status'; end if;
  select id, case_no, status::text as status into k from public.tickets where id = p_ticket for update;
  if not found then raise exception 'ticket_not_found'; end if;
  v_label := private.ops_col_label('public.tickets', 'status',
               case when p_status = 'resolved' then array['resolved','closed','solved','done'] else array[p_status] end);
  if v_label is null then raise exception 'invalid_status' using detail = 'tickets.status has no value for ' || p_status; end if;
  begin
    execute format('update public.tickets set status = %L, resolved_at = %s where id = $1', v_label,
                   case when p_status = 'resolved' then 'coalesce(resolved_at, now())' else 'null' end) using p_ticket;
  exception when invalid_text_representation or check_violation then
    raise exception 'invalid_status' using detail = sqlerrm;
  end;
  perform private.admin_log('ticket_status', jsonb_build_object('ticket_id', p_ticket, 'case_no', k.case_no, 'from', k.status, 'to', v_label));
  return jsonb_build_object('ok', true, 'ticket_id', p_ticket, 'status', v_label);
end $$;

-- Second-level escalation: flags the ticket, raises priority, keeps it in the human queue. p_clear removes the flag.
create or replace function public.admin_ticket_escalate(p_ticket uuid, p_reason text default null, p_clear boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare k record; v_reason text := btrim(coalesce(p_reason, '')); v_label text;
begin
  perform private.require_perm('support.reply');
  select id, case_no, priority::text as priority into k from public.tickets where id = p_ticket for update;
  if not found then raise exception 'ticket_not_found'; end if;
  if coalesce(p_clear, false) then
    insert into public.ticket_ops (ticket_id) values (p_ticket)
    on conflict (ticket_id) do update set escalated_at = null, escalated_by = null, escalation_reason = null, updated_at = now();
    perform private.admin_log('ticket_deescalate', jsonb_build_object('ticket_id', p_ticket, 'case_no', k.case_no));
    return jsonb_build_object('ok', true, 'ticket_id', p_ticket, 'escalated', false);
  end if;
  if length(v_reason) < 5 then raise exception 'reason_required' using detail = 'Give a reason (min. 5 characters).'; end if;
  insert into public.ticket_ops (ticket_id, escalated_at, escalated_by, escalation_reason) values (p_ticket, now(), auth.uid(), left(v_reason, 500))
  on conflict (ticket_id) do update set escalated_at = now(), escalated_by = auth.uid(), escalation_reason = excluded.escalation_reason, updated_at = now();
  update public.tickets set assignee = 'human' where id = p_ticket and assignee::text <> 'human';
  v_label := private.ops_col_label('public.tickets', 'priority', array['urgent','high']);
  if v_label is not null and k.priority is distinct from v_label then
    execute format('update public.tickets set priority = %L where id = $1', v_label) using p_ticket;
  end if;
  perform private.admin_log('ticket_escalate', jsonb_build_object('ticket_id', p_ticket, 'case_no', k.case_no, 'priority', v_label), v_reason);
  return jsonb_build_object('ok', true, 'ticket_id', p_ticket, 'escalated', true, 'priority', v_label);
end $$;


-- ─────────────────────────────────────────────────────────────────────────────────────
-- 8. REFUND QUEUE (card refunds wait here for refunds.approve -> payments edge function, action 'refund')
-- ─────────────────────────────────────────────────────────────────────────────────────
create or replace function public.admin_refunds_queue(p_status text default 'pending', p_method text default null,
  p_limit integer default 50, p_offset integer default 0)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_pii boolean; v_status text := nullif(btrim(coalesce(p_status, '')), ''); v_method text := nullif(btrim(coalesce(p_method, '')), '');
        v_lim int := private.ops_limit(p_limit); v_off int := greatest(coalesce(p_offset, 0), 0);
begin
  perform private.require_any_perm(array['refunds.approve','refunds.request','wallet.view']);
  perform private.ops_set_tz();
  v_pii := private.admin_has('customers.pii');
  return jsonb_build_object(
    'limit', v_lim, 'offset', v_off, 'can_approve', private.admin_has('refunds.approve'),
    'total', (select count(*) from public.refunds r where (v_status is null or r.status = v_status) and (v_method is null or r.method = v_method)),
    'pending_card', (select count(*) from public.refunds r where r.method = 'card' and r.status = 'pending'),
    'pending_card_usd', (select coalesce(sum(r.amount_usd), 0) from public.refunds r where r.method = 'card' and r.status = 'pending'),
    'rows', coalesce((select jsonb_agg(jsonb_build_object(
        'id', r.id, 'order_id', r.order_id, 'order_no', o.order_no, 'customer_id', r.customer_id, 'email', private.ops_email(c.email, v_pii),
        'method', r.method, 'amount_usd', r.amount_usd, 'status', r.status, 'reason', r.reason, 'error', r.error,
        'clawback_usd', r.clawback_usd, 'clawback_shortfall_usd', r.clawback_shortfall_usd, 'stripe_refund_id', r.stripe_refund_id,
        'requested_by', private.ops_admin_label(r.requested_by), 'requested_by_me', r.requested_by = auth.uid(),
        'created_at', r.created_at, 'confirmed_at', r.confirmed_at) order by r.created_at desc)
      from (select * from public.refunds r0 where (v_status is null or r0.status = v_status) and (v_method is null or r0.method = v_method)
             order by r0.created_at desc limit v_lim offset v_off) r
      join public.orders o on o.id = r.order_id left join public.customers c on c.id = r.customer_id), '[]'::jsonb));
end $$;


-- ─────────────────────────────────────────────────────────────────────────────────────
-- 9. PARTNERS & SETTLEMENT
-- ─────────────────────────────────────────────────────────────────────────────────────
create or replace function public.admin_partners_list(p_include_archived boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_money boolean;
begin
  perform private.require_any_perm(array['partners.view','partners.edit','settlement.view']);
  perform private.ops_set_tz();
  v_money := private.admin_has_any(array['settlement.view','reports.view']);
  return coalesce((select jsonb_agg(
      jsonb_build_object('id', t.id, 'name', t.name, 'slug', t.slug, 'type', t.type::text, 'market', t.market::text,
        'country', coalesce(to_jsonb(t) ->> 'country_iso2', to_jsonb(t) ->> 'country'),
        'contact_email', coalesce(to_jsonb(t) ->> 'contact_email', to_jsonb(t) ->> 'email'),
        'partner_share_pct', t.partner_share_pct, 'created_at', t.created_at, 'archived_at', t.archived_at,
        'users', (select count(*) from public.admin_users a where a.tenant_id = t.id and a.active),
        'promo_codes', (select count(*) from public.promo_codes pc where pc.tenant_id = t.id),
        'units', case when v_money then s.units end, 'gross_usd', case when v_money then s.gross end,
        'net_profit_usd', case when v_money then s.net end,
        'payout_usd', case when v_money then round(case when t.type::text = 'house' then 0 else s.net * t.partner_share_pct / 100 end, 2) end,
        'last_sale', s.last_sale)
      order by (t.type::text = 'house') desc, t.archived_at is not null, t.name)
    from public.tenants t
    left join lateral (select coalesce(sum(l.units), 0) as units, round(coalesce(sum(l.gross_usd), 0), 2) as gross,
                              round(coalesce(sum(l.net_profit_usd), 0), 2) as net, max(l.sale_date) as last_sale
                         from public.v_sales_ledger l where l.tenant_id = t.id) s on true
   where coalesce(p_include_archived, false) or t.archived_at is null), '[]'::jsonb);
end $$;

create or replace function public.admin_partner_set_archived(p_tenant uuid, p_archived boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare t record;
begin
  perform private.require_perm('partners.edit');
  if p_archived is null then raise exception 'invalid_value'; end if;
  select id, name, slug, type::text as type into t from public.tenants where id = p_tenant for update;
  if not found then raise exception 'partner_not_found'; end if;
  if t.type = 'house' then raise exception 'house_tenant_protected' using detail = 'The PrimeSIM house account cannot be archived.'; end if;
  update public.tenants set archived_at = case when p_archived then coalesce(archived_at, now()) end where id = p_tenant;
  perform private.admin_log(case when p_archived then 'partner_archive' else 'partner_restore' end,
                            jsonb_build_object('tenant_id', p_tenant, 'slug', t.slug, 'name', t.name));
  return jsonb_build_object('ok', true, 'tenant_id', p_tenant, 'archived', p_archived);
end $$;

-- Monthly settlement (v_partner_settlement_monthly) for the months touched by the range.
create or replace function public.admin_report_settlement(p_from date default null, p_to date default null, p_tenant uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_from date; v_to date;
begin
  perform private.require_perm('settlement.view');
  perform private.ops_set_tz();
  select d_from, d_to into v_from, v_to from private.ops_range(coalesce(p_from, (date_trunc('month', now()) - interval '11 months')::date), p_to);
  v_from := date_trunc('month', v_from)::date;
  return jsonb_build_object('from', v_from, 'to', v_to,
    'rows', coalesce((select jsonb_agg(to_jsonb(s) order by s.month desc, s.tenant) from public.v_partner_settlement_monthly s
                       where s.month between v_from and v_to and (p_tenant is null or s.tenant_id = p_tenant)), '[]'::jsonb),
    'totals', (select jsonb_build_object('transactions', coalesce(sum(s.transactions), 0), 'units', coalesce(sum(s.units), 0),
                 'gross_usd', coalesce(sum(s.gross_usd), 0), 'cost_usd', coalesce(sum(s.cost_usd), 0), 'fees_usd', coalesce(sum(s.fees_usd), 0),
                 'net_profit_usd', coalesce(sum(s.net_profit_usd), 0), 'partner_payout_usd', coalesce(sum(s.partner_payout_usd), 0),
                 'primesim_profit_usd', coalesce(sum(s.primesim_profit_usd), 0))
                 from public.v_partner_settlement_monthly s
                where s.month between v_from and v_to and (p_tenant is null or s.tenant_id = p_tenant)));
end $$;


-- ─────────────────────────────────────────────────────────────────────────────────────
-- 10. REPORTS CENTRE  (each: {from, to, rows, totals}; reports.view)
-- ─────────────────────────────────────────────────────────────────────────────────────
create or replace function public.admin_report_sales_daily(p_from date default null, p_to date default null,
  p_channel text default null, p_tenant uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_from date; v_to date; v_channel text := nullif(btrim(coalesce(p_channel, '')), '');
begin
  perform private.require_perm('reports.view');
  perform private.ops_set_tz();
  select d_from, d_to into v_from, v_to from private.ops_range(p_from, p_to, 800);
  return (
    with s as (
      select l.sale_date, count(*) filter (where l.source = 'order') as orders, sum(l.units) as units, sum(l.gross_usd) as revenue,
             sum(l.cost_usd) as cost, sum(l.fees_usd) as fees, sum(l.net_profit_usd) as net
        from public.v_sales_ledger l
       where l.sale_date between v_from and v_to and (v_channel is null or l.channel = v_channel) and (p_tenant is null or l.tenant_id = p_tenant)
       group by 1)
    select jsonb_build_object('from', v_from, 'to', v_to,
      'rows', coalesce(jsonb_agg(jsonb_build_object('day', d.day, 'orders', coalesce(s.orders, 0), 'units', coalesce(s.units, 0),
                'revenue_usd', round(coalesce(s.revenue, 0), 2), 'cost_usd', round(coalesce(s.cost, 0), 2), 'fees_usd', round(coalesce(s.fees, 0), 2),
                'net_profit_usd', round(coalesce(s.net, 0), 2), 'margin_pct', round(100 * s.net / nullif(s.revenue, 0), 1)) order by d.day), '[]'::jsonb),
      'totals', jsonb_build_object('orders', coalesce(sum(s.orders), 0), 'units', coalesce(sum(s.units), 0),
                'revenue_usd', round(coalesce(sum(s.revenue), 0), 2), 'cost_usd', round(coalesce(sum(s.cost), 0), 2),
                'fees_usd', round(coalesce(sum(s.fees), 0), 2), 'net_profit_usd', round(coalesce(sum(s.net), 0), 2),
                'margin_pct', round(100 * sum(s.net) / nullif(sum(s.revenue), 0), 1)))
      from (select g::date as day from generate_series(v_from::timestamp, v_to::timestamp, interval '1 day') g) d
      left join s on s.sale_date = d.day);
end $$;

-- Item revenue = list price minus the order's promo discount spread over its items.
create or replace function public.admin_report_sales_by_destination(p_from date default null, p_to date default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_from date; v_to date;
begin
  perform private.require_perm('reports.view');
  perform private.ops_set_tz();
  select d_from, d_to into v_from, v_to from private.ops_range(p_from, p_to);
  return (
    with x as (
      select coalesce(private.ops_destination(p), '—') as destination, case when cardinality(p.countries) = 1 then (p.countries)[1]::text end as iso,
             count(distinct o.id) as orders, sum(oi.quantity) as units,
             sum(oi.quantity * oi.unit_price_usd * (1 - coalesce(o.discount_usd / nullif(o.gross_usd, 0), 0))) as revenue,
             sum(oi.quantity * oi.unit_cost_usd) as cost
        from public.orders o join public.order_items oi on oi.order_id = o.id left join public.products p on p.id = oi.product_id
       where private.ops_is_paid(o.status::text)
         and coalesce(o.paid_at, o.created_at) >= v_from and coalesce(o.paid_at, o.created_at) < v_to + 1
       group by 1, 2)
    select jsonb_build_object('from', v_from, 'to', v_to,
      'rows', coalesce(jsonb_agg(jsonb_build_object('destination', x.destination, 'country_iso2', x.iso, 'orders', x.orders, 'units', x.units,
                'revenue_usd', round(x.revenue, 2), 'cost_usd', round(x.cost, 2), 'margin_usd', round(x.revenue - x.cost, 2),
                'share_pct', round(100 * x.revenue / nullif((select sum(x2.revenue) from x x2), 0), 1)) order by x.revenue desc), '[]'::jsonb),
      'totals', jsonb_build_object('orders', coalesce(sum(x.orders), 0), 'units', coalesce(sum(x.units), 0),
                'revenue_usd', round(coalesce(sum(x.revenue), 0), 2), 'cost_usd', round(coalesce(sum(x.cost), 0), 2),
                'margin_usd', round(coalesce(sum(x.revenue - x.cost), 0), 2)))
      from x);
end $$;

create or replace function public.admin_report_sales_by_channel(p_from date default null, p_to date default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_from date; v_to date;
begin
  perform private.require_perm('reports.view');
  perform private.ops_set_tz();
  select d_from, d_to into v_from, v_to from private.ops_range(p_from, p_to);
  return (
    with x as (
      select l.channel, count(*) as transactions, sum(l.units) as units, sum(l.gross_usd) as revenue, sum(l.cost_usd) as cost,
             sum(l.fees_usd) as fees, sum(l.net_profit_usd) as net
        from public.v_sales_ledger l where l.sale_date between v_from and v_to group by 1)
    select jsonb_build_object('from', v_from, 'to', v_to,
      'rows', coalesce(jsonb_agg(jsonb_build_object('channel', x.channel, 'transactions', x.transactions, 'units', x.units,
                'revenue_usd', round(x.revenue, 2), 'cost_usd', round(x.cost, 2), 'fees_usd', round(x.fees, 2), 'net_profit_usd', round(x.net, 2),
                'margin_pct', round(100 * x.net / nullif(x.revenue, 0), 1),
                'share_pct', round(100 * x.revenue / nullif((select sum(x2.revenue) from x x2), 0), 1)) order by x.revenue desc), '[]'::jsonb),
      'totals', jsonb_build_object('transactions', coalesce(sum(x.transactions), 0), 'units', coalesce(sum(x.units), 0),
                'revenue_usd', round(coalesce(sum(x.revenue), 0), 2), 'cost_usd', round(coalesce(sum(x.cost), 0), 2),
                'fees_usd', round(coalesce(sum(x.fees), 0), 2), 'net_profit_usd', round(coalesce(sum(x.net), 0), 2),
                'margin_pct', round(100 * sum(x.net) / nullif(sum(x.revenue), 0), 1)))
      from x);
end $$;

create or replace function public.admin_report_sales_by_partner(p_from date default null, p_to date default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_from date; v_to date;
begin
  perform private.require_perm('reports.view');
  perform private.ops_set_tz();
  select d_from, d_to into v_from, v_to from private.ops_range(p_from, p_to);
  return (
    with x as (
      select t.id, t.name, t.type::text as type, t.partner_share_pct as share, count(*) as transactions, sum(l.units) as units,
             sum(l.gross_usd) as revenue, sum(l.cost_usd) as cost, sum(l.fees_usd) as fees, sum(l.net_profit_usd) as net,
             case when t.type::text = 'house' then 0 else sum(l.net_profit_usd) * t.partner_share_pct / 100 end as payout
        from public.v_sales_ledger l join public.tenants t on t.id = l.tenant_id
       where l.sale_date between v_from and v_to group by t.id)
    select jsonb_build_object('from', v_from, 'to', v_to,
      'rows', coalesce(jsonb_agg(jsonb_build_object('tenant_id', x.id, 'partner', x.name, 'type', x.type, 'share_pct', x.share,
                'transactions', x.transactions, 'units', x.units, 'revenue_usd', round(x.revenue, 2), 'cost_usd', round(x.cost, 2),
                'fees_usd', round(x.fees, 2), 'net_profit_usd', round(x.net, 2), 'partner_payout_usd', round(x.payout, 2),
                'primesim_profit_usd', round(x.net - x.payout, 2), 'margin_pct', round(100 * x.net / nullif(x.revenue, 0), 1))
                order by x.revenue desc), '[]'::jsonb),
      'totals', jsonb_build_object('transactions', coalesce(sum(x.transactions), 0), 'units', coalesce(sum(x.units), 0),
                'revenue_usd', round(coalesce(sum(x.revenue), 0), 2), 'cost_usd', round(coalesce(sum(x.cost), 0), 2),
                'fees_usd', round(coalesce(sum(x.fees), 0), 2), 'net_profit_usd', round(coalesce(sum(x.net), 0), 2),
                'partner_payout_usd', round(coalesce(sum(x.payout), 0), 2), 'primesim_profit_usd', round(coalesce(sum(x.net - x.payout), 0), 2)))
      from x);
end $$;

-- Gross margin per plan (revenue after promo discount minus purchase cost; payment fees are order-level and not included).
create or replace function public.admin_report_margin(p_from date default null, p_to date default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_from date; v_to date;
begin
  perform private.require_perm('reports.view');
  perform private.ops_set_tz();
  select d_from, d_to into v_from, v_to from private.ops_range(p_from, p_to);
  return (
    with x as (
      select p.id, coalesce(p.name, '—') as product, private.ops_destination(p) as destination,
             coalesce((to_jsonb(p) ->> 'cost_is_estimate')::boolean, false) as est,
             sum(oi.quantity) as units,
             sum(oi.quantity * oi.unit_price_usd * (1 - coalesce(o.discount_usd / nullif(o.gross_usd, 0), 0))) as revenue,
             sum(oi.quantity * oi.unit_cost_usd) as cost
        from public.orders o join public.order_items oi on oi.order_id = o.id left join public.products p on p.id = oi.product_id
       where private.ops_is_paid(o.status::text)
         and coalesce(o.paid_at, o.created_at) >= v_from and coalesce(o.paid_at, o.created_at) < v_to + 1
       group by p.id)
    select jsonb_build_object('from', v_from, 'to', v_to,
      'rows', coalesce(jsonb_agg(jsonb_build_object('product', x.product, 'destination', x.destination, 'units', x.units,
                'revenue_usd', round(x.revenue, 2), 'cost_usd', round(x.cost, 2), 'margin_usd', round(x.revenue - x.cost, 2),
                'margin_pct', round(100 * (x.revenue - x.cost) / nullif(x.revenue, 0), 1), 'cost_is_estimate', x.est)
                order by x.revenue - x.cost desc), '[]'::jsonb),
      'totals', jsonb_build_object('units', coalesce(sum(x.units), 0), 'revenue_usd', round(coalesce(sum(x.revenue), 0), 2),
                'cost_usd', round(coalesce(sum(x.cost), 0), 2), 'margin_usd', round(coalesce(sum(x.revenue - x.cost), 0), 2),
                'margin_pct', round(100 * sum(x.revenue - x.cost) / nullif(sum(x.revenue), 0), 1)))
      from x);
end $$;

-- Wallet liability now + credit that can still expire + monthly wallet movements in the range.
create or replace function public.admin_report_cashback_liability(p_from date default null, p_to date default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_from date; v_to date; v_summary jsonb;
begin
  perform private.require_perm('reports.view');
  perform private.ops_set_tz();
  select d_from, d_to into v_from, v_to from private.ops_range(coalesce(p_from, (date_trunc('month', now()) - interval '11 months')::date), p_to);
  with bal as (
    select l.customer_id, sum(l.amount_usd) as balance from public.wallet_ledger l group by 1 having sum(l.amount_usd) <> 0
  ), buckets as (
    select f.bucket_remaining as rem, f.bucket_expires_at as exp
      from (select distinct l.customer_id from public.wallet_ledger l where l.expires_at is not null and l.amount_usd > 0) c
      cross join lateral private.w2_wallet_fifo(c.customer_id) f
     where f.row_type = 'bucket' and f.bucket_remaining > 0 and f.bucket_expires_at > now()
  )
  select jsonb_build_object(
    'wallet_liability_usd', (select round(coalesce(sum(balance), 0), 2) from bal),
    'customers_with_balance', (select count(*) from bal where balance > 0),
    'promo_credit_usd', (select round(coalesce(sum(rem), 0), 2) from buckets),
    'expiring_30d_usd', (select round(coalesce(sum(rem), 0), 2) from buckets where exp < now() + interval '30 days'),
    'expiring_90d_usd', (select round(coalesce(sum(rem), 0), 2) from buckets where exp < now() + interval '90 days'))
    into v_summary;
  return (
    with m as (
      select date_trunc('month', l.created_at)::date as month,
             sum(l.amount_usd) filter (where l.kind::text = 'cashback' and l.amount_usd > 0) as cb_issued,
             -sum(l.amount_usd) filter (where l.kind::text = 'cashback' and l.amount_usd < 0) as cb_clawed,
             sum(l.amount_usd) filter (where l.kind::text = 'referral') as referral,
             -sum(l.amount_usd) filter (where l.kind::text = 'expiry') as expired,
             -sum(l.amount_usd) filter (where l.kind::text = 'purchase') as spent,
             sum(l.amount_usd) filter (where l.kind::text = 'topup') as topup,
             sum(l.amount_usd) filter (where l.kind::text = 'refund') as refunded,
             sum(l.amount_usd) filter (where l.kind::text = 'adjustment') as adjusted,
             sum(l.amount_usd) as net
        from public.wallet_ledger l where l.created_at >= v_from and l.created_at < v_to + 1 group by 1)
    select jsonb_build_object('from', v_from, 'to', v_to, 'summary', v_summary,
      'rows', coalesce(jsonb_agg(jsonb_build_object('month', m.month, 'cashback_issued_usd', coalesce(m.cb_issued, 0),
                'cashback_clawed_usd', coalesce(m.cb_clawed, 0), 'referral_usd', coalesce(m.referral, 0), 'expired_usd', coalesce(m.expired, 0),
                'spent_usd', coalesce(m.spent, 0), 'topup_usd', coalesce(m.topup, 0), 'refund_usd', coalesce(m.refunded, 0),
                'adjustment_usd', coalesce(m.adjusted, 0), 'net_change_usd', coalesce(m.net, 0)) order by m.month desc), '[]'::jsonb),
      'totals', jsonb_build_object('cashback_issued_usd', coalesce(sum(m.cb_issued), 0), 'cashback_clawed_usd', coalesce(sum(m.cb_clawed), 0),
                'referral_usd', coalesce(sum(m.referral), 0), 'expired_usd', coalesce(sum(m.expired), 0), 'spent_usd', coalesce(sum(m.spent), 0),
                'topup_usd', coalesce(sum(m.topup), 0), 'refund_usd', coalesce(sum(m.refunded), 0),
                'adjustment_usd', coalesce(sum(m.adjusted), 0), 'net_change_usd', coalesce(sum(m.net), 0)))
      from m);
end $$;

create or replace function public.admin_report_refunds(p_from date default null, p_to date default null, p_method text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_from date; v_to date; v_pii boolean; v_method text := nullif(btrim(coalesce(p_method, '')), '');
begin
  perform private.require_perm('reports.view');
  perform private.ops_set_tz();
  select d_from, d_to into v_from, v_to from private.ops_range(p_from, p_to);
  v_pii := private.admin_has('customers.pii');
  return (
    with x as (
      select r.*, o.order_no, c.email from public.refunds r join public.orders o on o.id = r.order_id
        left join public.customers c on c.id = r.customer_id
       where r.created_at >= v_from and r.created_at < v_to + 1 and (v_method is null or r.method = v_method))
    select jsonb_build_object('from', v_from, 'to', v_to,
      'rows', coalesce(jsonb_agg(jsonb_build_object('created_at', x.created_at, 'order_no', x.order_no, 'order_id', x.order_id,
                'email', private.ops_email(x.email, v_pii), 'method', x.method, 'amount_usd', x.amount_usd, 'status', x.status,
                'reason', x.reason, 'clawback_usd', x.clawback_usd, 'clawback_shortfall_usd', x.clawback_shortfall_usd,
                'requested_by', private.ops_admin_label(x.requested_by), 'confirmed_at', x.confirmed_at) order by x.created_at desc), '[]'::jsonb),
      'totals', jsonb_build_object('count', count(*), 'amount_usd', coalesce(sum(x.amount_usd) filter (where x.status <> 'failed'), 0),
                'wallet_usd', coalesce(sum(x.amount_usd) filter (where x.method = 'wallet' and x.status <> 'failed'), 0),
                'card_usd', coalesce(sum(x.amount_usd) filter (where x.method = 'card' and x.status <> 'failed'), 0),
                'pending_usd', coalesce(sum(x.amount_usd) filter (where x.status = 'pending'), 0),
                'failed', count(*) filter (where x.status = 'failed'), 'clawback_usd', coalesce(sum(x.clawback_usd), 0)))
      from x);
end $$;

create or replace function public.admin_report_promos(p_from date default null, p_to date default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_from date; v_to date;
begin
  perform private.require_perm('reports.view');
  perform private.ops_set_tz();
  select d_from, d_to into v_from, v_to from private.ops_range(p_from, p_to);
  return (
    with x as (
      select pc.id, pc.code, pc.type, pc.value, pc.active, t.name as partner,
             count(o.id) as uses, count(distinct r.customer_id) filter (where o.id is not null) as customers,
             coalesce(sum(r.discount_usd) filter (where o.id is not null), 0) as discount,
             coalesce(sum(o.gross_usd - o.discount_usd), 0) as revenue,
             coalesce(sum(private.w2_card_paid(o.id) * r.bonus_cashback_pct / 100) filter (where o.id is not null), 0) as bonus
        from public.promo_codes pc
        left join public.tenants t on t.id = pc.tenant_id
        left join public.promo_redemptions r on r.promo_id = pc.id
        left join public.orders o on o.id = r.order_id and private.ops_is_paid(o.status::text)
                                 and coalesce(o.paid_at, o.created_at) >= v_from and coalesce(o.paid_at, o.created_at) < v_to + 1
       group by pc.id, t.name)
    select jsonb_build_object('from', v_from, 'to', v_to,
      'rows', coalesce(jsonb_agg(jsonb_build_object('code', x.code, 'type', x.type, 'value', x.value, 'active', x.active, 'partner', x.partner,
                'uses', x.uses, 'customers', x.customers, 'discount_usd', round(x.discount, 2), 'revenue_usd', round(x.revenue, 2),
                'bonus_cashback_usd', round(x.bonus, 2), 'avg_order_usd', round(x.revenue / nullif(x.uses, 0), 2))
                order by x.uses desc, x.code), '[]'::jsonb),
      'totals', jsonb_build_object('uses', coalesce(sum(x.uses), 0), 'discount_usd', round(coalesce(sum(x.discount), 0), 2),
                'revenue_usd', round(coalesce(sum(x.revenue), 0), 2), 'bonus_cashback_usd', round(coalesce(sum(x.bonus), 0), 2)))
      from x);
end $$;

-- In-app calling usage per day (020). reports.view or calling.manage.
create or replace function public.admin_report_calling(p_from date default null, p_to date default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_from date; v_to date;
begin
  perform private.require_any_perm(array['reports.view','calling.manage']);
  perform private.ops_set_tz();
  select d_from, d_to into v_from, v_to from private.ops_range(p_from, p_to, 800);
  return (
    with x as (
      select s.created_at::date as day, count(*) as calls, count(*) filter (where s.answered_at is not null) as answered,
             count(*) filter (where s.status = 'missed') as missed, count(*) filter (where s.status = 'declined') as declined,
             count(*) filter (where s.status = 'blocked') as blocked, count(*) filter (where s.status = 'failed') as failed,
             count(*) filter (where s.kind = 'video') as video, count(distinct s.caller_id) as callers,
             coalesce(sum(extract(epoch from (s.ended_at - s.answered_at))) filter (where s.answered_at is not null and s.ended_at is not null), 0) as secs
        from public.call_sessions s where s.created_at >= v_from and s.created_at < v_to + 1 group by 1)
    select jsonb_build_object('from', v_from, 'to', v_to,
      'rows', coalesce(jsonb_agg(jsonb_build_object('day', x.day, 'calls', x.calls, 'answered', x.answered, 'missed', x.missed,
                'declined', x.declined, 'blocked', x.blocked, 'failed', x.failed, 'video', x.video, 'callers', x.callers,
                'minutes', round((x.secs / 60)::numeric, 1), 'answer_rate_pct', round(100.0 * x.answered / nullif(x.calls, 0), 1))
                order by x.day desc), '[]'::jsonb),
      'totals', jsonb_build_object('calls', coalesce(sum(x.calls), 0), 'answered', coalesce(sum(x.answered), 0), 'missed', coalesce(sum(x.missed), 0),
                'declined', coalesce(sum(x.declined), 0), 'blocked', coalesce(sum(x.blocked), 0), 'failed', coalesce(sum(x.failed), 0),
                'video', coalesce(sum(x.video), 0), 'minutes', round((coalesce(sum(x.secs), 0) / 60)::numeric, 1),
                'answer_rate_pct', round(100.0 * sum(x.answered) / nullif(sum(x.calls), 0), 1)),
      'by_country', (select coalesce(jsonb_agg(jsonb_build_object('country', y.country, 'calls', y.n, 'blocked', y.blocked) order by y.n desc), '[]'::jsonb)
                       from (select coalesce(s.caller_country, '?') as country, count(*) as n, count(*) filter (where s.status = 'blocked') as blocked
                               from public.call_sessions s where s.created_at >= v_from and s.created_at < v_to + 1 group by 1) y))
      from x);
end $$;


-- ─────────────────────────────────────────────────────────────────────────────────────
-- 11. SUPPLIER API SETTINGS  (settings key 'supplier_api'; secret NAMES only — values live in Supabase secrets)
-- ─────────────────────────────────────────────────────────────────────────────────────
create or replace function public.admin_supplier_config_get()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v jsonb; v_suppliers jsonb := '[]'::jsonb;
begin
  perform private.require_perm('supplier_api.manage');
  v := coalesce(private.ops_setting('supplier_api'), '{}'::jsonb);
  if to_regclass('public.suppliers') is not null then
    execute $q$select coalesce(jsonb_agg(jsonb_build_object('code', coalesce(to_jsonb(s) ->> 'code', to_jsonb(s) ->> 'slug'),
                       'name', to_jsonb(s) ->> 'name', 'status', to_jsonb(s) ->> 'status', 'priority', to_jsonb(s) ->> 'priority')), '[]'::jsonb)
                from public.suppliers s$q$ into v_suppliers;
  end if;
  return jsonb_build_object(
    'config', jsonb_build_object('supplier_code', v ->> 'supplier_code', 'base_url', v ->> 'base_url', 'mode', coalesce(v ->> 'mode', 'test'),
        'auth_type', coalesce(v ->> 'auth_type', 'bearer'), 'api_key_secret', v ->> 'api_key_secret', 'api_secret_secret', v ->> 'api_secret_secret',
        'webhook_secret', v ->> 'webhook_secret', 'timeout_ms', coalesce((v ->> 'timeout_ms')::int, 15000), 'notes', v ->> 'notes'),
    'updated_at', v ->> 'updated_at', 'updated_by', private.ops_admin_label(nullif(v ->> 'updated_by', '')::uuid),
    'suppliers', v_suppliers, 'payment_mode', private.ops_setting_text('payment_mode'));
end $$;

create or replace function public.admin_supplier_config_set(p_config jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_url text := nullif(btrim(coalesce(p_config ->> 'base_url', '')), ''); v_mode text := coalesce(nullif(p_config ->> 'mode', ''), 'test');
        v_auth text := coalesce(nullif(p_config ->> 'auth_type', ''), 'bearer'); v_timeout int; k text; v_name text; v jsonb;
begin
  perform private.require_perm('supplier_api.manage');
  if p_config is null or jsonb_typeof(p_config) <> 'object' then raise exception 'invalid_config'; end if;
  if v_mode not in ('test', 'live') then raise exception 'invalid_mode'; end if;
  if v_auth not in ('bearer', 'basic', 'hmac', 'oauth2_client', 'api_key_header') then raise exception 'invalid_auth_type'; end if;
  if v_url is not null and v_url !~ '^https://[a-z0-9]([a-z0-9.-]*[a-z0-9])?(:[0-9]{2,5})?(/[A-Za-z0-9._~/-]*)?$' then
    raise exception 'invalid_base_url' using detail = 'Use https://host/path without user name, password or query string.';
  end if;
  foreach k in array array['api_key_secret', 'api_secret_secret', 'webhook_secret'] loop
    v_name := nullif(btrim(coalesce(p_config ->> k, '')), '');
    if v_name is not null and v_name !~ '^[A-Z][A-Z0-9_]{2,63}$' then
      raise exception 'invalid_secret_name' using detail = k || ': enter the NAME of the Supabase secret (A-Z, 0-9, _), never its value.';
    end if;
  end loop;
  begin v_timeout := coalesce(nullif(p_config ->> 'timeout_ms', '')::int, 15000);
  exception when others then raise exception 'invalid_timeout'; end;
  if v_timeout < 1000 or v_timeout > 120000 then raise exception 'invalid_timeout' using detail = '1000 - 120000 ms'; end if;
  if v_mode = 'live' and (v_url is null or nullif(btrim(coalesce(p_config ->> 'api_key_secret', '')), '') is null) then
    raise exception 'live_needs_url_and_key' using detail = 'Live mode needs a base URL and the API key secret name.';
  end if;
  if length(coalesce(p_config ->> 'notes', '')) > 500 then raise exception 'notes_too_long'; end if;
  v := jsonb_build_object('supplier_code', nullif(btrim(coalesce(p_config ->> 'supplier_code', '')), ''), 'base_url', v_url, 'mode', v_mode,
        'auth_type', v_auth, 'api_key_secret', nullif(btrim(coalesce(p_config ->> 'api_key_secret', '')), ''),
        'api_secret_secret', nullif(btrim(coalesce(p_config ->> 'api_secret_secret', '')), ''),
        'webhook_secret', nullif(btrim(coalesce(p_config ->> 'webhook_secret', '')), ''), 'timeout_ms', v_timeout,
        'notes', nullif(btrim(coalesce(p_config ->> 'notes', '')), ''), 'updated_at', now(), 'updated_by', auth.uid());
  perform private.ops_setting_set('supplier_api', v);
  perform private.admin_log('supplier_config_set', v - 'updated_by' - 'updated_at');
  return public.admin_supplier_config_get();
end $$;


-- ─────────────────────────────────────────────────────────────────────────────────────
-- 12. SITE CONTENT
-- ─────────────────────────────────────────────────────────────────────────────────────
create or replace function private.ops_content_perm(p_key text)
returns text language sql immutable set search_path = '' as $$
  select case when p_key like 'app\_%' then 'content.app.edit' else 'content.web.edit' end
$$;

create or replace function private.ops_href_ok(p text)
returns boolean language sql immutable set search_path = '' as $$
  select p is null or p ~ '^(#[A-Za-z0-9_-]*|/([A-Za-z0-9_.~%?=&#/-]*)|https://[A-Za-z0-9]([A-Za-z0-9.-]*[A-Za-z0-9])?(/[^\s<>"'']*)?)$' and p !~ '^//'
$$;

-- Keeps only the known fields of each content kind and enforces lengths / safe links.
create or replace function private.ops_content_clean(p_key text, p_value jsonb)
returns jsonb language plpgsql immutable set search_path = '' as $$
declare v jsonb := '{}'::jsonb; f text; t text; v_max int;
begin
  if p_key not in ('marquee', 'home_banner', 'app_announcement') then raise exception 'invalid_content_key'; end if;
  if p_value is null or jsonb_typeof(p_value) <> 'object' then raise exception 'invalid_content_value'; end if;
  foreach f in array (case when p_key = 'marquee' then array['text','badge','icon','href'] else array['title','body','cta_label','cta_href','tone'] end) loop
    t := nullif(btrim(regexp_replace(coalesce(p_value ->> f, ''), '[[:cntrl:]]', ' ', 'g')), '');
    v_max := case f when 'text' then 160 when 'badge' then 24 when 'icon' then 20 when 'title' then 90 when 'body' then 280
                    when 'cta_label' then 40 when 'tone' then 12 else 300 end;
    if length(coalesce(t, '')) > v_max then raise exception 'content_too_long' using detail = format('%s: max. %s characters', f, v_max); end if;
    if t is not null then v := v || jsonb_build_object(f, t); end if;
  end loop;
  if p_key = 'marquee' and not (v ? 'text') then raise exception 'content_text_required'; end if;
  if p_key <> 'marquee' and not (v ? 'title') then raise exception 'content_title_required'; end if;
  if v ? 'icon' and (v ->> 'icon') not in ('percent','gift','tag','globe','infinity','chat','bolt','shield','coin') then raise exception 'invalid_icon'; end if;
  if v ? 'tone' and (v ->> 'tone') not in ('info','promo','warning') then raise exception 'invalid_tone'; end if;
  if not private.ops_href_ok(v ->> 'href') or not private.ops_href_ok(v ->> 'cta_href') then
    raise exception 'invalid_link' using detail = 'Links must start with / or # or https://';
  end if;
  return v;
end $$;

create or replace function public.admin_site_content_list(p_include_archived boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_web boolean; v_app boolean;
begin
  perform private.require_any_perm(array['content.web.edit','content.app.edit']);
  v_web := private.admin_has('content.web.edit'); v_app := private.admin_has('content.app.edit');
  return jsonb_build_object('can_web', v_web, 'can_app', v_app,
    'rows', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'key', s.key, 'locale', s.locale, 'value', s.value, 'active', s.active,
        'sort', s.sort, 'starts_at', s.starts_at, 'ends_at', s.ends_at, 'archived_at', s.archived_at, 'updated_at', s.updated_at,
        'updated_by', private.ops_admin_label(s.updated_by),
        'live', s.active and s.archived_at is null and (s.starts_at is null or s.starts_at <= now()) and (s.ends_at is null or s.ends_at > now()))
        order by s.key, s.locale, s.sort, s.created_at)
      from public.site_content s
     where (coalesce(p_include_archived, false) or s.archived_at is null)
       and ((v_web and s.key not like 'app\_%') or (v_app and s.key like 'app\_%'))), '[]'::jsonb));
end $$;

-- p_item: {id?, key, locale, value{}, active?, sort?, starts_at?, ends_at?}. Without id a new item is added at the end.
create or replace function public.admin_site_content_upsert(p_item jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_id uuid := private.ops_uuid(p_item ->> 'id'); v_key text := p_item ->> 'key'; v_locale text := lower(btrim(coalesce(p_item ->> 'locale', '')));
        v_value jsonb; v_old public.site_content; v_start timestamptz; v_end timestamptz;
begin
  perform private.require_any_perm(array['content.web.edit','content.app.edit']);
  if v_id is not null then
    select * into v_old from public.site_content where id = v_id for update;
    if not found then raise exception 'content_not_found'; end if;
    v_key := v_old.key;
  end if;
  if v_key is null or v_key not in ('marquee', 'home_banner', 'app_announcement') then raise exception 'invalid_content_key'; end if;
  perform private.require_perm(private.ops_content_perm(v_key));
  if v_locale !~ '^[a-z]{2}$' then raise exception 'invalid_locale'; end if;
  v_value := private.ops_content_clean(v_key, p_item -> 'value');
  begin
    v_start := nullif(p_item ->> 'starts_at', '')::timestamptz; v_end := nullif(p_item ->> 'ends_at', '')::timestamptz;
  exception when others then raise exception 'invalid_date'; end;
  if v_start is not null and v_end is not null and v_end <= v_start then raise exception 'invalid_window' using detail = 'End must be after start.'; end if;
  if v_id is null then
    insert into public.site_content (key, locale, value, active, sort, starts_at, ends_at, created_by, updated_by)
    values (v_key, v_locale, v_value, coalesce((p_item ->> 'active')::boolean, true),
            coalesce((p_item ->> 'sort')::int, (select coalesce(max(s.sort), 0) + 10 from public.site_content s where s.key = v_key and s.locale = v_locale)),
            v_start, v_end, auth.uid(), auth.uid())
    returning id into v_id;
  else
    update public.site_content set locale = v_locale, value = v_value, active = coalesce((p_item ->> 'active')::boolean, active),
           sort = coalesce((p_item ->> 'sort')::int, sort), starts_at = v_start, ends_at = v_end, updated_by = auth.uid(), updated_at = now()
     where id = v_id;
  end if;
  perform private.admin_log('site_content_upsert', jsonb_build_object('id', v_id, 'key', v_key, 'locale', v_locale, 'value', v_value,
                            'previous', v_old.value));
  return jsonb_build_object('ok', true, 'id', v_id);
end $$;

-- p_action: activate | deactivate | archive | restore
create or replace function public.admin_site_content_set_state(p_id uuid, p_action text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare s public.site_content;
begin
  perform private.require_any_perm(array['content.web.edit','content.app.edit']);
  if p_action is null or p_action not in ('activate','deactivate','archive','restore') then raise exception 'invalid_action'; end if;
  select * into s from public.site_content where id = p_id for update;
  if not found then raise exception 'content_not_found'; end if;
  perform private.require_perm(private.ops_content_perm(s.key));
  update public.site_content set
         active = case p_action when 'activate' then true when 'deactivate' then false when 'archive' then false else active end,
         archived_at = case p_action when 'archive' then now() when 'restore' then null else archived_at end,
         updated_by = auth.uid(), updated_at = now()
   where id = p_id;
  perform private.admin_log('site_content_' || p_action, jsonb_build_object('id', p_id, 'key', s.key, 'locale', s.locale));
  return jsonb_build_object('ok', true, 'id', p_id, 'action', p_action);
end $$;

-- New display order of one list: ids in the wanted order (all of one key + locale).
create or replace function public.admin_site_content_reorder(p_ids uuid[])
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_keys text[]; n int;
begin
  perform private.require_any_perm(array['content.web.edit','content.app.edit']);
  if p_ids is null or cardinality(p_ids) = 0 or cardinality(p_ids) > 200 then raise exception 'invalid_ids'; end if;
  select array_agg(distinct s.key) into v_keys from public.site_content s where s.id = any(p_ids);
  if v_keys is null or cardinality(v_keys) <> 1 then raise exception 'invalid_ids' using detail = 'Reorder one list at a time.'; end if;
  perform private.require_perm(private.ops_content_perm(v_keys[1]));
  update public.site_content s set sort = u.o * 10, updated_by = auth.uid(), updated_at = now()
    from unnest(p_ids) with ordinality u(id, o) where s.id = u.id;
  get diagnostics n = row_count;
  perform private.admin_log('site_content_reorder', jsonb_build_object('key', v_keys[1], 'ids', to_jsonb(p_ids)));
  return jsonb_build_object('ok', true, 'updated', n);
end $$;

-- PUBLIC read (anon): live items of a locale; a kind without items in that locale falls back to 'en'.
-- {locale, marquee:[{id,text,badge,icon,href}], home_banner:[{id,title,body,cta_label,cta_href,tone}], app_announcement:[…]}
create or replace function public.public_site_content(p_locale text default 'en')
returns jsonb language sql stable security definer set search_path = '' as $$
  with loc as (select case when lower(coalesce(p_locale, '')) ~ '^[a-z]{2}' then left(lower(p_locale), 2) else 'en' end as l),
  live as (
    select s.* from public.site_content s
     where s.active and s.archived_at is null and (s.starts_at is null or s.starts_at <= now()) and (s.ends_at is null or s.ends_at > now())),
  pick as (
    select k.key, case when exists (select 1 from live x, loc where x.key = k.key and x.locale = loc.l) then (select l from loc) else 'en' end as locale
      from (values ('marquee'), ('home_banner'), ('app_announcement')) k(key))
  select jsonb_build_object('locale', (select l from loc)) || coalesce((
    select jsonb_object_agg(p.key, coalesce((select jsonb_agg(x.value || jsonb_build_object('id', x.id) order by x.sort, x.created_at)
                                               from live x where x.key = p.key and x.locale = p.locale), '[]'::jsonb))
      from pick p), '{}'::jsonb)
$$;


-- ─────────────────────────────────────────────────────────────────────────────────────
-- 13. RESELLER PORTAL  (reseller.portal; tenant from admin_users.tenant_id — see private.ops_reseller_tenant)
--     No end-customer personal data is returned here.
-- ─────────────────────────────────────────────────────────────────────────────────────
create or replace function public.admin_reseller_overview(p_from date default null, p_to date default null, p_tenant uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_tenant uuid; v_from date; v_to date; t record;
begin
  perform private.require_perm('reseller.portal');
  v_tenant := private.ops_reseller_tenant(p_tenant);
  perform private.ops_set_tz();
  select d_from, d_to into v_from, v_to from private.ops_range(p_from, p_to, 1100);
  select id, name, slug, type::text as type, partner_share_pct, archived_at into t from public.tenants where id = v_tenant;
  return jsonb_build_object(
    'tenant', jsonb_build_object('id', t.id, 'name', t.name, 'slug', t.slug, 'type', t.type, 'share_pct', t.partner_share_pct,
                                 'archived', t.archived_at is not null),
    'preview', not exists (select 1 from public.admin_users a where a.user_id = auth.uid() and a.tenant_id = v_tenant),
    'from', v_from, 'to', v_to,
    'kpi', private.ops_sales_kpi(v_from, v_to, v_tenant) || jsonb_build_object(
      'payout_usd', (select round(case when t.type = 'house' then 0 else coalesce(sum(l.net_profit_usd), 0) * t.partner_share_pct / 100 end, 2)
                       from public.v_sales_ledger l where l.tenant_id = v_tenant and l.sale_date between v_from and v_to)),
    'daily', (select coalesce(jsonb_agg(jsonb_build_object('day', d.day, 'units', coalesce(s.units, 0), 'revenue_usd', coalesce(s.revenue, 0)) order by d.day), '[]'::jsonb)
                from (select g::date as day from generate_series(v_from::timestamp, v_to::timestamp, interval '1 day') g) d
                left join (select l.sale_date, sum(l.units) as units, round(sum(l.gross_usd), 2) as revenue from public.v_sales_ledger l
                            where l.tenant_id = v_tenant and l.sale_date between v_from and v_to group by 1) s on s.sale_date = d.day),
    'promo_codes', coalesce((select jsonb_agg(jsonb_build_object('code', pc.code, 'type', pc.type, 'value', pc.value, 'active', pc.active,
                      'uses', (select count(*) from public.promo_redemptions r join public.orders o on o.id = r.order_id
                                where r.promo_id = pc.id and private.ops_is_paid(o.status::text))) order by pc.code)
                    from public.promo_codes pc where pc.tenant_id = v_tenant), '[]'::jsonb));
end $$;

create or replace function public.admin_reseller_sales(p_from date default null, p_to date default null, p_tenant uuid default null,
  p_limit integer default 50, p_offset integer default 0)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_tenant uuid; v_from date; v_to date; v_share numeric; v_house boolean;
        v_lim int := private.ops_limit(p_limit); v_off int := greatest(coalesce(p_offset, 0), 0);
begin
  perform private.require_perm('reseller.portal');
  v_tenant := private.ops_reseller_tenant(p_tenant);
  perform private.ops_set_tz();
  select d_from, d_to into v_from, v_to from private.ops_range(p_from, p_to, 1100);
  select partner_share_pct, type::text = 'house' into v_share, v_house from public.tenants where id = v_tenant;
  return jsonb_build_object('from', v_from, 'to', v_to, 'limit', v_lim, 'offset', v_off,
    'total', (select count(*) from public.v_sales_ledger l where l.tenant_id = v_tenant and l.sale_date between v_from and v_to),
    'rows', coalesce((select jsonb_agg(jsonb_build_object('date', l.sale_date, 'source', l.source, 'channel', l.channel,
        'reference', case when l.source = 'order' then (select o.order_no from public.orders o where o.id = l.source_id) else 'Toplu' end,
        'product', case when l.source = 'order' then (select p.name from public.order_items oi left join public.products p on p.id = oi.product_id
                                                       where oi.order_id = l.source_id order by oi.id limit 1) end,
        'units', l.units, 'gross_usd', round(l.gross_usd, 2), 'net_profit_usd', round(l.net_profit_usd, 2),
        'payout_usd', round(case when v_house then 0 else l.net_profit_usd * v_share / 100 end, 2)) order by l.sale_date desc, l.source_id)
      from (select * from public.v_sales_ledger l0 where l0.tenant_id = v_tenant and l0.sale_date between v_from and v_to
             order by l0.sale_date desc, l0.source_id limit v_lim offset v_off) l), '[]'::jsonb));
end $$;

create or replace function public.admin_reseller_esims(p_q text default null, p_tenant uuid default null,
  p_limit integer default 50, p_offset integer default 0)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_tenant uuid; v_q text := nullif(btrim(coalesce(p_q, '')), '');
        v_lim int := private.ops_limit(p_limit); v_off int := greatest(coalesce(p_offset, 0), 0);
begin
  perform private.require_perm('reseller.portal');
  v_tenant := private.ops_reseller_tenant(p_tenant);
  perform private.ops_set_tz();
  return jsonb_build_object('limit', v_lim, 'offset', v_off,
    'total', (select count(*) from public.esims e where e.tenant_id = v_tenant and (v_q is null or e.iccid like '%' || v_q || '%')),
    'installed', (select count(*) from public.esims e where e.tenant_id = v_tenant and e.installed_at is not null),
    'rows', coalesce((select jsonb_agg(jsonb_build_object('iccid', e.iccid, 'status', e.status::text, 'product', p.name,
        'data_total_mb', e.data_total_mb, 'data_used_mb', e.data_used_mb, 'installed_at', e.installed_at, 'created_at', e.created_at,
        'order_no', (select o.order_no from public.order_items oi join public.orders o on o.id = oi.order_id where oi.id = e.order_item_id))
        order by e.created_at desc)
      from (select * from public.esims e0 where e0.tenant_id = v_tenant and (v_q is null or e0.iccid like '%' || v_q || '%')
             order by e0.created_at desc limit v_lim offset v_off) e
      left join public.products p on p.id = e.product_id), '[]'::jsonb));
end $$;

create or replace function public.admin_reseller_settlement(p_from date default null, p_to date default null, p_tenant uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_tenant uuid; v_from date; v_to date;
begin
  perform private.require_perm('reseller.portal');
  v_tenant := private.ops_reseller_tenant(p_tenant);
  perform private.ops_set_tz();
  select d_from, d_to into v_from, v_to from private.ops_range(coalesce(p_from, (date_trunc('month', now()) - interval '11 months')::date), p_to);
  v_from := date_trunc('month', v_from)::date;
  return jsonb_build_object('from', v_from, 'to', v_to,
    'rows', coalesce((select jsonb_agg(jsonb_build_object('month', s.month, 'transactions', s.transactions, 'units', s.units,
                'gross_usd', s.gross_usd, 'cost_usd', s.cost_usd, 'fees_usd', s.fees_usd, 'net_profit_usd', s.net_profit_usd,
                'partner_payout_usd', s.partner_payout_usd) order by s.month desc)
              from public.v_partner_settlement_monthly s where s.tenant_id = v_tenant and s.month between v_from and v_to), '[]'::jsonb),
    'totals', (select jsonb_build_object('units', coalesce(sum(s.units), 0), 'gross_usd', coalesce(sum(s.gross_usd), 0),
                'net_profit_usd', coalesce(sum(s.net_profit_usd), 0), 'partner_payout_usd', coalesce(sum(s.partner_payout_usd), 0))
                 from public.v_partner_settlement_monthly s where s.tenant_id = v_tenant and s.month between v_from and v_to));
end $$;


-- ─────────────────────────────────────────────────────────────────────────────────────
-- 14. USERS: partner link of reseller users
-- ─────────────────────────────────────────────────────────────────────────────────────
create or replace function public.admin_user_tenants()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_perm('users.manage');
  return coalesce((select jsonb_agg(jsonb_build_object('user_id', a.user_id, 'tenant_id', a.tenant_id, 'tenant', t.name))
                     from public.admin_users a join public.tenants t on t.id = a.tenant_id), '[]'::jsonb);
end $$;

create or replace function public.admin_set_user_tenant(p_user_id uuid, p_tenant_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare t public.admin_users;
begin
  perform private.require_perm('users.manage');
  t := private.admin_check_target(auth.uid(), p_user_id);           -- not self; only admins the caller may manage
  if p_tenant_id is not null and not exists (select 1 from public.tenants x where x.id = p_tenant_id) then raise exception 'partner_not_found'; end if;
  update public.admin_users set tenant_id = p_tenant_id, updated_at = now() where user_id = p_user_id;
  perform private.admin_log('admin_user_tenant', jsonb_build_object('user_id', p_user_id, 'from', t.tenant_id, 'to', p_tenant_id));
  return jsonb_build_object('ok', true, 'user_id', p_user_id, 'tenant_id', p_tenant_id);
end $$;


-- ─────────────────────────────────────────────────────────────────────────────────────
-- 15. AUDIT SEARCH + EXPORT LOG
-- ─────────────────────────────────────────────────────────────────────────────────────
do $audit$
declare v_ts text := case when exists (select 1 from information_schema.columns where table_schema = 'public'
                                        and table_name = 'agent_actions' and column_name = 'created_at')
                          then 'coalesce(a.executed_at, a.created_at)' else 'a.executed_at' end;
begin
  execute format($f$
    create or replace function public.admin_audit_search(p_from date default null, p_to date default null, p_q text default null,
      p_agent text default null, p_actor uuid default null, p_limit integer default 100, p_offset integer default 0)
    returns jsonb language plpgsql security definer set search_path = '' as $b$
    declare v_q text := nullif(btrim(coalesce(p_q, '')), ''); v_like text; v_agent text := nullif(btrim(coalesce(p_agent, '')), '');
            v_lim int := private.ops_limit(p_limit, 100, 500); v_off int := greatest(coalesce(p_offset, 0), 0); v jsonb;
    begin
      perform private.require_perm('audit.view');
      perform private.ops_set_tz();
      if v_q is not null then v_like := private.ops_like(v_q); end if;
      with f as (
        select a.*, %1$s as at from public.agent_actions a
         where (p_from is null or %1$s >= p_from) and (p_to is null or %1$s < p_to + 1)
           and (v_agent is null or a.agent::text = v_agent)
           and (p_actor is null or a.approved_by = p_actor)
           and (v_q is null or a.action::text ilike v_like or a.rationale ilike v_like or a.input::text ilike v_like)
      )
      select jsonb_build_object('total', (select count(*) from f), 'limit', v_lim, 'offset', v_off,
        'agents', (select coalesce(jsonb_agg(distinct a.agent::text), '[]'::jsonb) from public.agent_actions a),
        'actors', (select coalesce(jsonb_agg(jsonb_build_object('id', x.approved_by, 'label', private.ops_admin_label(x.approved_by))), '[]'::jsonb)
                     from (select distinct a.approved_by from public.agent_actions a where a.approved_by is not null) x),
        'rows', coalesce((select jsonb_agg(jsonb_build_object('at', p.at, 'agent', p.agent::text, 'action', p.action::text, 'status', p.status::text,
                    'rationale', p.rationale, 'input', p.input, 'actor', private.ops_admin_label(p.approved_by), 'actor_id', p.approved_by)
                    order by p.at desc nulls last)
                  from (select * from f order by f.at desc nulls last limit v_lim offset v_off) p), '[]'::jsonb))
        into v;
      return v;
    end $b$ $f$, v_ts);
end $audit$;

-- Every file export of the console is recorded BEFORE the file is produced (the client refuses to export
-- when this call fails). Exports need finance.export or reports.view; the reseller portal ('reseller…') also
-- accepts reseller.portal. Returns who / when for the file's "Rapor bilgisi" block.
create or replace function public.admin_log_export(p_report text, p_format text, p_rows integer default null, p_meta jsonb default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_report text := left(btrim(coalesce(p_report, '')), 120); v_tz text;
begin
  perform private.require_any_perm(case when coalesce(p_report, '') like 'reseller%'
                                        then array['finance.export','reports.view','reseller.portal']
                                        else array['finance.export','reports.view'] end);
  if v_report = '' then raise exception 'report_required'; end if;
  if p_format is null or p_format not in ('xlsx', 'pdf', 'csv') then raise exception 'invalid_format'; end if;
  v_tz := private.ops_set_tz();
  perform private.admin_log('admin_export', jsonb_build_object('report', v_report, 'format', p_format, 'rows', p_rows,
                            'filters', case when pg_column_size(coalesce(p_meta, '{}'::jsonb)) < 4000 then p_meta end));
  return jsonb_build_object('ok', true, 'at', now(), 'timezone', v_tz, 'user', private.ops_admin_label(auth.uid()),
                            'email', (select u.email from auth.users u where u.id = auth.uid()));
end $$;


-- ─────────────────────────────────────────────────────────────────────────────────────
-- 16. PLATFORM / CALLING SETTINGS
-- ─────────────────────────────────────────────────────────────────────────────────────
create or replace function public.admin_platform_settings()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_live text;
begin
  perform private.require_any_perm(array['settings.edit','calling.manage']);
  select to_jsonb(p) #>> '{raw,livemode}' into v_live from public.payments p
   where p.provider = 'stripe' and p.status = 'succeeded' order by p.updated_at desc limit 1;
  return jsonb_build_object(
    'payment_mode', private.ops_setting_text('payment_mode'),
    'last_stripe_livemode', v_live,
    'report_timezone', private.ops_setting_text('report_timezone', 'Europe/Istanbul'),
    'can_edit_calling', private.admin_has('calling.manage'), 'can_edit_platform', private.admin_has('settings.edit'),
    'calling', jsonb_build_object(
      'calling_enabled', coalesce((private.ops_setting('calling_enabled') #>> '{}')::boolean, true),
      'calling_blocked_countries', case when jsonb_typeof(private.ops_setting('calling_blocked_countries')) = 'array'
                                        then private.ops_setting('calling_blocked_countries') else '["AE"]'::jsonb end,
      'calling_max_starts_per_hour', coalesce(nullif(private.ops_setting('calling_max_starts_per_hour') #>> '{}', '')::numeric, 20),
      'calling_ring_seconds', coalesce(nullif(private.ops_setting('calling_ring_seconds') #>> '{}', '')::numeric, 45)));
end $$;

-- p_key: calling_enabled (boolean) | calling_blocked_countries (array of ISO-3166 alpha-2) | calling_max_starts_per_hour (1..1000)
create or replace function public.admin_set_calling_setting(p_key text, p_value jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v jsonb; v_old jsonb;
begin
  perform private.require_perm('calling.manage');
  if p_value is null then raise exception 'invalid_value'; end if;
  if p_key = 'calling_enabled' then
    if jsonb_typeof(p_value) <> 'boolean' then raise exception 'invalid_value'; end if;
    v := p_value;
  elsif p_key = 'calling_blocked_countries' then
    if jsonb_typeof(p_value) <> 'array' or jsonb_array_length(p_value) > 250 then raise exception 'invalid_value'; end if;
    if exists (select 1 from jsonb_array_elements(p_value) e where jsonb_typeof(e) <> 'string' or upper(btrim(e #>> '{}')) !~ '^[A-Z]{2}$') then
      raise exception 'invalid_country' using detail = 'Use two-letter country codes, e.g. AE.';
    end if;
    select coalesce(jsonb_agg(x.c order by x.c), '[]'::jsonb) into v
      from (select distinct upper(btrim(e #>> '{}')) as c from jsonb_array_elements(p_value) e) x;
  elsif p_key = 'calling_max_starts_per_hour' then
    if jsonb_typeof(p_value) <> 'number' or (p_value #>> '{}')::numeric <> trunc((p_value #>> '{}')::numeric)
       or (p_value #>> '{}')::numeric not between 1 and 1000 then
      raise exception 'invalid_value' using detail = 'Whole number between 1 and 1000.';
    end if;
    v := p_value;
  else
    raise exception 'setting_not_allowed';
  end if;
  v_old := private.ops_setting(p_key);
  perform private.ops_setting_set(p_key, v);
  perform private.admin_log('calling_setting', jsonb_build_object('key', p_key, 'value', v, 'previous', v_old));
  return public.admin_platform_settings();
end $$;

-- p_key: report_timezone (IANA name, e.g. Europe/Istanbul)
create or replace function public.admin_set_platform_setting(p_key text, p_value jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_old jsonb; v_tz text;
begin
  perform private.require_perm('settings.edit');
  if p_key <> 'report_timezone' then raise exception 'setting_not_allowed'; end if;
  v_tz := btrim(coalesce(p_value #>> '{}', ''));
  if not exists (select 1 from pg_catalog.pg_timezone_names n where n.name = v_tz) then
    raise exception 'invalid_timezone' using detail = 'Use an IANA time zone such as Europe/Istanbul.';
  end if;
  v_old := private.ops_setting(p_key);
  perform private.ops_setting_set(p_key, to_jsonb(v_tz));
  perform private.admin_log('platform_setting', jsonb_build_object('key', p_key, 'value', v_tz, 'previous', v_old));
  return public.admin_platform_settings();
end $$;


-- ─────────────────────────────────────────────────────────────────────────────────────
-- 17. GRANTS
-- ─────────────────────────────────────────────────────────────────────────────────────
do $gr$
declare r record;
begin
  -- private helpers: nobody through the API
  for r in select p.oid::regprocedure as f from pg_proc p
            where p.pronamespace = 'private'::regnamespace and p.proname like 'ops\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated', r.f);
  end loop;
  -- console RPCs: signed-in users only (each checks its permission first)
  for r in select p.oid::regprocedure as f from pg_proc p
            where p.pronamespace = 'public'::regnamespace
              and p.proname in ('admin_ops_meta','admin_dashboard_kpis','admin_orders_search','admin_order_detail','admin_order_cancel',
                'admin_order_resend_esim','admin_customers_search','admin_customer_detail','admin_customer_wallet','admin_esims_search',
                'admin_esim_detail','admin_tickets_search','admin_ticket_detail','admin_ticket_assign','admin_ticket_reply',
                'admin_ticket_set_status','admin_ticket_escalate','admin_refunds_queue','admin_partners_list','admin_partner_set_archived',
                'admin_report_settlement','admin_report_sales_daily','admin_report_sales_by_destination','admin_report_sales_by_channel',
                'admin_report_sales_by_partner','admin_report_margin','admin_report_cashback_liability','admin_report_refunds',
                'admin_report_promos','admin_report_calling','admin_supplier_config_get','admin_supplier_config_set',
                'admin_site_content_list','admin_site_content_upsert','admin_site_content_set_state','admin_site_content_reorder',
                'admin_reseller_overview','admin_reseller_sales','admin_reseller_esims','admin_reseller_settlement',
                'admin_user_tenants','admin_set_user_tenant','admin_audit_search','admin_log_export','admin_platform_settings',
                'admin_set_calling_setting','admin_set_platform_setting') loop
    execute format('revoke all on function %s from public, anon', r.f);
    execute format('grant execute on function %s to authenticated, service_role', r.f);
  end loop;
  -- public content: anyone may read live items
  revoke all on function public.public_site_content(text) from public;
  grant execute on function public.public_site_content(text) to anon, authenticated, service_role;
end
$gr$;

-- =====================================================================================
-- After applying: run supabase/tests/051_admin_ops_test.sql, then get_advisors(security).
-- Expected INFO only: "RLS enabled, no policy" on site_content and ticket_ops (intended: RPC-only access).
-- =====================================================================================
