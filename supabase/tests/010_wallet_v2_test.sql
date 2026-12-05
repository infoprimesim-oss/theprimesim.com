-- 010_wallet_v2_test.sql — run with execute_sql AFTER 009 + 010 are applied.
-- Everything happens inside begin … rollback: no test data is left behind.
-- Identity is faked through request.jwt.claims. Any failed assertion raises an exception
-- ("W2 TEST FAILED: …"); a clean run ends with the notice "W2 TESTS PASSED".
-- Uses one existing active product (price P) and sets the tier thresholds relative to P.
begin;

create temp table w2t (k text primary key, v text) on commit drop;

create function pg_temp.ok(c boolean, msg text) returns void language plpgsql as $$
begin if c is not true then raise exception 'W2 TEST FAILED: %', msg; end if; end $$;
create function pg_temp.put(k text, v anyelement) returns void language sql as $$
  insert into w2t values (k, v::text) on conflict (k) do update set v = excluded.v $$;
create function pg_temp.get(k text) returns text language sql as $$ select v from w2t where k = $1 $$;
create function pg_temp.as_user(p_auth uuid) returns void language sql as $$
  -- aal2: since 030 admin RPCs require an MFA-verified session (harmless for customers)
  select set_config('request.jwt.claims', jsonb_build_object('sub', p_auth, 'role', 'authenticated', 'aal', 'aal2')::text, true) $$;
create function pg_temp.as_service() returns void language sql as $$
  select set_config('request.jwt.claims', '{"role":"service_role"}', true) $$;
create function pg_temp.bal(c uuid) returns numeric language sql as $$
  select coalesce(sum(amount_usd), 0) from public.wallet_ledger where customer_id = c $$;
-- new auth user + customer (if no trigger created one)
create function pg_temp.mkuser(p_email text) returns uuid language plpgsql as $$
declare a uuid := gen_random_uuid(); c uuid;
begin
  insert into auth.users (id, email, aud, role, created_at) values (a, p_email, 'authenticated', 'authenticated', now());
  select id into c from public.customers where auth_user_id = a;
  if c is null then
    insert into public.customers (tenant_id, auth_user_id, email)
    values ('00000000-0000-0000-0000-00000000b001', a, p_email) returning id into c;
  end if;
  perform pg_temp.put(p_email, a);
  return c;
end $$;
-- simulate the Stripe redirect: attach a session and confirm the pending card payment
create function pg_temp.pay_card(p_order uuid) returns void language plpgsql as $$
declare p record; v_claims text := current_setting('request.jwt.claims', true); r jsonb;
begin
  select * into p from public.payments where order_id = p_order and provider = 'stripe' and status = 'pending';
  perform pg_temp.ok(p.id is not null, 'pending stripe payment exists for ' || p_order);
  perform pg_temp.as_service();
  perform public.svc_attach_session(p.id, 'cs_test_' || replace(p.id::text, '-', ''));
  r := public.svc_confirm_payment(p.id, 'cs_test_' || replace(p.id::text, '-', ''), round(p.amount_usd * 100)::int,
                                  jsonb_build_object('payment_intent', 'pi_test_' || p.id));
  perform set_config('request.jwt.claims', v_claims, true);
end $$;
create function pg_temp.cashback(p_order uuid) returns numeric language sql as $$
  select coalesce(sum(amount_usd), 0) from public.wallet_ledger where order_id = p_order and kind = 'cashback' $$;
create function pg_temp.expect_error(p_sql text, p_code text) returns void language plpgsql as $$
begin
  execute p_sql;
  raise exception 'W2 TEST FAILED: expected error % from: %', p_code, p_sql;
exception when others then
  if sqlerrm like 'W2 TEST FAILED%' or sqlerrm not like '%' || p_code || '%' then
    raise exception 'W2 TEST FAILED: expected % got "%" from: %', p_code, sqlerrm, p_sql;
  end if;
end $$;

