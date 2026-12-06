-- 060_email_outbox_test.sql — run with execute_sql AFTER 060 (and 030) are applied.
-- Everything happens inside begin … rollback: no test data and no queued e-mail is left behind.
-- A failed assertion raises "EMAIL TEST FAILED: …"; a clean run ends with the notice
-- "EMAIL TESTS PASSED" (or "… PASSED (part B skipped: …)" when no order could be created).
-- Part A needs only 060 + 030. Part B buys a plan like 010_wallet_v2_test.sql does
-- (checkout → svc_attach_session → svc_confirm_payment) and needs one active product.
begin;

create function pg_temp.ok(c boolean, msg text) returns void language plpgsql as $$
begin if c is not true then raise exception 'EMAIL TEST FAILED: %', msg; end if; end $$;
create function pg_temp.as_user(p_auth uuid, p_aal text default 'aal2') returns void language sql as $$
  select set_config('request.jwt.claims', jsonb_build_object('sub', p_auth, 'role', 'authenticated', 'aal', p_aal)::text, true) $$;
create function pg_temp.as_service() returns void language sql as $$
  select set_config('request.jwt.claims', '{"role":"service_role"}', true) $$;
create function pg_temp.err(p_sql text) returns text language plpgsql as $$
begin execute p_sql; return null; exception when others then return sqlerrm; end $$;
create function pg_temp.mkauth(p_email text) returns uuid language plpgsql as $$
declare a uuid := gen_random_uuid();
begin
  insert into auth.users (id, email, aud, role, created_at, email_confirmed_at) values (a, p_email, 'authenticated', 'authenticated', now(), now());
  return a;
end $$;
create function pg_temp.st(p_id uuid) returns text language sql as $$ select status from public.email_outbox where id = p_id $$;

-- park whatever is really queued so the claims below only see this test's rows (rolled back)
update public.email_outbox set next_attempt_at = now() + interval '1 day' where status = 'queued';

-- ───────── PART A: queue, claim, result, backoff, admin RPCs ─────────
do $$
declare
  a uuid; b uuid; c uuid; j jsonb; e text; n int;
  own uuid := pg_temp.mkauth('email-owner@primesim-test.dev'); cus uuid := pg_temp.mkauth('email-customer@primesim-test.dev');
