-- =====================================================================================
-- 010_wallet_v2.sql — Wallet & cashback v2: tiers, promo codes, cashback expiry, refunds
-- Owner: payments-wallet. PENDING: orchestrator applies with apply_migration AFTER
-- 009_wallet_enum.sql has been applied (needs enum value wallet_entry_kind 'expiry').
-- Idempotent: safe to re-run.
-- =====================================================================================
--
-- LIVE SCHEMA THIS IS WRITTEN AGAINST (from the orchestrator, 5 Dec 2026):
--   wallet_ledger(id int8, customer_id uuid, amount_usd, kind wallet_entry_kind, order_id uuid, note, created_at)
--   payments(id, order_id, customer_id, purpose, provider 'stripe'|'wallet'|'test', provider_ref, amount_usd,
--            status 'pending'|'succeeded'|'failed', raw, created_at, updated_at)
--   orders(..., status order_status{pending,paid,provisioning,completed,failed,refunded,cancelled}, gross_usd, paid_at, ...)
--   settings(key, value jsonb); private.setting_num(key), private.setting_text(key)
--   private.wallet_post(p_customer, p_amount, p_kind wallet_entry_kind, p_order uuid, p_note) returns numeric
--   public.checkout(uuid, boolean, text) -> jsonb (v1), private.reward_order(p_order), public.order_summary(uuid)
--   public.admin_refund_to_wallet(p_order, p_reason), private.require_admin(), private.fulfil_order(uuid)
--
-- REMAINING ASSUMPTIONS (section 0 checks them and aborts with a clear message):
--  R1  checkout v1 called with p_use_wallet = false while payment_mode = 'stripe' creates a pending
--      order + order_items + ONE pending stripe payment for the full price and moves no money
--      (matches the step list given). The promo path relies on that; see section 8.
--  R2  order_summary(p_order uuid) returns jsonb including order_id.
--  R3  agent_actions columns used: agent, action, input (jsonb), rationale, status ('executed'),
--      approved_by, executed_at. agent value 'admin' (if agent is an enum, the first existing label of
--      admin|payments|wallet|support|fraud is used).
--  R4  esims has order_id and status accepts 'cancelled' (used on a FULL refund, like admin_refund_to_wallet).
--      If esims.order_id does not exist, eSIM cancellation is skipped with a notice.
--  R5  private.setting_num(key) returns null for a missing key.
--
-- DESIGN DECISIONS
--  * orders.gross_usd stays = list price (partner reports comparable); discount in orders.discount_usd.
--    Money actually paid = sum of succeeded payments = gross_usd - discount_usd.
--    NOTE: v_sales_ledger therefore over-states revenue of promo orders by the discount until it
--    subtracts discount_usd (left unchanged here; orchestrator/owner decision).
--  * public.checkout(3 args) is moved to private.checkout_v1 (not lost) and the new 4-arg public.checkout
--    delegates to it unchanged when no promo code is given, so idempotency, velocity limit,
--    order creation, test mode etc. stay exactly as live. The promo path calls v1 with p_use_wallet=false
--    (order + pending card payment for the list price), then applies discount → wallet → card.
--  * Cashback clawback = NEGATIVE 'cashback' ledger row with the order_id (legacy admin_refund_to_wallet
--    refunded gross - cashback instead; orders it refunded have status 'refunded' and cannot be refunded again).
--  * Payment refund state lives in new columns payments.refund_status / refunded_usd (payments.status untouched).
--
-- KNOWN LIMITATIONS
--  * expire_cashback() computes FIFO before taking the wallet lock; it takes the same advisory lock
--    as wallet_post (hashtext('wallet:'||customer)) first, so concurrent spends wait. ✓
--  * An unpaid 'pending' promo order holds its redemption for promo_reservation_minutes (30).
-- =====================================================================================


-- ─────────────────────────────────────────────────────────────────────────────────────
-- 0. PREFLIGHT
-- ─────────────────────────────────────────────────────────────────────────────────────
do $pre$
begin
  if not exists (select 1 from pg_enum e join pg_type t on t.oid = e.enumtypid
                 where t.typname = 'wallet_entry_kind' and e.enumlabel = 'expiry') then
    raise exception '010 preflight: apply 009_wallet_enum.sql first (wallet_entry_kind lacks ''expiry'')';
  end if;
  if to_regprocedure('private.wallet_post(uuid,numeric,public.wallet_entry_kind,uuid,text)') is null then
    raise exception '010 preflight: private.wallet_post(uuid,numeric,wallet_entry_kind,uuid,text) not found';
  end if;
  if to_regprocedure('public.checkout(uuid,boolean,text)') is null and to_regprocedure('private.checkout_v1(uuid,boolean,text)') is null then
    raise exception '010 preflight: checkout(uuid,boolean,text) not found';
  end if;
  if to_regprocedure('public.order_summary(uuid)') is null then raise exception '010 preflight: order_summary(uuid) missing'; end if;
  if to_regprocedure('private.fulfil_order(uuid)') is null then raise exception '010 preflight: fulfil_order(uuid) missing'; end if;
  if to_regprocedure('private.setting_num(text)') is null or to_regprocedure('private.setting_text(text)') is null then
    raise exception '010 preflight: private.setting_num/setting_text(text) missing';
  end if;
  if to_regprocedure('private.reward_order(uuid)') is null and to_regprocedure('private.reward_order_v1(uuid)') is null then
    raise exception '010 preflight: private.reward_order(uuid) missing';
  end if;
  if to_regprocedure('public.admin_refund_to_wallet(uuid,text)') is null
     and to_regprocedure('private.admin_refund_to_wallet_v1(uuid,text)') is null then
    raise exception '010 preflight: admin_refund_to_wallet(uuid,text) missing';
  end if;
  if (select count(*) from information_schema.columns where table_schema='public' and table_name='agent_actions'
       and column_name in ('agent','action','input','rationale','status','approved_by','executed_at')) < 7 then
    raise exception '010 preflight: agent_actions lacks one of agent,action,input,rationale,status,approved_by,executed_at';
  end if;
end
$pre$;


-- ─────────────────────────────────────────────────────────────────────────────────────
-- 1. SCHEMA
-- ─────────────────────────────────────────────────────────────────────────────────────
alter table public.wallet_ledger add column if not exists expires_at timestamptz;
alter table public.wallet_ledger add column if not exists expiry_of bigint references public.wallet_ledger(id);
comment on column public.wallet_ledger.expires_at is 'cashback/referral credits only: unused remainder expires at this time';
comment on column public.wallet_ledger.expiry_of  is 'kind expiry only: the credit entry whose remainder expired';
create index if not exists wallet_ledger_customer_created_idx on public.wallet_ledger (customer_id, created_at, id);
create index if not exists wallet_ledger_expires_idx on public.wallet_ledger (expires_at) where expires_at is not null;
create index if not exists wallet_ledger_order_idx on public.wallet_ledger (order_id) where order_id is not null;
create unique index if not exists wallet_ledger_expiry_once on public.wallet_ledger (expiry_of) where expiry_of is not null;

create table if not exists public.promo_codes (
  id                 uuid primary key default gen_random_uuid(),
  code               text not null check (code ~ '^[A-Z0-9_-]{3,32}$'),
  type               text not null check (type in ('percent_off','fixed_off','bonus_cashback')),
  value              numeric(12,2) not null check (value > 0),
  min_order_usd      numeric(12,2) not null default 0 check (min_order_usd >= 0),
  max_uses           integer check (max_uses is null or max_uses > 0),
  per_customer_limit integer default 1 check (per_customer_limit is null or per_customer_limit > 0),
  starts_at          timestamptz,
  ends_at            timestamptz,
  active             boolean not null default true,
  tenant_id          uuid references public.tenants(id),
  note               text,
  created_by         uuid,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  constraint promo_percent_max check (type <> 'percent_off' or value <= 100),
  constraint promo_bonus_max   check (type <> 'bonus_cashback' or value <= 50),
  constraint promo_window      check (ends_at is null or starts_at is null or ends_at > starts_at)
);
create unique index if not exists promo_codes_code_ci on public.promo_codes (upper(code));