-- ───────── setup ─────────
do $$
declare v_prod uuid; v_price numeric; a uuid; r uuid; adm uuid;
begin
  select id, retail_price_usd into v_prod, v_price from public.products
   where is_active and retail_price_usd between 10 and 100 order by retail_price_usd, id limit 1;
  perform pg_temp.ok(v_prod is not null, 'an active product priced 10..100 exists');
  perform pg_temp.put('prod', v_prod); perform pg_temp.put('price', v_price);

  perform private.w2_setting_set('payment_mode', '"stripe"'::jsonb);
  perform private.w2_setting_set('max_orders_per_hour', '1000'::jsonb);
  perform private.w2_setting_set('cashback_pct', '5'::jsonb);
  perform private.w2_setting_set('cashback_gold_pct', '7'::jsonb);
  perform private.w2_setting_set('cashback_platinum_pct', '10'::jsonb);
  perform private.w2_setting_set('tier_gold_min_spend_usd', to_jsonb(v_price));        -- one paid order → Gold
  perform private.w2_setting_set('tier_platinum_min_spend_usd', to_jsonb(v_price * 100));
  perform private.w2_setting_set('tier_window_months', '12'::jsonb);
  perform private.w2_setting_set('cashback_expiry_days', '365'::jsonb);
  perform private.w2_setting_set('referral_bonus_usd', '3'::jsonb);

  r := pg_temp.mkuser('w2-referrer@test.invalid');
  a := pg_temp.mkuser('w2-alice@test.invalid');
  update public.customers set referred_by = r where id = a;
  perform pg_temp.mkuser('w2-bob@test.invalid');
  perform pg_temp.mkuser('w2-carol@test.invalid');
  perform pg_temp.mkuser('w2-dave@test.invalid');
  adm := gen_random_uuid();
  insert into auth.users (id, email, aud, role, created_at) values (adm, 'w2-admin@test.invalid', 'authenticated', 'authenticated', now());
  insert into public.platform_admins (user_id) values (adm);
  perform pg_temp.put('admin', adm);

  insert into public.promo_codes (code, type, value, per_customer_limit) values
    ('W2PCT10', 'percent_off', 10, 1), ('W2FIX5', 'fixed_off', 5, 1), ('W2BONUS3', 'bonus_cashback', 3, 1),
    ('W2IDEM', 'percent_off', 20, 1), ('W2PER1', 'fixed_off', 1, 1);
  insert into public.promo_codes (code, type, value, max_uses, per_customer_limit) values ('W2MAX1', 'fixed_off', 1, 1, null);
  insert into public.promo_codes (code, type, value, ends_at) values ('W2OLD', 'fixed_off', 1, now() - interval '1 day');
  insert into public.promo_codes (code, type, value, starts_at) values ('W2SOON', 'fixed_off', 1, now() + interval '1 day');
  insert into public.promo_codes (code, type, value, min_order_usd) values ('W2MIN', 'fixed_off', 1, v_price + 1);
  insert into public.promo_codes (code, type, value, active) values ('W2OFF', 'fixed_off', 1, false);
end $$;

-- ───────── 1. tier upgrade (+ referral bonus) ─────────
do $$
declare a uuid := (select id from public.customers where email = 'w2-alice@test.invalid');
        r uuid := (select id from public.customers where email = 'w2-referrer@test.invalid');
        P numeric := pg_temp.get('price')::numeric; res jsonb; o1 uuid; o2 uuid; acct jsonb;