begin
  -- enqueue + validation + dedupe + locale normalisation
  a := private.enqueue_email('  ayse@primesim-test.dev ', 'generic', 'tr-TR', '{"subject":"Merhaba","body":"Test"}'::jsonb, 'test:a', E'Ayşe\nKaya');
  perform pg_temp.ok(a is not null, 'enqueue returns id');
  perform pg_temp.ok((select to_email = 'ayse@primesim-test.dev' and locale = 'tr' and status = 'queued' and attempts = 0
                        and to_name = 'Ayşe Kaya' from public.email_outbox where id = a), 'row trimmed, locale tr-TR → tr, name cleaned');
  b := private.enqueue_email('ayse@primesim-test.dev', 'generic', 'tr', '{"subject":"x"}'::jsonb, 'test:a');
  perform pg_temp.ok(b = a and (select count(*) from public.email_outbox where dedupe_key = 'test:a') = 1, 'dedupe_key: second enqueue ignored');
  perform pg_temp.ok(private.email_norm_locale('xx') = 'en' and private.email_norm_locale(null) = 'en'
                 and private.email_norm_locale('ZH_cn') = 'zh' and private.email_norm_locale('ar') = 'ar'
                 and private.email_norm_locale('english') = 'en', 'locale fallback en');
  perform pg_temp.ok(pg_temp.err($q$select private.enqueue_email('not-an-email', 'generic', 'en', '{}')$q$) = 'invalid_email', 'bad address rejected');
  perform pg_temp.ok(pg_temp.err($q$select private.enqueue_email('a@b.co, c@d.co', 'generic', 'en', '{}')$q$) = 'invalid_email', 'address list rejected');
  perform pg_temp.ok(pg_temp.err($q$select private.enqueue_email('a@b.co', 'Bad Template', 'en', '{}')$q$) = 'invalid_template', 'bad template rejected');
  perform pg_temp.ok(pg_temp.err($q$select private.enqueue_email('a@b.co', 'generic', 'en', '[1]')$q$) = 'invalid_payload', 'non-object payload rejected');

  -- access: customers and anon cannot touch the queue
  perform pg_temp.as_user(cus, 'aal1');
  perform pg_temp.ok(pg_temp.err('select public.svc_email_claim(1)') = 'forbidden', 'customer cannot claim');
  perform pg_temp.ok(pg_temp.err(format('select public.svc_email_result(%L, true)', a)) = 'forbidden', 'customer cannot report');
  perform pg_temp.ok(pg_temp.err('select public.admin_email_outbox()') = 'forbidden', 'customer cannot list outbox');
  perform pg_temp.ok(not has_table_privilege('authenticated', 'public.email_outbox', 'select')
                 and not has_table_privilege('anon', 'public.email_outbox', 'select'), 'no table access for anon/authenticated');
  perform pg_temp.ok(not has_function_privilege('authenticated', 'public.svc_email_claim(integer)', 'execute')
                 and not has_function_privilege('anon', 'public.admin_email_outbox(text,integer)', 'execute'), 'execute grants');
  perform pg_temp.ok((select relrowsecurity from pg_class where oid = 'public.email_outbox'::regclass), 'RLS enabled');

  -- claim → sent
  perform pg_temp.as_service();
  j := public.svc_email_claim(10);
  perform pg_temp.ok(jsonb_array_length(j) = 1 and (j -> 0 ->> 'id')::uuid = a and (j -> 0 ->> 'attempts')::int = 1
                 and j -> 0 -> 'payload' ->> 'subject' = 'Merhaba', 'claim returns the row with payload');
  perform pg_temp.ok(pg_temp.st(a) = 'sending' and jsonb_array_length(public.svc_email_claim(10)) = 0, 'claimed row is not claimed twice');
  j := public.svc_email_result(a, true, '250 OK id=1abc', null);
  perform pg_temp.ok(pg_temp.st(a) = 'sent' and (select sent_at is not null and provider_message_id = '250 OK id=1abc' from public.email_outbox where id = a), 'sent recorded');
  j := public.svc_email_result(a, false, null, 'late duplicate');
  perform pg_temp.ok((j ->> 'idempotent')::boolean and pg_temp.st(a) = 'sent', 'late report ignored');

  -- temporary failures: backoff, then failed after 5 attempts
  b := private.enqueue_email('retry@primesim-test.dev', 'generic', 'en', '{"subject":"r"}'::jsonb);
  for n in 1 .. 5 loop
    j := public.svc_email_claim(1);
    perform pg_temp.ok(jsonb_array_length(j) = 1 and (j -> 0 ->> 'attempts')::int = n, 'attempt ' || n || ' claimed');
    j := public.svc_email_result(b, false, null, E'451 try\r\nagain later');
    if n < 5 then
      perform pg_temp.ok(pg_temp.st(b) = 'queued' and (select next_attempt_at > now() + interval '1 minute' and last_error = '451 try again later'
                           from public.email_outbox where id = b), 'attempt ' || n || ' → queued with backoff, error cleaned');
      perform pg_temp.ok(jsonb_array_length(public.svc_email_claim(1)) = 0, 'not claimable during backoff');
      update public.email_outbox set next_attempt_at = now() where id = b;
    end if;
  end loop;
  perform pg_temp.ok(pg_temp.st(b) = 'failed' and (select attempts = 5 from public.email_outbox where id = b), '5th failure → failed');

  -- permanent failure
  c := private.enqueue_email('gone@primesim-test.dev', 'generic', 'en', '{"subject":"p"}'::jsonb);
  perform public.svc_email_claim(1);
  perform public.svc_email_result(c, false, null, '550 no such user', true);
  perform pg_temp.ok(pg_temp.st(c) = 'failed' and (select attempts = 1 from public.email_outbox where id = c), 'permanent error → failed at once');

  -- stale 'sending' row is recovered by the next claim
  c := private.enqueue_email('stale@primesim-test.dev', 'generic', 'en', '{"subject":"s"}'::jsonb);
  perform public.svc_email_claim(1);
  update public.email_outbox set claimed_at = now() - interval '11 minutes' where id = c;
  j := public.svc_email_claim(1);
  perform pg_temp.ok(jsonb_array_length(j) = 1 and (j -> 0 ->> 'id')::uuid = c and (j -> 0 ->> 'attempts')::int = 2, 'stale row recovered and re-claimed');
  perform public.svc_email_result(c, true, 'ok');

  -- e-mails that no longer apply are skipped without an attempt
  c := private.enqueue_email('skip@primesim-test.dev', 'esim_ready', 'en', jsonb_build_object('order_id', gen_random_uuid()));
  perform pg_temp.ok(jsonb_array_length(public.svc_email_claim(5)) = 0, 'unknown order not returned');
  perform pg_temp.ok((select status = 'failed' and last_error = 'skipped: order_not_found' and attempts = 0
                        from public.email_outbox where id = c), 'unknown order skipped');

  -- admin RPCs: need settings.edit + aal2
  insert into public.platform_admins (user_id) values (own);
  perform pg_temp.as_user(own, 'aal1');
  perform pg_temp.ok(pg_temp.err('select public.admin_email_outbox()') = 'mfa_required', 'admin RPC needs aal2');
  perform pg_temp.as_user(own, 'aal2');
  j := public.admin_email_outbox('failed', 50);
  perform pg_temp.ok((j -> 'counts' ->> 'failed')::int >= 3 and jsonb_array_length(j -> 'rows') >= 3
                 and not exists (select 1 from jsonb_array_elements(j -> 'rows') x where x ->> 'status' <> 'failed'), 'admin list filtered by status');
  perform pg_temp.ok(pg_temp.err($q$select public.admin_email_outbox('bogus')$q$) = 'invalid_status', 'invalid status rejected');
  perform pg_temp.ok(pg_temp.err(format('select public.admin_email_retry(%L)', a)) = 'not_retryable', 'sent e-mail cannot be retried');
  j := public.admin_email_retry(b);
  perform pg_temp.ok(pg_temp.st(b) = 'queued' and (select attempts = 0 and last_error is null from public.email_outbox where id = b), 'failed e-mail re-queued');
  perform pg_temp.ok(exists (select 1 from public.agent_actions where action = 'email_retry' and approved_by = own), 'retry audited');
  perform pg_temp.as_service();
  perform public.svc_email_claim(1);
  perform public.svc_email_result(b, true, 'ok');
  raise notice 'EMAIL TEST PART A PASSED';