create table if not exists public.promo_redemptions (
  id                 uuid primary key default gen_random_uuid(),
  promo_id           uuid not null references public.promo_codes(id),
  customer_id        uuid not null references public.customers(id),
  order_id           uuid not null references public.orders(id),
  tenant_id          uuid references public.tenants(id),
  discount_usd       numeric(12,2) not null default 0,
  bonus_cashback_pct numeric(5,2) not null default 0,
  created_at         timestamptz not null default now(),
  constraint promo_redemptions_order_uniq unique (order_id)   -- idempotency: one promo per order
);
create index if not exists promo_redemptions_promo_idx on public.promo_redemptions (promo_id);
create index if not exists promo_redemptions_customer_idx on public.promo_redemptions (customer_id, promo_id);

alter table public.orders add column if not exists discount_usd numeric(12,2) not null default 0;
alter table public.orders add column if not exists promo_code_id uuid references public.promo_codes(id);

create table if not exists public.refunds (
  id                     uuid primary key default gen_random_uuid(),
  order_id               uuid not null references public.orders(id),
  customer_id            uuid not null references public.customers(id),
  payment_id             uuid references public.payments(id),
  method                 text not null check (method in ('wallet','card')),
  amount_usd             numeric(12,2) not null check (amount_usd > 0),
  status                 text not null check (status in ('pending','processing','succeeded','failed')),
  reason                 text not null,
  clawback_usd           numeric(12,2) not null default 0,
  clawback_shortfall_usd numeric(12,2) not null default 0,
  stripe_refund_id       text,
  error                  text,
  requested_by           uuid,
  created_at             timestamptz not null default now(),
  confirmed_at           timestamptz
);
create index if not exists refunds_order_idx on public.refunds (order_id);
create index if not exists refunds_payment_idx on public.refunds (payment_id);

alter table public.payments add column if not exists refund_status text
  check (refund_status is null or refund_status in ('refund_pending','partially_refunded','refunded'));
alter table public.payments add column if not exists refunded_usd numeric(12,2) not null default 0;

-- New tables: only security definer functions and service_role.
alter table public.promo_codes enable row level security;
alter table public.promo_redemptions enable row level security;
alter table public.refunds enable row level security;
revoke all on public.promo_codes, public.promo_redemptions, public.refunds from public, anon, authenticated;
grant all on public.promo_codes, public.promo_redemptions, public.refunds to service_role;
drop policy if exists refunds_own_select on public.refunds;
create policy refunds_own_select on public.refunds for select to authenticated
  using (customer_id in (select c.id from public.customers c where c.auth_user_id = (select auth.uid())));
grant select on public.refunds to authenticated;   -- own rows only (RLS)


-- ─────────────────────────────────────────────────────────────────────────────────────
-- 2. GENERATED HELPERS (settings writer, audit log, eSIM cancel)
-- ─────────────────────────────────────────────────────────────────────────────────────
do $gen$
declare
  s_schema text := case when to_regclass('private.settings') is not null then 'private' else 'public' end;
  v_agent_typ regtype; v_agent text := 'admin';
begin
  execute format($f$
    create or replace function private.w2_setting_set(p_key text, p_value jsonb, p_only_if_missing boolean default false)
    returns void language plpgsql security definer set search_path = '' as $b$
    begin
      if exists (select 1 from %1$I.settings where key = p_key) then
        if not p_only_if_missing then update %1$I.settings set value = p_value where key = p_key; end if;
      else
        insert into %1$I.settings (key, value) values (p_key, p_value);
      end if;
    end $b$ $f$, s_schema);

  select a.atttypid::regtype into v_agent_typ from pg_attribute a
   where a.attrelid = 'public.agent_actions'::regclass and a.attname = 'agent';
  if exists (select 1 from pg_type t where t.oid = v_agent_typ and t.typtype = 'e') then
    select l into v_agent from unnest(array['admin','payments','wallet','support','fraud']) with ordinality u(l, o)
     where exists (select 1 from pg_enum e where e.enumtypid = v_agent_typ and e.enumlabel = l) order by o limit 1;
    if v_agent is null then raise exception '010: no usable label in enum % for agent_actions.agent', v_agent_typ; end if;
  end if;
  execute format($f$
    create or replace function private.w2_log(p_action text, p_input jsonb, p_rationale text default null)
    returns void language sql security definer set search_path = '' as $b$
      insert into public.agent_actions (agent, action, input, rationale, status, approved_by, executed_at)
      values (%L, p_action, p_input, p_rationale, 'executed', auth.uid(), now())
    $b$ $f$, v_agent);

  if exists (select 1 from information_schema.columns where table_schema='public' and table_name='esims' and column_name='order_id') then
    execute $f$
      create or replace function private.w2_cancel_esims(p_order uuid) returns void
      language sql security definer set search_path = '' as $b$
        update public.esims set status = 'cancelled' where order_id = p_order and status::text <> 'cancelled'
      $b$ $f$;
  else
    raise notice '010: esims.order_id not found — full refunds will not cancel eSIMs';
    execute $f$ create or replace function private.w2_cancel_esims(p_order uuid) returns void
      language sql security definer set search_path = '' as $b$ select null::void $b$ $f$;
  end if;
end
$gen$;

create or replace function private.w2_setting(p_key text, p_default numeric)
returns numeric language sql stable security definer set search_path = '' as $$
  select coalesce(private.setting_num(p_key), p_default)
$$;


-- ─────────────────────────────────────────────────────────────────────────────────────
-- 3. SETTINGS DEFAULTS (existing values kept). cashback_pct (existing) = Silver rate.
-- ─────────────────────────────────────────────────────────────────────────────────────
do $defaults$ begin
  perform private.w2_setting_set('cashback_pct', '5'::jsonb, true);
  perform private.w2_setting_set('cashback_gold_pct', '7'::jsonb, true);
  perform private.w2_setting_set('cashback_platinum_pct', '10'::jsonb, true);
  perform private.w2_setting_set('tier_gold_min_spend_usd', '100'::jsonb, true);
  perform private.w2_setting_set('tier_platinum_min_spend_usd', '300'::jsonb, true);
  perform private.w2_setting_set('tier_window_months', '12'::jsonb, true);
  perform private.w2_setting_set('cashback_expiry_days', '365'::jsonb, true);   -- 0 = never expire
  perform private.w2_setting_set('promo_reservation_minutes', '30'::jsonb, true);
  perform private.w2_setting_set('admin_adjust_max_usd', '500'::jsonb, true);
end $defaults$;


-- ─────────────────────────────────────────────────────────────────────────────────────
-- 4. CORE HELPERS
-- ─────────────────────────────────────────────────────────────────────────────────────
create or replace function private.w2_balance(p_customer uuid)
returns numeric language sql stable security definer set search_path = '' as $$
  select coalesce(sum(l.amount_usd), 0)::numeric(12,2) from public.wallet_ledger l where l.customer_id = p_customer
$$;

-- Every balance change in this migration goes through private.wallet_post (lock + no negative balance).
create or replace function private.w2_post(p_customer uuid, p_amount numeric, p_kind text, p_order uuid, p_note text default null)
returns numeric language plpgsql security definer set search_path = '' as $$
begin
  if p_amount is null or round(p_amount, 2) = 0 then return private.w2_balance(p_customer); end if;
  return private.wallet_post(p_customer, round(p_amount, 2), p_kind::public.wallet_entry_kind, p_order, p_note);
end $$;

create or replace function private.w2_is_paid_order(p_status text)
returns boolean language sql immutable set search_path = '' as $$
  select p_status in ('paid','provisioning','completed')
$$;

-- BEFORE INSERT on wallet_ledger: expires_at for cashback/referral credits (also those posted by v1
-- code), and expiry_of for 'expiry' rows (passed by expire_cashback via a transaction-local GUC).
create or replace function private.w2_ledger_before_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_days numeric;
begin
  if new.amount_usd > 0 and new.kind::text in ('cashback','referral') and new.expires_at is null then
    v_days := private.w2_setting('cashback_expiry_days', 365);
    if v_days > 0 then new.expires_at := coalesce(new.created_at, now()) + make_interval(days => v_days::int); end if;
  end if;
  if new.kind::text = 'expiry' and new.expiry_of is null then
    new.expiry_of := nullif(current_setting('wallet.expiry_of', true), '')::bigint;
  end if;
  return new;
end $$;
drop trigger if exists w2_ledger_before_insert on public.wallet_ledger;
create trigger w2_ledger_before_insert before insert on public.wallet_ledger
  for each row execute function private.w2_ledger_before_insert();