begin
  perform pg_temp.as_user(pg_temp.get('w2-alice@test.invalid')::uuid);
  acct := public.my_account();
  perform pg_temp.ok(acct ->> 'tier' = 'silver' and (acct ->> 'cashback_pct')::numeric = 5, 'new customer is Silver 5%');
  perform pg_temp.ok(acct ? 'wallet_balance_usd' and acct ? 'referral_code', 'my_account keeps v1 keys');

  res := public.checkout(pg_temp.get('prod')::uuid, false, 'w2-k1');
  perform pg_temp.ok(res ->> 'next' = 'card_payment', 'no-promo checkout still goes to card (v1 path)');
  o1 := (res ->> 'order_id')::uuid;
  perform pg_temp.pay_card(o1);
  perform pg_temp.ok(pg_temp.cashback(o1) = round(P * 0.05, 2), 'first order: Silver 5% cashback');
  perform pg_temp.ok(pg_temp.bal(r) = 3, 'referrer got 3 USD on first paid order');
  perform pg_temp.ok((select expires_at from public.wallet_ledger where order_id = o1 and kind = 'cashback')
                     between now() + interval '364 days' and now() + interval '366 days', 'cashback expires in 365 days');

  acct := public.my_account();
  perform pg_temp.ok(acct ->> 'tier' = 'gold' and (acct ->> 'cashback_pct')::numeric = 7, 'after spend >= threshold: Gold 7%');
  perform pg_temp.ok(acct ->> 'next_tier' = 'platinum', 'next tier shown');

  o2 := (public.checkout(pg_temp.get('prod')::uuid, false, 'w2-k2') ->> 'order_id')::uuid;
  perform pg_temp.pay_card(o2);
  perform pg_temp.ok(pg_temp.cashback(o2) = round(P * 0.07, 2), 'second order: Gold 7% cashback');
  perform pg_temp.ok(pg_temp.bal(r) = 3, 'referral bonus paid only once');
  perform pg_temp.put('alice_o2', o2);
end $$;

-- ───────── 2. promo percent / fixed / bonus ─────────
do $$
declare a uuid := (select id from public.customers where email = 'w2-alice@test.invalid');
        P numeric := pg_temp.get('price')::numeric; res jsonb; o uuid; v jsonb; b0 numeric; pct numeric;
begin
  perform pg_temp.as_user(pg_temp.get('w2-alice@test.invalid')::uuid);

  v := public.validate_promo('w2pct10', pg_temp.get('prod')::uuid);       -- case-insensitive
  perform pg_temp.ok((v ->> 'ok')::boolean and (v ->> 'discount_usd')::numeric = round(P * 0.10, 2), 'validate_promo percent');
  perform pg_temp.ok(not exists (select 1 from public.promo_redemptions r join public.promo_codes c on c.id = r.promo_id
                                  where c.code = 'W2PCT10'), 'validate_promo writes nothing');

  -- percent, card only
  res := public.checkout(pg_temp.get('prod')::uuid, false, 'w2-k3', 'W2PCT10');
  o := (res ->> 'order_id')::uuid;
  perform pg_temp.ok(res ->> 'next' = 'card_payment', 'percent promo → card payment');
  perform pg_temp.ok((res ->> 'amount_due_usd')::numeric = P - round(P * 0.10, 2), 'card amount is price - 10%');
  perform pg_temp.ok((select gross_usd from public.orders where id = o) = P
                     and (select discount_usd from public.orders where id = o) = round(P * 0.10, 2), 'gross = list price, discount stored');
  pct := (public.my_account() ->> 'cashback_pct')::numeric;
  perform pg_temp.pay_card(o);
  perform pg_temp.ok(pg_temp.cashback(o) = round((P - round(P * 0.10, 2)) * pct / 100, 2), 'cashback on discounted card amount');

  -- fixed, fully covered by wallet → completed at once, no cashback
  perform private.wallet_post(a, 500, 'topup', null, 'w2 test topup');
  b0 := pg_temp.bal(a);
  res := public.checkout(pg_temp.get('prod')::uuid, true, 'w2-k4', 'W2FIX5');
  o := (res ->> 'order_id')::uuid;
  perform pg_temp.ok(coalesce(res ->> 'next', 'done') <> 'card_payment', 'fixed promo + wallet: no card step');
  perform pg_temp.ok(pg_temp.bal(a) = b0 - (P - 5), 'wallet debited price - 5');
  perform pg_temp.ok((select status::text from public.orders where id = o) in ('paid','provisioning','completed'), 'order paid/fulfilled');
  perform pg_temp.ok(not exists (select 1 from public.payments where order_id = o and provider = 'stripe'), 'no stripe row left');
  perform pg_temp.ok(pg_temp.cashback(o) = 0, 'no cashback on wallet-paid order');

  -- bonus cashback, card
  res := public.checkout(pg_temp.get('prod')::uuid, false, 'w2-k5', 'W2BONUS3');
  o := (res ->> 'order_id')::uuid;
  perform pg_temp.ok((res ->> 'amount_due_usd')::numeric = P, 'bonus promo: no discount');
  pct := (public.my_account() ->> 'cashback_pct')::numeric;
  perform pg_temp.pay_card(o);
  perform pg_temp.ok(pg_temp.cashback(o) = round(P * (pct + 3) / 100, 2), 'bonus promo: tier + 3% cashback');
  perform pg_temp.put('alice_bonus_order', o);