end $$;

-- ───────── PART B: order → completed ⇒ esim_ready; refund succeeded ⇒ refund_processed ─────────
create temp table email_test_b (skipped text) on commit drop;
do $$
declare
  v_auth uuid := pg_temp.mkauth('email-buyer@primesim-test.dev'); v_cust uuid; v_prod uuid; v_order uuid; v_no text;
  p record; j jsonb; es jsonb; v_id uuid; v_ref uuid; v_setup boolean := false;
begin
  begin
    select id into v_cust from public.customers where auth_user_id = v_auth;
    if v_cust is null then
      insert into public.customers (tenant_id, auth_user_id, email)
      values ('00000000-0000-0000-0000-00000000b001', v_auth, 'email-buyer@primesim-test.dev') returning id into v_cust;
    end if;
    update public.customers set full_name = 'Deniz Yılmaz' where id = v_cust;
    select id into v_prod from public.products where is_active order by retail_price_usd limit 1;
    if v_prod is null then raise exception 'no active product'; end if;
    perform pg_temp.as_user(v_auth);
    v_order := (public.checkout(v_prod, false, 'email-test-' || v_auth) ->> 'order_id')::uuid;
    select * into p from public.payments where order_id = v_order and provider = 'stripe' and status = 'pending';
    if p.id is null then raise exception 'no pending stripe payment (payment_mode?)'; end if;
    perform pg_temp.ok(not exists (select 1 from public.email_outbox where dedupe_key = 'esim_ready:' || v_order), 'nothing queued before payment');
    perform pg_temp.as_service();
    perform public.svc_attach_session(p.id, 'cs_test_' || replace(p.id::text, '-', ''));
    perform public.svc_confirm_payment(p.id, 'cs_test_' || replace(p.id::text, '-', ''), round(p.amount_usd * 100)::int,
                                       jsonb_build_object('payment_intent', 'pi_test_' || p.id));
    if (select status::text from public.orders where id = v_order) <> 'completed' then raise exception 'order not completed after payment'; end if;
    v_setup := true;
  exception when others then
    if sqlerrm like 'EMAIL TEST FAILED%' then raise; end if;
    insert into email_test_b values (sqlerrm);
    raise notice 'EMAIL TEST PART B SKIPPED: %', sqlerrm;
  end;
  if not v_setup then return; end if;

  select order_no into v_no from public.orders where id = v_order;
  select id into v_id from public.email_outbox where dedupe_key = 'esim_ready:' || v_order;
  perform pg_temp.ok(v_id is not null, 'order completed → esim_ready queued');
  perform pg_temp.ok((select to_email = 'email-buyer@primesim-test.dev' and to_name = 'Deniz Yılmaz' and template = 'esim_ready' and locale = 'en'
                        and payload ->> 'order_id' = v_order::text and status = 'queued' from public.email_outbox where id = v_id), 'esim_ready row content');
  perform pg_temp.ok((select payload::text !~* 'LPA:' from public.email_outbox where id = v_id), 'no activation data stored in the outbox');

  -- completed again (provisioning → completed) does not queue a second e-mail
  update public.orders set status = 'provisioning' where id = v_order;
  update public.orders set status = 'completed' where id = v_order;
  perform pg_temp.ok((select count(*) from public.email_outbox where payload ->> 'order_id' = v_order::text and template = 'esim_ready') = 1, 'one esim_ready per order');

  perform pg_temp.as_service();
  j := public.svc_email_claim(5);
  perform pg_temp.ok(jsonb_array_length(j) = 1 and (j -> 0 ->> 'id')::uuid = v_id, 'esim_ready claimed');
  es := j -> 0 -> 'payload' -> 'esims' -> 0;
  perform pg_temp.ok(j -> 0 -> 'payload' ->> 'order_no' = v_no and j -> 0 -> 'payload' ->> 'plan' is not null, 'payload: order_no + plan');
  perform pg_temp.ok(es ->> 'lpa' like 'LPA:1$%$%', 'payload: LPA string for the QR code (' || coalesce(es ->> 'lpa', 'null') || ')');
  perform pg_temp.ok(es ->> 'smdp_address' is not null and es ->> 'matching_id' is not null, 'payload: manual SM-DP+ address + activation code');
  perform pg_temp.ok(es ->> 'ios_install_url' like 'https://%', 'payload: iOS install link');
  perform public.svc_email_result(v_id, true, '250 OK test');

  -- old / imported orders are never e-mailed
  update public.orders set status = 'provisioning', created_at = now() - interval '40 days' where id = v_order;
  update public.email_outbox set dedupe_key = 'moved:' || id where id = v_id;
  update public.orders set status = 'completed' where id = v_order;
  perform pg_temp.ok(not exists (select 1 from public.email_outbox where dedupe_key = 'esim_ready:' || v_order), 'order older than 30 days not queued');
  update public.orders set created_at = now() where id = v_order;

  if to_regclass('public.refunds') is null then
    insert into email_test_b values ('refunds table missing');
    raise notice 'EMAIL TEST PART B: public.refunds missing, refund checks skipped';
    return;
  end if;

  -- card refund: pending → succeeded
  insert into public.refunds (order_id, customer_id, method, amount_usd, status, reason)
  values (v_order, v_cust, 'card', 1.50, 'pending', 'email test') returning id into v_ref;
  perform pg_temp.ok(not exists (select 1 from public.email_outbox where dedupe_key = 'refund_processed:' || v_ref), 'pending refund: nothing queued');
  update public.refunds set status = 'processing' where id = v_ref;
  perform pg_temp.ok(not exists (select 1 from public.email_outbox where dedupe_key = 'refund_processed:' || v_ref), 'processing refund: nothing queued');
  update public.refunds set status = 'succeeded' where id = v_ref;
  update public.refunds set error = null where id = v_ref;
  perform pg_temp.ok((select count(*) from public.email_outbox where dedupe_key = 'refund_processed:' || v_ref) = 1, 'succeeded refund queued once');
  j := public.svc_email_claim(5);
  perform pg_temp.ok(jsonb_array_length(j) = 1 and j -> 0 ->> 'template' = 'refund_processed'
                 and j -> 0 -> 'payload' ->> 'amount_usd' = '1.50' and j -> 0 -> 'payload' ->> 'method' = 'card'
                 and j -> 0 -> 'payload' ->> 'order_no' = v_no and (j -> 0 -> 'payload' ->> 'full_refund')::boolean = false, 'refund payload (card, partial)');
  perform public.svc_email_result((j -> 0 ->> 'id')::uuid, true, '250 OK test');

  -- wallet refund: inserted as succeeded; order fully refunded
  update public.orders set status = 'refunded' where id = v_order;
  insert into public.refunds (order_id, customer_id, method, amount_usd, status, reason)
  values (v_order, v_cust, 'wallet', 2, 'succeeded', 'email test') returning id into v_ref;
  j := public.svc_email_claim(5);
  perform pg_temp.ok(jsonb_array_length(j) = 1 and j -> 0 -> 'payload' ->> 'method' = 'wallet' and j -> 0 -> 'payload' ->> 'amount_usd' = '2.00'
                 and (j -> 0 -> 'payload' ->> 'full_refund')::boolean, 'refund payload (wallet, full)');
  perform public.svc_email_result((j -> 0 ->> 'id')::uuid, true, '250 OK test');

  -- an esim_ready still queued when its order was refunded is skipped at send time
  v_id := private.enqueue_email('email-buyer@primesim-test.dev', 'esim_ready', 'en', jsonb_build_object('order_id', v_order));
  perform pg_temp.ok(jsonb_array_length(public.svc_email_claim(5)) = 0, 'refunded order: install e-mail not returned');
  perform pg_temp.ok((select status = 'failed' and last_error = 'skipped: order_refunded' from public.email_outbox where id = v_id),
                     'refunded order: install e-mail skipped');

  -- a failing trigger never blocks the business transaction
  update public.customers set email = 'broken address' where id = v_cust;
  insert into public.refunds (order_id, customer_id, method, amount_usd, status, reason) values (v_order, v_cust, 'wallet', 1, 'succeeded', 'email test 2');
  perform pg_temp.ok(true, 'refund insert survives an unqueueable e-mail');
  raise notice 'EMAIL TEST PART B PASSED';
end $$;

do $$
declare s text := (select string_agg(skipped, '; ') from email_test_b);
begin
  if s is null then raise notice 'EMAIL TESTS PASSED';
  else raise notice 'EMAIL TESTS PASSED (part B skipped: %)', s; end if;
end $$;

rollback;