-- Backfill: existing credits expire cashback_expiry_days after they were earned.
do $bf$
declare v_days numeric := private.w2_setting('cashback_expiry_days', 365);
begin
  if v_days > 0 then
    update public.wallet_ledger set expires_at = created_at + make_interval(days => v_days::int)
     where amount_usd > 0 and kind::text in ('cashback','referral') and expires_at is null;
  end if;
exception when others then
  raise notice '010: expires_at backfill skipped (%): existing credits will not expire', sqlerrm;
end $bf$;


-- ─────────────────────────────────────────────────────────────────────────────────────
-- 5. FIFO BUCKETS & EXPIRY
-- ─────────────────────────────────────────────────────────────────────────────────────
-- Replays a customer's ledger in (created_at, id) order. Credits with expires_at (cashback/referral)
-- are buckets; top-ups, refunds and positive adjustments never expire. A debit consumes:
--   1) for a clawback (negative cashback row): the cashback bucket of the same order first,
--   2) then buckets by expires_at (oldest-expiring first),
--   3) then non-expiring money.
-- An 'expiry' row consumes only its own bucket (expiry_of).
-- Output: one 'bucket' row per credit (with remaining) + one 'use' row per consumption.
create or replace function private.w2_wallet_fifo(p_customer uuid)
returns table (row_type text, bucket_id bigint, bucket_kind text, bucket_order uuid, bucket_amount numeric,
               bucket_remaining numeric, bucket_created_at timestamptz, bucket_expires_at timestamptz,
               use_ledger_id bigint, use_kind text, use_amount numeric, use_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
declare
  r record; i int; v_need numeric; v_take numeric;
  b_id bigint[] := '{}'; b_kind text[] := '{}'; b_ord uuid[] := '{}'; b_amt numeric[] := '{}';
  b_rem numeric[] := '{}'; b_at timestamptz[] := '{}'; b_exp timestamptz[] := '{}';
begin
  for r in select l.id as lid, l.kind::text as lkind, l.order_id as lord, l.amount_usd as lamt,
                  l.expires_at as lexp, l.expiry_of as lexpof, l.created_at as lat
             from public.wallet_ledger l where l.customer_id = p_customer
            order by l.created_at, l.id loop
    if r.lamt > 0 then
      if r.lexp is not null then
        b_id := b_id || r.lid; b_kind := b_kind || r.lkind; b_ord := b_ord || r.lord; b_amt := b_amt || r.lamt;
        b_rem := b_rem || r.lamt; b_at := b_at || r.lat; b_exp := b_exp || r.lexp;
      end if;
      continue;
    end if;
    v_need := -r.lamt;
    if r.lkind = 'expiry' then
      i := array_position(b_id, r.lexpof);
      if i is not null and b_rem[i] > 0 then
        v_take := least(v_need, b_rem[i]); b_rem[i] := b_rem[i] - v_take;
        row_type := 'use'; bucket_id := b_id[i]; bucket_kind := b_kind[i]; bucket_order := b_ord[i];
        bucket_amount := b_amt[i]; bucket_remaining := null; bucket_created_at := b_at[i]; bucket_expires_at := b_exp[i];
        use_ledger_id := r.lid; use_kind := r.lkind; use_amount := v_take; use_at := r.lat; return next;
      end if;
      continue;
    end if;
    if r.lkind = 'cashback' and r.lord is not null then
      for i in 1 .. coalesce(array_length(b_id, 1), 0) loop
        exit when v_need <= 0;
        if b_kind[i] = 'cashback' and b_ord[i] = r.lord and b_rem[i] > 0 then
          v_take := least(v_need, b_rem[i]); b_rem[i] := b_rem[i] - v_take; v_need := v_need - v_take;
          row_type := 'use'; bucket_id := b_id[i]; bucket_kind := b_kind[i]; bucket_order := b_ord[i];
          bucket_amount := b_amt[i]; bucket_remaining := null; bucket_created_at := b_at[i]; bucket_expires_at := b_exp[i];
          use_ledger_id := r.lid; use_kind := r.lkind; use_amount := v_take; use_at := r.lat; return next;
        end if;
      end loop;
    end if;
    for i in select u.o from unnest(b_exp) with ordinality as u(e, o) order by u.e, u.o loop
      exit when v_need <= 0;
      if b_rem[i] > 0 then
        v_take := least(v_need, b_rem[i]); b_rem[i] := b_rem[i] - v_take; v_need := v_need - v_take;
        row_type := 'use'; bucket_id := b_id[i]; bucket_kind := b_kind[i]; bucket_order := b_ord[i];
        bucket_amount := b_amt[i]; bucket_remaining := null; bucket_created_at := b_at[i]; bucket_expires_at := b_exp[i];
        use_ledger_id := r.lid; use_kind := r.lkind; use_amount := v_take; use_at := r.lat; return next;
      end if;
    end loop;
  end loop;
  for i in 1 .. coalesce(array_length(b_id, 1), 0) loop
    row_type := 'bucket'; bucket_id := b_id[i]; bucket_kind := b_kind[i]; bucket_order := b_ord[i];
    bucket_amount := b_amt[i]; bucket_remaining := b_rem[i]; bucket_created_at := b_at[i]; bucket_expires_at := b_exp[i];
    use_ledger_id := null; use_kind := null; use_amount := null; use_at := null; return next;
  end loop;
end $$;

-- Upcoming expiries grouped by day: [{amount_usd, expires_at}]
create or replace function private.w2_expiring(p_customer uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('amount_usd', amt, 'expires_at', d) order by d), '[]'::jsonb)
    from (select (f.bucket_expires_at at time zone 'UTC')::date as d, round(sum(f.bucket_remaining), 2) as amt
            from private.w2_wallet_fifo(p_customer) f
           where f.row_type = 'bucket' and f.bucket_remaining > 0 and f.bucket_expires_at > now()
           group by 1) s
$$;

-- Daily job (pg_cron): negative 'expiry' entries for the unused remainder of expired buckets.
create or replace function private.expire_cashback(p_now timestamptz default now())
returns integer language plpgsql security definer set search_path = '' as $$
declare c uuid; b record; v_amt numeric; n int := 0;
begin
  if not pg_try_advisory_xact_lock(hashtext('private.expire_cashback')) then return 0; end if;
  for c in select distinct bl.customer_id from public.wallet_ledger bl
            where bl.amount_usd > 0 and bl.expires_at <= p_now
              and not exists (select 1 from public.wallet_ledger e where e.expiry_of = bl.id) loop
    perform pg_advisory_xact_lock(hashtext('wallet:' || c));   -- same lock as wallet_post: no racing spend
    for b in select * from private.w2_wallet_fifo(c) f
              where f.row_type = 'bucket' and f.bucket_remaining > 0 and f.bucket_expires_at <= p_now
              order by f.bucket_expires_at, f.bucket_id loop
      v_amt := least(b.bucket_remaining, private.w2_balance(c));
      if v_amt > 0 then
        perform set_config('wallet.expiry_of', b.bucket_id::text, true);
        perform private.w2_post(c, -v_amt, 'expiry', b.bucket_order,
                                format('Expired %s credit from %s', b.bucket_kind, to_char(b.bucket_created_at, 'YYYY-MM-DD')));
        perform set_config('wallet.expiry_of', '', true);
        n := n + 1;
      end if;
    end loop;
  end loop;
  return n;
end $$;


-- ─────────────────────────────────────────────────────────────────────────────────────
-- 6. TIERS
-- ─────────────────────────────────────────────────────────────────────────────────────
create or replace function private.w2_paid_usd(p_order uuid)
returns numeric language sql stable security definer set search_path = '' as $$
  select coalesce(sum(p.amount_usd), 0) from public.payments p where p.order_id = p_order and p.status = 'succeeded'
$$;

create or replace function private.w2_card_paid(p_order uuid)
returns numeric language sql stable security definer set search_path = '' as $$
  select coalesce(sum(p.amount_usd), 0) from public.payments p
   where p.order_id = p_order and p.provider in ('stripe','test') and p.status = 'succeeded'
$$;

create or replace function private.w2_refunded_usd(p_order uuid)
returns numeric language sql stable security definer set search_path = '' as $$
  select coalesce((select sum(l.amount_usd) from public.wallet_ledger l
                    where l.kind = 'refund' and l.amount_usd > 0 and l.order_id = p_order), 0)
       + coalesce((select sum(r.amount_usd) from public.refunds r
                    where r.order_id = p_order and r.method = 'card' and r.status <> 'failed'), 0)