end $$;

-- ───────── 3. max_uses, per-customer limit, expiry/start/min/inactive/invalid ─────────
do $$
declare prod text := pg_temp.get('prod');
begin
  perform pg_temp.as_user(pg_temp.get('w2-alice@test.invalid')::uuid);
  perform public.checkout(prod::uuid, false, 'w2-k6', 'W2MAX1');                    -- pending order holds the only use
  perform pg_temp.expect_error(format('select public.checkout(%L, false, %L, %L)', prod, 'w2-k7', 'W2PCT10'), 'promo_already_used');
  perform pg_temp.ok(public.validate_promo('W2PCT10', prod::uuid) ->> 'error' = 'promo_already_used', 'validate: already used');

  perform pg_temp.as_user(pg_temp.get('w2-bob@test.invalid')::uuid);
  perform pg_temp.ok(public.validate_promo('W2MAX1', prod::uuid) ->> 'error' = 'promo_exhausted', 'validate: exhausted');
  perform pg_temp.expect_error(format('select public.checkout(%L, false, %L, %L)', prod, 'w2-b1', 'W2MAX1'), 'promo_exhausted');
  perform pg_temp.expect_error(format('select public.checkout(%L, false, %L, %L)', prod, 'w2-b2', 'W2OLD'), 'promo_expired');
  perform pg_temp.expect_error(format('select public.checkout(%L, false, %L, %L)', prod, 'w2-b3', 'W2SOON'), 'promo_not_started');
  perform pg_temp.expect_error(format('select public.checkout(%L, false, %L, %L)', prod, 'w2-b4', 'W2MIN'), 'promo_min_order');
  perform pg_temp.expect_error(format('select public.checkout(%L, false, %L, %L)', prod, 'w2-b5', 'W2OFF'), 'promo_inactive');
  perform pg_temp.expect_error(format('select public.checkout(%L, false, %L, %L)', prod, 'w2-b6', 'NOPE-NOPE'), 'promo_invalid');
  perform pg_temp.ok(not exists (select 1 from public.orders o join public.customers c on c.id = o.customer_id
                                  where c.email = 'w2-bob@test.invalid'), 'failed promo checkouts leave no order');

  -- per-customer limit 1: second use by the same customer is refused, another customer may use it
  perform public.checkout(prod::uuid, false, 'w2-b7', 'W2PER1');
  perform pg_temp.expect_error(format('select public.checkout(%L, false, %L, %L)', prod, 'w2-b8', 'W2PER1'), 'promo_already_used');
  perform pg_temp.as_user(pg_temp.get('w2-carol@test.invalid')::uuid);
  perform pg_temp.ok((public.validate_promo('W2PER1', prod::uuid) ->> 'ok')::boolean, 'per-customer limit is per customer');
end $$;

-- ───────── 4. idempotent checkout with promo ─────────
do $$
declare c uuid := (select id from public.customers where email = 'w2-carol@test.invalid');
        P numeric := pg_temp.get('price')::numeric; r1 jsonb; r2 jsonb;