$$;

-- Tier reached BEFORE p_exclude_order (an order is rewarded at the tier reached before it).
-- Spend = what was paid (gross - discount) minus refunds, paid orders, rolling window.
create or replace function private.w2_tier(p_customer uuid, p_exclude_order uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_months int := private.w2_setting('tier_window_months', 12)::int;
  v_gold numeric := private.w2_setting('tier_gold_min_spend_usd', 100);
  v_plat numeric := private.w2_setting('tier_platinum_min_spend_usd', 300);
  r_silver numeric := private.w2_setting('cashback_pct', 5);
  r_gold numeric := private.w2_setting('cashback_gold_pct', 7);
  r_plat numeric := private.w2_setting('cashback_platinum_pct', 10);
  v_spend numeric;
begin
  select coalesce(sum(greatest(o.gross_usd - o.discount_usd - private.w2_refunded_usd(o.id), 0)), 0) into v_spend
    from public.orders o
   where o.customer_id = p_customer and private.w2_is_paid_order(o.status::text)
     and coalesce(o.paid_at, o.created_at) >= now() - make_interval(months => v_months)
     and o.id is distinct from p_exclude_order;
  v_spend := round(v_spend, 2);
  return jsonb_build_object(
    'tier',              case when v_spend >= v_plat then 'platinum' when v_spend >= v_gold then 'gold' else 'silver' end,
    'cashback_pct',      case when v_spend >= v_plat then r_plat when v_spend >= v_gold then r_gold else r_silver end,
    'spend_12m_usd',     v_spend,
    'tier_window_months', v_months,
    'next_tier',         case when v_spend >= v_plat then null when v_spend >= v_gold then 'platinum' else 'gold' end,
    'next_tier_pct',     case when v_spend >= v_plat then null when v_spend >= v_gold then r_plat else r_gold end,
    'next_tier_min_usd', case when v_spend >= v_plat then null when v_spend >= v_gold then v_plat else v_gold end,
    'to_next_tier_usd',  case when v_spend >= v_plat then 0 when v_spend >= v_gold then v_plat - v_spend else v_gold - v_spend end,
    'tiers', jsonb_build_array(
      jsonb_build_object('tier','silver','min_spend_usd',0,'cashback_pct',r_silver),
      jsonb_build_object('tier','gold','min_spend_usd',v_gold,'cashback_pct',r_gold),
      jsonb_build_object('tier','platinum','min_spend_usd',v_plat,'cashback_pct',r_plat)));
end $$;


-- ─────────────────────────────────────────────────────────────────────────────────────
-- 7. PROMO QUOTE (shared by validate_promo and checkout)
-- ─────────────────────────────────────────────────────────────────────────────────────
-- {ok:true, promo_id, code, type, value, discount_usd, bonus_cashback_pct, price_usd, total_usd, tenant_id}
-- or {ok:false, error:<code>, message}. p_lock = row lock on the promo (serialises max_uses).
-- Error codes: promo_invalid, promo_inactive, promo_not_started, promo_expired, promo_min_order,
--              promo_exhausted, promo_already_used.
create or replace function private.w2_promo_quote(p_code text, p_customer uuid, p_price numeric, p_lock boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  p public.promo_codes; v_used int; v_mine int; v_disc numeric := 0; v_bonus numeric := 0;
  v_res int := private.w2_setting('promo_reservation_minutes', 30)::int;
  v_code text := upper(trim(coalesce(p_code, '')));
begin
  if v_code = '' then return jsonb_build_object('ok', false, 'error', 'promo_invalid', 'message', 'Enter a promo code.'); end if;
  if p_lock then select * into p from public.promo_codes where upper(code) = v_code for update;
  else select * into p from public.promo_codes where upper(code) = v_code; end if;
  if not found then return jsonb_build_object('ok', false, 'error', 'promo_invalid', 'message', 'This promo code does not exist.'); end if;
  if not p.active then return jsonb_build_object('ok', false, 'error', 'promo_inactive', 'message', 'This promo code is no longer active.'); end if;
  if p.starts_at is not null and p.starts_at > now() then
    return jsonb_build_object('ok', false, 'error', 'promo_not_started', 'message', 'This promo code is not valid yet.'); end if;
  if p.ends_at is not null and p.ends_at <= now() then
    return jsonb_build_object('ok', false, 'error', 'promo_expired', 'message', 'This promo code has expired.'); end if;
  if p_price < p.min_order_usd then
    return jsonb_build_object('ok', false, 'error', 'promo_min_order', 'message',
      format('This code needs an order of at least $%s.', to_char(p.min_order_usd, 'FM999990.00'))); end if;

  -- a use counts once its order is paid (or later refunded), or while the unpaid order is in its reservation window
  select count(*), count(*) filter (where r.customer_id = p_customer) into v_used, v_mine
    from public.promo_redemptions r join public.orders o on o.id = r.order_id
   where r.promo_id = p.id
     and (o.status::text in ('paid','provisioning','completed','refunded')
          or (o.status::text = 'pending' and r.created_at > now() - make_interval(mins => v_res)));
  if p.max_uses is not null and v_used >= p.max_uses then
    return jsonb_build_object('ok', false, 'error', 'promo_exhausted', 'message', 'This promo code has been fully used.'); end if;
  if p.per_customer_limit is not null and v_mine >= p.per_customer_limit then
    return jsonb_build_object('ok', false, 'error', 'promo_already_used', 'message', 'You have already used this promo code.'); end if;

  if p.type = 'percent_off' then v_disc := least(p_price, round(p_price * p.value / 100, 2));
  elsif p.type = 'fixed_off' then v_disc := least(p_price, p.value);
  else v_bonus := p.value; end if;
  return jsonb_build_object('ok', true, 'promo_id', p.id, 'code', p.code, 'type', p.type, 'value', p.value,
    'discount_usd', v_disc, 'bonus_cashback_pct', v_bonus, 'price_usd', p_price,
    'total_usd', p_price - v_disc, 'tenant_id', p.tenant_id);
end $$;


-- ─────────────────────────────────────────────────────────────────────────────────────
-- 8. REWARDS — private.reward_order(p_order) replaced: tier pct (before this order) + promo bonus
-- ─────────────────────────────────────────────────────────────────────────────────────
do $rw$
declare v_ret text;
begin
  if to_regprocedure('private.reward_order_v1(uuid)') is null then
    alter function private.reward_order(uuid) rename to reward_order_v1;   -- kept for reference / rollback
  end if;
  revoke all on function private.reward_order_v1(uuid) from public, anon, authenticated;
  select format_type(prorettype, null) into v_ret from pg_proc where oid = 'private.reward_order_v1(uuid)'::regprocedure;
  if v_ret <> 'void' then
    raise exception '010: reward_order returned % (expected void) — adapt section 8', v_ret;
  end if;
end $rw$;

create or replace function private.reward_order(p_order uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  o record; v_card numeric; v_pct numeric; v_bonus numeric; v_cb numeric; v_ref uuid; v_ref_bonus numeric;
begin
  select id, customer_id, status::text as status into o from public.orders where id = p_order for update;
  if not found or not private.w2_is_paid_order(o.status) then return; end if;

  -- cashback on the card-paid part (stripe/test), at the tier reached before this order, + promo bonus
  if not exists (select 1 from public.wallet_ledger l where l.order_id = p_order and l.kind = 'cashback' and l.amount_usd > 0) then
    v_card := private.w2_card_paid(p_order);
    v_pct := (private.w2_tier(o.customer_id, p_order) ->> 'cashback_pct')::numeric;
    v_bonus := coalesce((select r.bonus_cashback_pct from public.promo_redemptions r where r.order_id = p_order), 0);
    v_cb := round(v_card * (v_pct + v_bonus) / 100, 2);
    if v_cb > 0 then
      perform private.w2_post(o.customer_id, v_cb, 'cashback', p_order,
        format('%s%% cashback%s', v_pct, case when v_bonus > 0 then format(' + %s%% promo bonus', v_bonus) else '' end));
    end if;
  end if;

  -- referral bonus: referrer, once per referred customer (same dedupe as v1: note 'ref:'||customer)
  select c.referred_by into v_ref from public.customers c where c.id = o.customer_id;
  v_ref_bonus := private.w2_setting('referral_bonus_usd', 3);
  if v_ref is not null and v_ref <> o.customer_id and v_ref_bonus > 0
     and not exists (select 1 from public.wallet_ledger l where l.kind = 'referral' and l.note = 'ref:' || o.customer_id) then
    perform private.w2_post(v_ref, v_ref_bonus, 'referral', p_order, 'ref:' || o.customer_id);
  end if;
end $$;


-- ─────────────────────────────────────────────────────────────────────────────────────
-- 9. CHECKOUT WITH PROMO
-- ─────────────────────────────────────────────────────────────────────────────────────
do $mv$
begin
  if to_regprocedure('private.checkout_v1(uuid,boolean,text)') is null then
    alter function public.checkout(uuid, boolean, text) rename to checkout_v1;
    alter function public.checkout_v1(uuid, boolean, text) set schema private;
  end if;
  revoke all on function private.checkout_v1(uuid, boolean, text) from public, anon, authenticated;
  if to_regprocedure('private.my_account_v1()') is null then
    alter function public.my_account() rename to my_account_v1;
    alter function public.my_account_v1() set schema private;
  end if;
  revoke all on function private.my_account_v1() from public, anon, authenticated;
  if to_regprocedure('private.admin_refund_to_wallet_v1(uuid,text)') is null then
    alter function public.admin_refund_to_wallet(uuid, text) rename to admin_refund_to_wallet_v1;
    alter function public.admin_refund_to_wallet_v1(uuid, text) set schema private;
  end if;
  revoke all on function private.admin_refund_to_wallet_v1(uuid, text) from public, anon, authenticated;
end $mv$;

-- Paid without (remaining) card part: same steps as v1's final branch.
create or replace function private.w2_complete_order(p_order uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.orders set status = 'paid', paid_at = coalesce(paid_at, now()) where id = p_order and status = 'pending';
  perform private.fulfil_order(p_order);
  perform private.reward_order(p_order);
end $$;

create or replace function private.w2_checkout_result(p_order uuid)
returns jsonb language sql security definer set search_path = '' as $$
  select public.order_summary(p_order) || jsonb_build_object(
    'order_id', o.id,
    'discount_usd', o.discount_usd,
    'promo_code', (select pc.code from public.promo_codes pc where pc.id = o.promo_code_id),
    'bonus_cashback_pct', coalesce((select r.bonus_cashback_pct from public.promo_redemptions r where r.order_id = o.id), 0))
  || coalesce((select jsonb_build_object('next', 'card_payment', 'amount_due_usd', p.amount_usd)
                 from public.payments p where p.order_id = o.id and p.provider = 'stripe' and p.status = 'pending'
                 order by p.created_at desc limit 1), '{}'::jsonb)
  from public.orders o where o.id = p_order
$$;

create or replace function public.checkout(p_product uuid, p_use_wallet boolean default true,
                                           p_idempotency_key text default null, p_promo_code text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_customer uuid := private.my_customer();
  v_mode text; v_res jsonb; v_order uuid; v_pay public.payments; v_q jsonb; v_disc numeric; v_net numeric; v_w numeric := 0;
begin
  if v_customer is null then raise exception 'not_signed_in' using errcode = '42501'; end if;

  -- no promo: live v1, unchanged
  if coalesce(trim(p_promo_code), '') = '' then
    return private.checkout_v1(p_product, p_use_wallet, p_idempotency_key);
  end if;

  -- promo: v1 creates (or replays) the order with ONE pending card payment for the list price.
  -- In payment_mode 'test' v1 would settle at once, so it is told 'stripe' for this call only
  -- (transaction-local; the remaining card part is settled as 'test' below).
  v_mode := coalesce(private.setting_text('payment_mode'), 'stripe');
  if v_mode = 'test' then perform private.w2_setting_set('payment_mode', '"stripe"'::jsonb); end if;
  v_res := private.checkout_v1(p_product, false, p_idempotency_key);
  if v_mode = 'test' then perform private.w2_setting_set('payment_mode', '"test"'::jsonb); end if;
  v_order := (v_res ->> 'order_id')::uuid;
  if v_order is null then return v_res; end if;   -- v1 refused (e.g. velocity) without raising

  -- idempotent replay: promo already applied to this order
  if exists (select 1 from public.promo_redemptions r where r.order_id = v_order) then
    return private.w2_checkout_result(v_order);
  end if;

  select p.* into v_pay from public.payments p
   where p.order_id = v_order and p.provider = 'stripe' and p.status = 'pending' for update;
  if not found
     or exists (select 1 from public.payments p where p.order_id = v_order and p.id <> v_pay.id)
     or (select o.status::text from public.orders o where o.id = v_order) <> 'pending'
     or (select o.customer_id from public.orders o where o.id = v_order) <> v_customer then
    -- the key belongs to an order that is already paid / partly paid
    raise exception 'promo_unavailable' using detail = 'A promo code cannot be added to this order.';
  end if;

  v_q := private.w2_promo_quote(p_promo_code, v_customer, v_pay.amount_usd, true);
  if not (v_q ->> 'ok')::boolean then
    raise exception '%', v_q ->> 'error' using detail = v_q ->> 'message';
  end if;
  v_disc := (v_q ->> 'discount_usd')::numeric;

  insert into public.promo_redemptions (promo_id, customer_id, order_id, tenant_id, discount_usd, bonus_cashback_pct)
  values ((v_q ->> 'promo_id')::uuid, v_customer, v_order, nullif(v_q ->> 'tenant_id', '')::uuid, v_disc,
          (v_q ->> 'bonus_cashback_pct')::numeric);
  -- gross_usd stays the list price; the discount is stored next to it
  update public.orders set discount_usd = v_disc, promo_code_id = (v_q ->> 'promo_id')::uuid where id = v_order;
  v_net := v_pay.amount_usd - v_disc;

  -- wallet part, after the discount
  if p_use_wallet and v_net > 0 then
    v_w := least(private.w2_balance(v_customer), v_net);
    if v_w > 0 then
      perform private.w2_post(v_customer, -v_w, 'purchase', v_order);
      insert into public.payments (order_id, customer_id, provider, amount_usd, status)
      values (v_order, v_customer, 'wallet', v_w, 'succeeded');
    end if;
  end if;

  if v_net - v_w > 0 then
    if v_mode = 'test' then
      update public.payments set provider = 'test', status = 'succeeded', amount_usd = v_net - v_w, updated_at = now()
       where id = v_pay.id;
      perform private.w2_complete_order(v_order);
    else
      update public.payments set amount_usd = v_net - v_w, updated_at = now() where id = v_pay.id;
    end if;
  else
    delete from public.payments where id = v_pay.id;
    perform private.w2_complete_order(v_order);
  end if;
  return private.w2_checkout_result(v_order);
end $$;

-- Read-only promo check for the /buy "Apply" button.
create or replace function public.validate_promo(p_code text, p_product uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_customer uuid := private.my_customer(); v_price numeric;
begin
  if v_customer is null then raise exception 'not_signed_in' using errcode = '42501'; end if;
  select pr.retail_price_usd into v_price from public.products pr where pr.id = p_product and pr.is_active;
  if v_price is null then return jsonb_build_object('ok', false, 'error', 'product_not_found', 'message', 'Plan not found.'); end if;
  return private.w2_promo_quote(p_code, v_customer, v_price, false);
end $$;


-- ─────────────────────────────────────────────────────────────────────────────────────
-- 10. my_account — all v1 keys kept; adds tier, progress, expiring credit; cashback_pct = tier rate
-- ─────────────────────────────────────────────────────────────────────────────────────
create or replace function public.my_account()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_customer uuid := private.my_customer(); v jsonb;
begin
  if v_customer is null then raise exception 'not_signed_in' using errcode = '42501'; end if;
  v := coalesce(private.my_account_v1(), '{}'::jsonb);
  return v || private.w2_tier(v_customer) || jsonb_build_object(
    'expiring', private.w2_expiring(v_customer),
    'cashback_expiry_days', private.w2_setting('cashback_expiry_days', 365));
end $$;


-- ─────────────────────────────────────────────────────────────────────────────────────
-- 11. REFUNDS
-- ─────────────────────────────────────────────────────────────────────────────────────
-- Brings the order's cumulative cashback clawback to earned × max(refunded/paid, card refunded/card paid).
-- Never makes the balance negative: what cannot be taken is returned as shortfall_usd.
create or replace function private.w2_clawback(p_order uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_cust uuid; v_paid numeric; v_card numeric; v_ref_all numeric; v_ref_card numeric;
  v_earned numeric; v_clawed numeric; v_frac numeric; v_target numeric; v_now numeric; v_take numeric;
begin
  select customer_id into v_cust from public.orders where id = p_order;
  v_paid := private.w2_paid_usd(p_order);
  v_card := private.w2_card_paid(p_order);
  v_ref_card := coalesce((select sum(amount_usd) from public.refunds where order_id = p_order and method = 'card'
                          and status in ('processing','succeeded')), 0);
  v_ref_all := coalesce((select sum(amount_usd) from public.wallet_ledger where kind = 'refund' and amount_usd > 0
                          and order_id = p_order), 0) + v_ref_card;
  select coalesce(sum(amount_usd) filter (where amount_usd > 0), 0), coalesce(-sum(amount_usd) filter (where amount_usd < 0), 0)
    into v_earned, v_clawed
    from public.wallet_ledger where customer_id = v_cust and kind = 'cashback' and order_id = p_order;
  if v_earned = 0 or v_paid = 0 then return jsonb_build_object('clawback_usd', 0, 'shortfall_usd', 0); end if;
  v_frac := least(1, greatest(v_ref_all / v_paid, case when v_card > 0 then v_ref_card / v_card else 0 end));
  v_target := case when v_frac >= 1 then v_earned else round(v_earned * v_frac, 2) end;
  v_now := greatest(v_target - v_clawed, 0);
  v_take := least(v_now, private.w2_balance(v_cust));
  if v_take > 0 then
    perform private.w2_post(v_cust, -v_take, 'cashback', p_order, 'Cashback reversed (refund)');
  end if;
  return jsonb_build_object('clawback_usd', v_take, 'shortfall_usd', v_now - v_take);
end $$;

-- After a refund: fully refunded → order 'refunded' + eSIMs cancelled (as admin_refund_to_wallet did).
create or replace function private.w2_after_refund(p_order uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if private.w2_refunded_usd(p_order) >= private.w2_paid_usd(p_order)
     and not exists (select 1 from public.refunds where order_id = p_order and status = 'pending') then
    update public.orders set status = 'refunded' where id = p_order and status <> 'refunded';
    perform private.w2_cancel_esims(p_order);
  end if;
end $$;

create or replace function public.admin_refund_order(p_order uuid, p_method text, p_amount numeric default null, p_reason text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  o record; v_paid numeric; v_card numeric; v_card_refunded numeric; v_left numeric; v_amt numeric;
  v_pay uuid; v_ref uuid; v_cb jsonb;
begin
  perform private.require_admin();
  if p_method is null or p_method not in ('wallet','card') then raise exception 'invalid_method'; end if;
  if coalesce(length(trim(p_reason)), 0) < 5 then raise exception 'reason_required' using detail = 'Give a reason (min. 5 characters).'; end if;

  select id, customer_id, status::text as status into o from public.orders where id = p_order for update;
  if not found then raise exception 'order_not_found'; end if;
  if not private.w2_is_paid_order(o.status) then raise exception 'order_not_refundable' using detail = 'Order status: ' || o.status; end if;

  v_paid := private.w2_paid_usd(p_order);
  v_card := private.w2_card_paid(p_order);
  v_card_refunded := coalesce((select sum(amount_usd) from public.refunds where order_id = p_order and method = 'card'
                               and status <> 'failed'), 0);
  v_left := v_paid - private.w2_refunded_usd(p_order);
  if p_method = 'card' then v_left := least(v_left, v_card - v_card_refunded); end if;
  v_amt := round(coalesce(p_amount, v_left), 2);
  if v_left <= 0 or v_amt <= 0 then raise exception 'nothing_to_refund'; end if;
  if v_amt > v_left then raise exception 'amount_exceeds_refundable' using detail = format('Max refundable: %s USD', v_left); end if;

  if p_method = 'wallet' then
    insert into public.refunds (order_id, customer_id, method, amount_usd, status, reason, requested_by, confirmed_at)
    values (p_order, o.customer_id, 'wallet', v_amt, 'succeeded', trim(p_reason), auth.uid(), now()) returning id into v_ref;
    perform private.w2_post(o.customer_id, v_amt, 'refund', p_order, 'Refund: ' || trim(p_reason));
    v_cb := private.w2_clawback(p_order);
    update public.refunds set clawback_usd = (v_cb ->> 'clawback_usd')::numeric,
                              clawback_shortfall_usd = (v_cb ->> 'shortfall_usd')::numeric where id = v_ref;
    perform private.w2_after_refund(p_order);
    perform private.w2_log('refund_to_wallet', jsonb_build_object('refund_id', v_ref, 'order_id', p_order, 'amount_usd', v_amt) || v_cb,
                           trim(p_reason));
    return jsonb_build_object('refund_id', v_ref, 'method', 'wallet', 'status', 'succeeded', 'amount_usd', v_amt) || v_cb;
  end if;

  select id into v_pay from public.payments
   where order_id = p_order and provider = 'stripe' and status = 'succeeded'
   order by amount_usd desc limit 1 for update;
  if v_pay is null then raise exception 'no_card_payment' using detail = 'Only Stripe payments can be refunded to card.'; end if;
  insert into public.refunds (order_id, customer_id, payment_id, method, amount_usd, status, reason, requested_by)
  values (p_order, o.customer_id, v_pay, 'card', v_amt, 'pending', trim(p_reason), auth.uid()) returning id into v_ref;
  update public.payments set refund_status = 'refund_pending', updated_at = now() where id = v_pay;
  perform private.w2_log('refund_to_card_requested', jsonb_build_object('refund_id', v_ref, 'order_id', p_order, 'amount_usd', v_amt),
                         trim(p_reason));
  -- next step: admin page calls the payments edge function {action: 'refund', refund_id}
  return jsonb_build_object('refund_id', v_ref, 'method', 'card', 'status', 'pending', 'amount_usd', v_amt);
end $$;

-- Legacy entry point keeps working with its original return type: legacy body for plain orders,
-- new logic (admin_refund_order, wallet, full amount) for promo or already partly refunded orders.
do $legacy$
declare v_ret text; v_body text;
begin
  select format_type(prorettype, null) into v_ret from pg_proc
   where oid = 'private.admin_refund_to_wallet_v1(uuid,text)'::regprocedure;
  v_body := case
    when v_ret = 'void' then $b$
      begin
        perform private.require_admin();
        if exists (select 1 from public.orders where id = p_order and discount_usd > 0)
           or exists (select 1 from public.refunds where order_id = p_order) then
          perform public.admin_refund_order(p_order, 'wallet', null, coalesce(p_reason, 'refund to wallet'));
        else
          perform private.admin_refund_to_wallet_v1(p_order, p_reason);
        end if;
      end $b$
    when v_ret in ('jsonb','json') then format($b$
      begin
        perform private.require_admin();
        if exists (select 1 from public.orders where id = p_order and discount_usd > 0)
           or exists (select 1 from public.refunds where order_id = p_order) then
          return public.admin_refund_order(p_order, 'wallet', null, coalesce(p_reason, 'refund to wallet'))::%1$s;
        end if;
        return private.admin_refund_to_wallet_v1(p_order, p_reason);
      end $b$, v_ret)
    else null end;
  if v_body is null then raise exception '010: admin_refund_to_wallet returns % — adapt legacy wrapper', v_ret; end if;
  execute format('create or replace function public.admin_refund_to_wallet(p_order uuid, p_reason text) returns %s '
                 'language plpgsql security definer set search_path = '''' as $f$ %s $f$', v_ret, v_body);
end $legacy$;

-- Service role only (payments edge function), after Stripe answered. Same style as svc_confirm_payment.
-- p_status: 'succeeded' | 'pending' (Stripe accepted, settles later) | 'failed'.
create or replace function public.svc_confirm_refund(p_refund uuid, p_stripe_refund text, p_amount_cents integer,
                                                     p_status text, p_error text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare r public.refunds; v_card numeric; v_done numeric; v_cb jsonb := '{}'::jsonb;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_status not in ('succeeded','pending','failed') then raise exception 'invalid_status'; end if;
  select * into r from public.refunds where id = p_refund for update;
  if not found or r.method <> 'card' then raise exception 'refund_not_found'; end if;
  if r.status in ('succeeded','processing') then
    if p_status = 'succeeded' and r.status = 'processing' then
      update public.refunds set status = 'succeeded', confirmed_at = now() where id = r.id;
    end if;
    return jsonb_build_object('refund_id', r.id, 'status', case when p_status = 'succeeded' then 'succeeded' else r.status end,
                              'idempotent', true);
  end if;
  if r.status = 'failed' then raise exception 'refund_already_failed'; end if;

  if p_status = 'failed' then
    update public.refunds set status = 'failed', error = left(p_error, 500), confirmed_at = now() where id = r.id;
  else
    if p_amount_cents is distinct from round(r.amount_usd * 100)::int then raise exception 'amount_mismatch'; end if;
    update public.refunds set status = case when p_status = 'succeeded' then 'succeeded' else 'processing' end,
                              stripe_refund_id = p_stripe_refund, confirmed_at = now() where id = r.id;
    update public.payments set refunded_usd = refunded_usd + r.amount_usd where id = r.payment_id;
    v_cb := private.w2_clawback(r.order_id);
    update public.refunds set clawback_usd = (v_cb ->> 'clawback_usd')::numeric,
                              clawback_shortfall_usd = (v_cb ->> 'shortfall_usd')::numeric where id = r.id;
  end if;

  select amount_usd into v_card from public.payments where id = r.payment_id;
  select coalesce(sum(amount_usd), 0) into v_done from public.refunds
   where payment_id = r.payment_id and status in ('processing','succeeded');
  update public.payments set updated_at = now(), refund_status = case
      when exists (select 1 from public.refunds x where x.payment_id = r.payment_id and x.status = 'pending') then 'refund_pending'
      when v_done >= v_card then 'refunded' when v_done > 0 then 'partially_refunded' else null end
   where id = r.payment_id;
  if p_status <> 'failed' then perform private.w2_after_refund(r.order_id); end if;
  perform private.w2_log('refund_to_card_' || p_status,
                         jsonb_build_object('refund_id', r.id, 'order_id', r.order_id, 'stripe_refund_id', p_stripe_refund,
                                            'error', p_error) || v_cb, r.reason);
  return jsonb_build_object('refund_id', r.id, 'status', (select status from public.refunds where id = r.id)) || v_cb;
end $$;


-- ─────────────────────────────────────────────────────────────────────────────────────
-- 12. ADMIN RPCs (private.require_admin() first)
-- ─────────────────────────────────────────────────────────────────────────────────────
create or replace function public.admin_wallet_lookup(p_email text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare c record;
begin
  perform private.require_admin();
  select id, email, referral_code, created_at into c from public.customers
   where lower(email) = lower(trim(p_email)) order by created_at limit 1;
  if not found then return jsonb_build_object('found', false); end if;
  return jsonb_build_object(
    'found', true,
    'customer', jsonb_build_object('id', c.id, 'email', c.email, 'referral_code', c.referral_code, 'created_at', c.created_at),
    'balance_usd', private.w2_balance(c.id),
    'tier', private.w2_tier(c.id),
    'expiring', private.w2_expiring(c.id),
    'ledger', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'created_at', l.created_at, 'kind', l.kind,
                          'amount_usd', l.amount_usd, 'order_id', l.order_id, 'note', l.note, 'expires_at', l.expires_at)
                          order by l.created_at desc, l.id desc)
                        from (select * from public.wallet_ledger where customer_id = c.id
                              order by created_at desc, id desc limit 200) l), '[]'::jsonb),
    'orders', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'order_no', o.order_no, 'status', o.status,
                          'created_at', o.created_at, 'gross_usd', o.gross_usd, 'discount_usd', o.discount_usd,
                          'paid_usd', private.w2_paid_usd(o.id), 'card_usd', private.w2_card_paid(o.id),
                          'stripe_usd', (select coalesce(sum(p.amount_usd), 0) from public.payments p
                                          where p.order_id = o.id and p.provider = 'stripe' and p.status = 'succeeded'),
                          'refunded_usd', private.w2_refunded_usd(o.id),
                          'refunds', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'method', r.method, 'amount_usd', r.amount_usd,
                                                 'status', r.status, 'reason', r.reason, 'created_at', r.created_at) order by r.created_at)
                                               from public.refunds r where r.order_id = o.id), '[]'::jsonb))
                          order by o.created_at desc)
                        from (select * from public.orders where customer_id = c.id order by created_at desc limit 30) o), '[]'::jsonb));
end $$;

create or replace function public.admin_adjust_wallet(p_customer uuid, p_amount numeric, p_reason text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_amt numeric := round(p_amount, 2); v_max numeric := private.w2_setting('admin_adjust_max_usd', 500); v_bal numeric;
begin
  perform private.require_admin();
  if coalesce(length(trim(p_reason)), 0) < 5 then raise exception 'reason_required' using detail = 'Give a reason (min. 5 characters).'; end if;
  if v_amt is null or v_amt = 0 then raise exception 'invalid_amount'; end if;
  if abs(v_amt) > v_max then raise exception 'amount_over_limit' using detail = format('Max %s USD per adjustment', v_max); end if;
  if not exists (select 1 from public.customers where id = p_customer) then raise exception 'customer_not_found'; end if;
  v_bal := private.w2_post(p_customer, v_amt, 'adjustment', null, 'Admin: ' || trim(p_reason));   -- wallet_post rejects < 0
  perform private.w2_log('wallet_adjustment', jsonb_build_object('customer_id', p_customer, 'amount_usd', v_amt), trim(p_reason));
  return jsonb_build_object('ok', true, 'balance_usd', v_bal);
end $$;

create or replace function public.admin_list_promos()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return coalesce((select jsonb_agg(to_jsonb(p) || jsonb_build_object(
      'tenant_name', (select t.name from public.tenants t where t.id = p.tenant_id),
      'uses', s.uses, 'discount_total_usd', s.disc, 'paid_usd', s.paid)
    order by p.created_at desc)
    from public.promo_codes p
    cross join lateral (
      select count(*) as uses, coalesce(sum(r.discount_usd), 0) as disc,
             coalesce(sum(o.gross_usd - o.discount_usd), 0) as paid
        from public.promo_redemptions r join public.orders o on o.id = r.order_id
       where r.promo_id = p.id and private.w2_is_paid_order(o.status::text)) s), '[]'::jsonb);
end $$;

-- Create (no id) or update (with id). Fields: code,type,value,min_order_usd,max_uses,per_customer_limit,
-- starts_at,ends_at,active,tenant_id,note. Code and type cannot change after the first redemption.
create or replace function public.admin_upsert_promo(p_promo jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_id uuid := nullif(p_promo ->> 'id', '')::uuid; v_old public.promo_codes; v_code text := upper(trim(p_promo ->> 'code'));
begin
  perform private.require_admin();
  if v_id is null then
    insert into public.promo_codes (code, type, value, min_order_usd, max_uses, per_customer_limit, starts_at, ends_at,
                                    active, tenant_id, note, created_by)
    values (v_code, p_promo ->> 'type', (p_promo ->> 'value')::numeric,
            coalesce(nullif(p_promo ->> 'min_order_usd', '')::numeric, 0),
            nullif(p_promo ->> 'max_uses', '')::int,
            case when p_promo ? 'per_customer_limit' then nullif(p_promo ->> 'per_customer_limit', '')::int else 1 end,
            nullif(p_promo ->> 'starts_at', '')::timestamptz, nullif(p_promo ->> 'ends_at', '')::timestamptz,
            coalesce((p_promo ->> 'active')::boolean, true), nullif(p_promo ->> 'tenant_id', '')::uuid,
            nullif(p_promo ->> 'note', ''), auth.uid())
    returning id into v_id;
  else
    select * into v_old from public.promo_codes where id = v_id for update;
    if not found then raise exception 'promo_not_found'; end if;
    if exists (select 1 from public.promo_redemptions where promo_id = v_id)
       and (v_code <> v_old.code or p_promo ->> 'type' <> v_old.type) then
      raise exception 'promo_in_use' using detail = 'Code and type cannot change after the first redemption.';
    end if;
    update public.promo_codes set
      code = v_code, type = p_promo ->> 'type', value = (p_promo ->> 'value')::numeric,
      min_order_usd = coalesce(nullif(p_promo ->> 'min_order_usd', '')::numeric, 0),
      max_uses = nullif(p_promo ->> 'max_uses', '')::int,
      per_customer_limit = nullif(p_promo ->> 'per_customer_limit', '')::int,
      starts_at = nullif(p_promo ->> 'starts_at', '')::timestamptz, ends_at = nullif(p_promo ->> 'ends_at', '')::timestamptz,
      active = coalesce((p_promo ->> 'active')::boolean, active), tenant_id = nullif(p_promo ->> 'tenant_id', '')::uuid,
      note = nullif(p_promo ->> 'note', ''), updated_at = now()
     where id = v_id;
  end if;
  perform private.w2_log('promo_upsert', jsonb_build_object('promo_id', v_id) || (p_promo - 'id'));
  return jsonb_build_object('ok', true, 'id', v_id);
end $$;

-- Deletes an unused promo; a used one is deactivated instead (history kept).
create or replace function public.admin_delete_promo(p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  if exists (select 1 from public.promo_redemptions where promo_id = p_id) then
    update public.promo_codes set active = false, updated_at = now() where id = p_id;
    perform private.w2_log('promo_deactivate', jsonb_build_object('promo_id', p_id));
    return jsonb_build_object('ok', true, 'deleted', false, 'deactivated', true);
  end if;
  delete from public.promo_codes where id = p_id;
  perform private.w2_log('promo_delete', jsonb_build_object('promo_id', p_id));
  return jsonb_build_object('ok', true, 'deleted', true);
end $$;

create or replace function public.admin_wallet_settings()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return jsonb_build_object(
    'cashback_pct', private.w2_setting('cashback_pct', 5),
    'cashback_gold_pct', private.w2_setting('cashback_gold_pct', 7),
    'cashback_platinum_pct', private.w2_setting('cashback_platinum_pct', 10),
    'tier_gold_min_spend_usd', private.w2_setting('tier_gold_min_spend_usd', 100),
    'tier_platinum_min_spend_usd', private.w2_setting('tier_platinum_min_spend_usd', 300),
    'tier_window_months', private.w2_setting('tier_window_months', 12),
    'cashback_expiry_days', private.w2_setting('cashback_expiry_days', 365),
    'referral_bonus_usd', private.w2_setting('referral_bonus_usd', 3),
    'promo_reservation_minutes', private.w2_setting('promo_reservation_minutes', 30),
    'admin_adjust_max_usd', private.w2_setting('admin_adjust_max_usd', 500));
end $$;

create or replace function public.admin_set_wallet_setting(p_key text, p_value numeric)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  if p_key not in ('cashback_pct','cashback_gold_pct','cashback_platinum_pct','tier_gold_min_spend_usd',
                   'tier_platinum_min_spend_usd','tier_window_months','cashback_expiry_days','referral_bonus_usd',
                   'promo_reservation_minutes','admin_adjust_max_usd') then
    raise exception 'setting_not_allowed';
  end if;
  if p_value is null or p_value < 0 or (p_key like '%pct' and p_value > 50) then raise exception 'invalid_value'; end if;
  perform private.w2_setting_set(p_key, to_jsonb(p_value));
  perform private.w2_log('wallet_setting', jsonb_build_object('key', p_key, 'value', p_value));
  return public.admin_wallet_settings();
end $$;

create or replace function public.admin_run_cashback_expiry()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  perform private.require_admin();
  n := private.expire_cashback();
  perform private.w2_log('cashback_expiry_manual', jsonb_build_object('entries', n));
  return jsonb_build_object('entries', n);
end $$;

-- Monthly: cashback issued / clawed back / redeemed (FIFO-attributed to purchases) / expired, referral, promo.
create or replace function public.admin_wallet_report(p_months integer default 12)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_from date := (date_trunc('month', now()) - make_interval(months => greatest(least(p_months, 36), 1) - 1))::date;
begin
  perform private.require_admin();
  return coalesce((
    with months as (select generate_series(v_from, date_trunc('month', now())::date, interval '1 month')::date as m),
    led as (
      select date_trunc('month', l.created_at)::date as m,
             sum(l.amount_usd) filter (where l.kind = 'cashback' and l.amount_usd > 0) as cashback_issued,
             -sum(l.amount_usd) filter (where l.kind = 'cashback' and l.amount_usd < 0) as cashback_clawed,
             sum(l.amount_usd) filter (where l.kind = 'referral' and l.amount_usd > 0) as referral_issued,
             -sum(l.amount_usd) filter (where l.kind = 'expiry') as expired
        from public.wallet_ledger l where l.created_at >= v_from group by 1),
    redeemed as (
      select date_trunc('month', f.use_at)::date as m, sum(f.use_amount) as redeemed
        from (select distinct customer_id from public.wallet_ledger where kind in ('cashback','referral')) c
        cross join lateral private.w2_wallet_fifo(c.customer_id) f
       where f.row_type = 'use' and f.use_kind = 'purchase' and f.use_at >= v_from group by 1),
    promo as (
      select date_trunc('month', o.created_at)::date as m, sum(r.discount_usd) as promo_discounts, count(*) as promo_orders
        from public.promo_redemptions r join public.orders o on o.id = r.order_id
       where private.w2_is_paid_order(o.status::text) and o.created_at >= v_from group by 1)
    select jsonb_agg(jsonb_build_object(
             'month', months.m,
             'cashback_issued_usd', coalesce(led.cashback_issued, 0), 'cashback_clawed_usd', coalesce(led.cashback_clawed, 0),
             'referral_issued_usd', coalesce(led.referral_issued, 0), 'redeemed_usd', coalesce(redeemed.redeemed, 0),
             'expired_usd', coalesce(led.expired, 0), 'promo_discount_usd', coalesce(promo.promo_discounts, 0),
             'promo_orders', coalesce(promo.promo_orders, 0)) order by months.m desc)
      from months left join led using (m) left join redeemed using (m) left join promo using (m)
  ), '[]'::jsonb);
end $$;


-- ─────────────────────────────────────────────────────────────────────────────────────
-- 13. GRANTS
-- ─────────────────────────────────────────────────────────────────────────────────────
do $gr$
declare f text;
begin
  foreach f in array array[
    'private.w2_setting_set(text,jsonb,boolean)','private.w2_log(text,jsonb,text)','private.w2_cancel_esims(uuid)',
    'private.w2_setting(text,numeric)','private.w2_balance(uuid)','private.w2_post(uuid,numeric,text,uuid,text)',
    'private.w2_is_paid_order(text)','private.w2_ledger_before_insert()','private.w2_wallet_fifo(uuid)',
    'private.w2_expiring(uuid)','private.expire_cashback(timestamptz)','private.w2_paid_usd(uuid)','private.w2_card_paid(uuid)',
    'private.w2_refunded_usd(uuid)','private.w2_tier(uuid,uuid)','private.w2_promo_quote(text,uuid,numeric,boolean)',
    'private.reward_order(uuid)','private.w2_complete_order(uuid)','private.w2_checkout_result(uuid)',
    'private.w2_clawback(uuid)','private.w2_after_refund(uuid)'] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
  foreach f in array array[
    'public.checkout(uuid,boolean,text,text)','public.validate_promo(text,uuid)','public.my_account()',
    'public.admin_refund_order(uuid,text,numeric,text)','public.admin_refund_to_wallet(uuid,text)',
    'public.admin_wallet_lookup(text)','public.admin_adjust_wallet(uuid,numeric,text)','public.admin_list_promos()',
    'public.admin_upsert_promo(jsonb)','public.admin_delete_promo(uuid)','public.admin_wallet_settings()',
    'public.admin_set_wallet_setting(text,numeric)','public.admin_run_cashback_expiry()','public.admin_wallet_report(integer)'] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
  revoke all on function public.svc_confirm_refund(uuid,text,integer,text,text) from public, anon, authenticated;
  grant execute on function public.svc_confirm_refund(uuid,text,integer,text,text) to service_role;
end $gr$;


-- ─────────────────────────────────────────────────────────────────────────────────────
-- 14. DAILY EXPIRY JOB — orchestrator enables after verification
-- ─────────────────────────────────────────────────────────────────────────────────────
-- create extension if not exists pg_cron;
-- select cron.schedule('wallet-expire-cashback', '15 3 * * *', $$select private.expire_cashback()$$);
-- check: select * from cron.job_run_details where jobid = (select jobid from cron.job where jobname = 'wallet-expire-cashback')
--        order by start_time desc limit 5;