begin
  perform pg_temp.as_user(pg_temp.get('w2-carol@test.invalid')::uuid);
  perform private.wallet_post(c, 2, 'topup', null, 'w2 test topup');
  r1 := public.checkout(pg_temp.get('prod')::uuid, true, 'w2-idem', 'W2IDEM');
  r2 := public.checkout(pg_temp.get('prod')::uuid, true, 'w2-idem', 'W2IDEM');
  perform pg_temp.ok(r1 ->> 'order_id' = r2 ->> 'order_id', 'same key → same order');
  perform pg_temp.ok((select count(*) from public.promo_redemptions where order_id = (r1 ->> 'order_id')::uuid) = 1, 'one redemption');
  perform pg_temp.ok((select count(*) from public.wallet_ledger where customer_id = c and kind = 'purchase') = 1, 'wallet debited once');
  perform pg_temp.ok(pg_temp.bal(c) = 0, 'wallet part used (2 USD)');
  perform pg_temp.ok((r2 ->> 'amount_due_usd')::numeric = P - round(P * 0.20, 2) - 2, 'card = price - 20% - wallet');
  perform pg_temp.ok((select count(*) from public.payments where order_id = (r1 ->> 'order_id')::uuid) = 2, 'one wallet + one stripe payment');
end $$;

-- ───────── 5. FIFO spend + expiry posting ─────────
do $$
declare c uuid := (select id from public.customers where email = 'w2-carol@test.invalid');
        b1 bigint; b2 bigint; n int; acct jsonb;
begin
  perform private.wallet_post(c, 10, 'topup', null, 'w2 topup');                  -- never expires
  perform private.wallet_post(c, 5, 'cashback', null, 'w2 cashback');             -- bucket 1
  select max(id) into b1 from public.wallet_ledger where customer_id = c and kind = 'cashback';
  update public.wallet_ledger set expires_at = now() - interval '1 day' where id = b1;   -- already expired
  perform private.wallet_post(c, 3, 'referral', null, 'w2 referral');             -- bucket 2, +365 d
  select max(id) into b2 from public.wallet_ledger where customer_id = c and kind = 'referral';
  perform pg_temp.ok((select expires_at from public.wallet_ledger where id = b2) > now() + interval '364 days', 'referral credit expires');
  perform pg_temp.ok((select expires_at from public.wallet_ledger where customer_id = c and kind = 'topup' order by id desc limit 1) is null,
                     'top-up never expires');
  perform private.wallet_post(c, -4, 'purchase', null, 'w2 spend');               -- consumes bucket 1 first (oldest expiry)
  perform pg_temp.ok((select bucket_remaining from private.w2_wallet_fifo(c) where row_type = 'bucket' and bucket_id = b1) = 1, 'FIFO: b1 left 1');
  perform pg_temp.ok((select bucket_remaining from private.w2_wallet_fifo(c) where row_type = 'bucket' and bucket_id = b2) = 3, 'FIFO: b2 untouched');

  n := private.expire_cashback();
  perform pg_temp.ok(n >= 1, 'expire_cashback posted');
  perform pg_temp.ok((select amount_usd from public.wallet_ledger where expiry_of = b1) = -1, 'expired only the unused 1 USD of b1');
  perform pg_temp.ok(not exists (select 1 from public.wallet_ledger where expiry_of = b2), 'b2 not expired');
  perform pg_temp.ok(pg_temp.bal(c) = 13, 'balance 10+5+3-4-1 = 13');
  perform private.expire_cashback();
  perform pg_temp.ok((select count(*) from public.wallet_ledger where customer_id = c and kind = 'expiry') = 1, 'expiry is idempotent');

  perform pg_temp.as_user(pg_temp.get('w2-carol@test.invalid')::uuid);
  acct := public.my_account();
  perform pg_temp.ok((acct -> 'expiring' -> 0 ->> 'amount_usd')::numeric = 3, 'my_account shows 3 USD expiring');
end $$;

-- ───────── 6. wallet refund with cashback clawback ─────────
do $$
declare a uuid := (select id from public.customers where email = 'w2-alice@test.invalid');
        o uuid := pg_temp.get('alice_o2')::uuid; P numeric := pg_temp.get('price')::numeric;
        cb numeric; b0 numeric; res jsonb;
begin
  cb := pg_temp.cashback(o);
  perform pg_temp.as_user(pg_temp.get('w2-alice@test.invalid')::uuid);
  perform pg_temp.expect_error(format('select public.admin_refund_order(%L, %L, null, %L)', o, 'wallet', 'customer asked'), '');   -- any error: not an admin

  perform pg_temp.as_user(pg_temp.get('admin')::uuid);
  perform pg_temp.expect_error(format('select public.admin_refund_order(%L, %L, null, %L)', o, 'wallet', 'x'), 'reason_required');
  b0 := pg_temp.bal(a);
  res := public.admin_refund_order(o, 'wallet', round(P / 2, 2), 'w2 partial refund');
  perform pg_temp.ok((res ->> 'clawback_usd')::numeric = round(cb * round(P / 2, 2) / P, 2), 'partial refund: proportional clawback');
  res := public.admin_refund_order(o, 'wallet', null, 'w2 rest of refund');
  perform pg_temp.ok(pg_temp.cashback(o) = 0, 'full refund: whole cashback clawed back');
  perform pg_temp.ok(pg_temp.bal(a) = b0 + P - cb, 'net wallet effect = price - cashback');
  perform pg_temp.ok((select status::text from public.orders where id = o) = 'refunded', 'order refunded');
  perform pg_temp.expect_error(format('select public.admin_refund_order(%L, %L, null, %L)', o, 'wallet', 'again please'), 'order_not_refundable');
  perform pg_temp.ok(exists (select 1 from public.agent_actions where action = 'refund_to_wallet' and input ->> 'order_id' = o::text),
                     'refund logged in agent_actions');
end $$;

-- ───────── 7. card refund: pending → confirmed by service role ─────────
do $$
declare o uuid := pg_temp.get('alice_bonus_order')::uuid; P numeric := pg_temp.get('price')::numeric;
        res jsonb; rid uuid; cb numeric;
begin
  cb := pg_temp.cashback(o);
  perform pg_temp.as_user(pg_temp.get('admin')::uuid);
  res := public.admin_refund_order(o, 'card', null, 'w2 card refund');
  rid := (res ->> 'refund_id')::uuid;
  perform pg_temp.ok(res ->> 'status' = 'pending' and (res ->> 'amount_usd')::numeric = P, 'card refund pending for full card amount');
  perform pg_temp.ok((select refund_status from public.payments where order_id = o and provider = 'stripe') = 'refund_pending',
                     'payment marked refund_pending');
  perform pg_temp.ok(pg_temp.cashback(o) = cb, 'no clawback before Stripe confirms');
  perform pg_temp.expect_error(format('select public.admin_refund_order(%L, %L, 1, %L)', o, 'card', 'double refund'), 'nothing_to_refund');

  perform pg_temp.expect_error(format('select public.svc_confirm_refund(%L, %L, %s, %L)', rid, 're_x', round(P * 100)::int, 'succeeded'), 'forbidden');
  perform pg_temp.as_service();
  perform pg_temp.expect_error(format('select public.svc_confirm_refund(%L, %L, %s, %L)', rid, 're_x', 1, 'succeeded'), 'amount_mismatch');
  res := public.svc_confirm_refund(rid, 're_test_1', round(P * 100)::int, 'succeeded');
  perform pg_temp.ok(res ->> 'status' = 'succeeded', 'refund succeeded');
  perform pg_temp.ok(pg_temp.cashback(o) = 0, 'card refund claws back the cashback');
  perform pg_temp.ok((select refund_status from public.payments where order_id = o and provider = 'stripe') = 'refunded', 'payment refunded');
  perform pg_temp.ok((select status::text from public.orders where id = o) = 'refunded', 'order refunded');
  res := public.svc_confirm_refund(rid, 're_test_1', round(P * 100)::int, 'succeeded');
  perform pg_temp.ok((res ->> 'idempotent')::boolean, 'svc_confirm_refund is idempotent');
end $$;

-- ───────── 8. no negative balance ─────────
do $$
declare d uuid := (select id from public.customers where email = 'w2-dave@test.invalid'); o uuid; rid uuid; cb numeric; res jsonb;
begin
  perform pg_temp.as_user(pg_temp.get('w2-dave@test.invalid')::uuid);
  o := (public.checkout(pg_temp.get('prod')::uuid, false, 'w2-d1') ->> 'order_id')::uuid;
  perform pg_temp.pay_card(o);
  cb := pg_temp.cashback(o);
  perform pg_temp.ok(cb > 0, 'dave earned cashback');
  perform private.wallet_post(d, -pg_temp.bal(d), 'purchase', null, 'w2 spend all');
  perform pg_temp.expect_error(format('select private.wallet_post(%L, -0.01, %L, null, null)', d, 'purchase'), 'insufficient');

  perform pg_temp.as_user(pg_temp.get('admin')::uuid);
  rid := (public.admin_refund_order(o, 'card', null, 'w2 card refund dave') ->> 'refund_id')::uuid;
  perform pg_temp.as_service();
  res := public.svc_confirm_refund(rid, 're_test_2', round((select amount_usd from public.refunds where id = rid) * 100)::int, 'succeeded');
  perform pg_temp.ok((res ->> 'clawback_usd')::numeric = 0 and (res ->> 'shortfall_usd')::numeric = cb, 'clawback capped, shortfall recorded');
  perform pg_temp.ok(pg_temp.bal(d) = 0, 'balance stays 0');

  perform pg_temp.as_user(pg_temp.get('admin')::uuid);
  perform pg_temp.expect_error(format('select public.admin_adjust_wallet(%L, -1, %L)', d, 'w2 negative test'), 'insufficient');
  perform pg_temp.expect_error(format('select public.admin_adjust_wallet(%L, 5, %L)', d, ''), 'reason_required');
  res := public.admin_adjust_wallet(d, 5, 'w2 goodwill credit');
  perform pg_temp.ok((res ->> 'balance_usd')::numeric = 5, 'manual adjustment +5');
  perform pg_temp.ok(exists (select 1 from public.agent_actions where action = 'wallet_adjustment' and rationale = 'w2 goodwill credit'),
                     'adjustment logged to agent_actions');
  perform pg_temp.ok((public.admin_wallet_lookup('W2-DAVE@test.invalid') ->> 'balance_usd')::numeric = 5, 'admin lookup by e-mail');
  perform pg_temp.ok(jsonb_array_length(public.admin_wallet_report(3)) = 3, 'report returns 3 months');
end $$;

-- ───────── 9. privileges ─────────
do $$
begin
  perform pg_temp.ok(not has_function_privilege('anon', 'public.checkout(uuid,boolean,text,text)', 'execute'), 'anon cannot checkout');
  perform pg_temp.ok(not has_function_privilege('anon', 'public.validate_promo(text,uuid)', 'execute'), 'anon cannot validate_promo');
  perform pg_temp.ok(not has_function_privilege('authenticated', 'public.svc_confirm_refund(uuid,text,integer,text,text)', 'execute'),
                     'authenticated cannot svc_confirm_refund');
  perform pg_temp.ok(not has_function_privilege('authenticated', 'private.expire_cashback(timestamptz)', 'execute'),
                     'authenticated cannot run expiry');
  perform pg_temp.ok(not has_table_privilege('authenticated', 'public.promo_codes', 'select'), 'promo_codes not readable directly');
  perform pg_temp.ok(to_regprocedure('public.checkout(uuid,boolean,text)') is null, 'old 3-arg checkout removed from public');
  raise notice 'W2 TESTS PASSED';
end $$;

rollback;
