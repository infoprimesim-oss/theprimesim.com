-- 051_admin_ops_test.sql — run with execute_sql AFTER 051 is applied (needs 010, 020, 030, 040).
-- Everything happens in one transaction that always ends with an exception, so no test data is left:
--   success -> ERROR "ADMIN OPS TESTS PASSED"          failure -> ERROR "ADMIN OPS TEST FAILED: <what>"
-- Identity is faked through request.jwt.claims (aal2 like a real MFA-verified console session).
-- Uses one existing active product priced 10..100 and creates its own users, partners and orders.
begin;

create function pg_temp.ok(c boolean, msg text) returns void language plpgsql as $$
begin if c is not true then raise exception 'ADMIN OPS TEST FAILED: %', msg; end if; end $$;
create function pg_temp.as_user(p_auth uuid, p_aal text default 'aal2') returns void language sql as $$
  select set_config('request.jwt.claims', jsonb_build_object('sub', p_auth, 'role', 'authenticated', 'aal', p_aal)::text, true) $$;
create function pg_temp.as_service() returns void language sql as $$
  select set_config('request.jwt.claims', '{"role":"service_role"}', true) $$;
create function pg_temp.mk(p_email text) returns uuid language plpgsql as $$
declare a uuid := gen_random_uuid();
begin
  insert into auth.users (id, email, aud, role, created_at, email_confirmed_at) values (a, p_email, 'authenticated', 'authenticated', now(), now());
  return a;
end $$;
-- error text of a statement, null when it succeeds
create function pg_temp.err(p_sql text) returns text language plpgsql as $$
begin execute p_sql; return null; exception when others then return sqlerrm; end $$;
-- customer account (auth user + customers row if no trigger made one)
create function pg_temp.mkcustomer(p_email text, p_name text) returns uuid language plpgsql as $$
declare a uuid := pg_temp.mk(p_email); c uuid;
begin
  select id into c from public.customers where auth_user_id = a;
  if c is null then
    insert into public.customers (tenant_id, auth_user_id, email)
    values ((select id from public.tenants where type::text = 'house' order by created_at limit 1), a, p_email) returning id into c;
  end if;
  update public.customers set full_name = p_name where id = c;
  return a;
end $$;
-- simulate the Stripe redirect: attach a session and confirm the pending card payment (as in the 010 test)
create function pg_temp.pay_card(p_order uuid) returns void language plpgsql as $$
declare p record; v_claims text := current_setting('request.jwt.claims', true);
begin
  select * into p from public.payments where order_id = p_order and provider = 'stripe' and status = 'pending';
  perform pg_temp.ok(p.id is not null, 'pending stripe payment exists');
  perform pg_temp.as_service();
  perform public.svc_attach_session(p.id, 'cs_test_' || replace(p.id::text, '-', ''));
  perform public.svc_confirm_payment(p.id, 'cs_test_' || replace(p.id::text, '-', ''), round(p.amount_usd * 100)::int,
                                     jsonb_build_object('payment_intent', 'pi_test_' || p.id));
  perform set_config('request.jwt.claims', v_claims, true);
end $$;

do $$
declare
  own uuid := pg_temp.mk('ops-owner@test.invalid');     sup uuid := pg_temp.mk('ops-support@test.invalid');
  fin uuid := pg_temp.mk('ops-finance@test.invalid');   opr uuid := pg_temp.mk('ops-operations@test.invalid');
  nop uuid := pg_temp.mk('ops-nopii@test.invalid');     cnt uuid := pg_temp.mk('ops-content@test.invalid');
  rs1 uuid := pg_temp.mk('ops-reseller1@test.invalid'); rs2 uuid := pg_temp.mk('ops-reseller2@test.invalid');
  rs0 uuid := pg_temp.mk('ops-reseller0@test.invalid');
  cus uuid := pg_temp.mkcustomer('ops-customer@test.invalid', 'Zeynep Kılıç');
  cu2 uuid := pg_temp.mkcustomer('ops-customer2@test.invalid', 'Ömer Işık');
  c1 uuid; c2 uuid; t1 uuid; t2 uuid; v_prod uuid; v_price numeric; o_paid uuid; o_pend uuid; o_two uuid; v_iccid text;
  e text; j jsonb; n int; b0 numeric; tk uuid; f text; v_item uuid;
begin
  -- ───────── setup ─────────
  insert into public.platform_admins (user_id) values (own);                       -- trigger -> owner
  insert into public.admin_roles (key, name, permissions, is_system) values
    ('ops_test_nopii', 'Test: no PII', array['customers.view','orders.view','esims.view','support.view','reports.view','wallet.view'], false);
  insert into public.admin_users (user_id, role_key) values
    (sup, 'support'), (fin, 'finance'), (opr, 'operations'), (nop, 'ops_test_nopii'), (cnt, 'content'),
    (rs1, 'reseller'), (rs2, 'reseller'), (rs0, 'reseller');
  select id into c1 from public.customers where auth_user_id = cus;
  select id into c2 from public.customers where auth_user_id = cu2;
  select id, retail_price_usd into v_prod, v_price from public.products
   where is_active and retail_price_usd between 10 and 100 order by retail_price_usd, id limit 1;
  perform pg_temp.ok(v_prod is not null, 'an active product priced 10..100 exists');
  perform private.ops_setting_set('payment_mode', '"stripe"'::jsonb);
  perform private.ops_setting_set('max_orders_per_hour', '1000'::jsonb);

  perform pg_temp.as_user(own);
  perform public.admin_upsert_partner(p_name => 'Ops Test Partner 1', p_slug => 'ops-test-p1', p_type => 'reseller', p_market => 'global',
                                      p_country => 'TR', p_share => 25, p_email => null);
  perform public.admin_upsert_partner(p_name => 'Ops Test Partner 2', p_slug => 'ops-test-p2', p_type => 'reseller', p_market => 'global',
                                      p_country => 'RS', p_share => 40, p_email => null);
  select id into t1 from public.tenants where slug = 'ops-test-p1';
  select id into t2 from public.tenants where slug = 'ops-test-p2';
  perform pg_temp.ok(t1 is not null and t2 is not null, 'test partners created');

  -- customer 1: one paid + one pending order; customer 2: one paid order for partner 2
  perform pg_temp.as_user(cus);
  o_paid := (public.checkout(v_prod, false, 'ops-k1') ->> 'order_id')::uuid;
  perform pg_temp.pay_card(o_paid);
  o_pend := (public.checkout(v_prod, false, 'ops-k2') ->> 'order_id')::uuid;
  perform pg_temp.as_user(cu2);
  o_two := (public.checkout(v_prod, false, 'ops-k3') ->> 'order_id')::uuid;
  perform pg_temp.pay_card(o_two);
  update public.orders set tenant_id = t1 where id = o_paid;
  update public.orders set tenant_id = t2 where id = o_two;
  update public.esims e set tenant_id = o.tenant_id from public.order_items oi join public.orders o on o.id = oi.order_id
   where oi.id = e.order_item_id and o.id in (o_paid, o_two);
  select e.iccid into v_iccid from public.esims e join public.order_items oi on oi.id = e.order_item_id where oi.order_id = o_paid limit 1;
  perform pg_temp.ok((select status::text from public.orders where id = o_paid) in ('paid','provisioning','completed'), 'paid order exists');
  perform pg_temp.ok((select status::text from public.orders where id = o_pend) = 'pending', 'pending order exists');

  -- ───────── 1. customers (no admin) are refused everywhere; anon has no EXECUTE ─────────
  perform pg_temp.as_user(cus);
  foreach f in array array[
    'select public.admin_ops_meta()', 'select public.admin_dashboard_kpis()', 'select public.admin_orders_search()',
    format('select public.admin_order_detail(%L)', o_paid), format('select public.admin_order_cancel(%L, %L)', o_pend, 'customer tries'),
    format('select public.admin_order_resend_esim(%L)', o_paid), 'select public.admin_customers_search()',
    format('select public.admin_customer_detail(%L)', c1), format('select public.admin_customer_wallet(%L)', c1),
    'select public.admin_esims_search()', format('select public.admin_esim_detail(%L)', v_iccid), 'select public.admin_tickets_search()',
    'select public.admin_refunds_queue()', 'select public.admin_partners_list()', 'select public.admin_report_settlement()',
    'select public.admin_report_sales_daily()', 'select public.admin_report_sales_by_destination()', 'select public.admin_report_sales_by_channel()',
    'select public.admin_report_sales_by_partner()', 'select public.admin_report_margin()', 'select public.admin_report_cashback_liability()',
    'select public.admin_report_refunds()', 'select public.admin_report_promos()', 'select public.admin_report_calling()',
    'select public.admin_supplier_config_get()', $q$select public.admin_supplier_config_set('{"mode":"test"}')$q$,
    'select public.admin_site_content_list()', $q$select public.admin_site_content_upsert('{"key":"marquee","locale":"tr","value":{"text":"x"}}')$q$,
    'select public.admin_reseller_overview()', 'select public.admin_reseller_sales()', 'select public.admin_reseller_esims()',
    'select public.admin_reseller_settlement()', 'select public.admin_user_tenants()', 'select public.admin_audit_search()',
    $q$select public.admin_log_export('orders', 'xlsx', 1, null)$q$, 'select public.admin_platform_settings()',
    $q$select public.admin_set_calling_setting('calling_enabled', 'false')$q$] loop
    e := pg_temp.err(f);
    perform pg_temp.ok(e = 'forbidden', 'customer must be refused: ' || f || ' -> ' || coalesce(e, 'no error'));
  end loop;
  select count(*) into n from pg_proc p where p.pronamespace = 'public'::regnamespace
     and (p.proname like 'admin\_report\_%' or p.proname like 'admin\_reseller\_%' or p.proname like 'admin\_site\_content\_%'
          or p.proname like 'admin\_ticket%' or p.proname like 'admin\_order%' or p.proname like 'admin\_customer%'
          or p.proname in ('admin_dashboard_kpis','admin_log_export','admin_supplier_config_set','admin_set_user_tenant'))
     and has_function_privilege('anon', p.oid, 'execute');
  perform pg_temp.ok(n = 0, 'anon cannot execute console RPCs: ' || n);
  perform pg_temp.ok(has_function_privilege('anon', 'public.public_site_content(text)', 'execute'), 'anon may read public content');
  perform pg_temp.ok(not has_table_privilege('authenticated', 'public.site_content', 'select')
                 and not has_table_privilege('authenticated', 'public.ticket_ops', 'select'), 'new tables are RPC-only');
  select count(*) into n from pg_proc p where p.pronamespace = 'private'::regnamespace and p.proname like 'ops\_%'
     and has_function_privilege('authenticated', p.oid, 'execute');
  perform pg_temp.ok(n = 0, 'private ops_ helpers are not executable by authenticated: ' || n);

  -- MFA: owner at aal1 is refused
  perform pg_temp.as_user(own, 'aal1');
  perform pg_temp.ok(pg_temp.err('select public.admin_orders_search()') = 'mfa_required', 'aal1 owner needs MFA');

  -- ───────── 2. permission matrix: support vs finance vs operations vs content ─────────
  perform pg_temp.as_user(sup);                          -- support: tickets, orders, customers, eSIMs, refund requests
  perform public.admin_dashboard_kpis();
  perform public.admin_orders_search('ops-customer@test.invalid');
  perform public.admin_tickets_search();
  perform public.admin_refunds_queue();
  foreach f in array array[
    'select public.admin_report_sales_daily()', 'select public.admin_report_settlement()', 'select public.admin_partners_list()',
    format('select public.admin_order_cancel(%L, %L)', o_pend, 'support cannot cancel'), format('select public.admin_order_resend_esim(%L)', o_paid),
    'select public.admin_supplier_config_get()', 'select public.admin_site_content_list()', 'select public.admin_audit_search()',
    $q$select public.admin_log_export('orders', 'xlsx', 1, null)$q$, 'select public.admin_reseller_overview()',
    'select public.admin_user_tenants()', 'select public.admin_platform_settings()'] loop
    e := pg_temp.err(f);
    perform pg_temp.ok(e = 'forbidden', 'support must be refused: ' || f || ' -> ' || coalesce(e, 'no error'));
  end loop;
  j := public.admin_dashboard_kpis();
  perform pg_temp.ok(j -> 'partners' = 'null'::jsonb and jsonb_typeof(j -> 'support') = 'object', 'support dashboard: no partner split, support health shown');
  j := public.admin_order_detail(o_paid);
  perform pg_temp.ok(j #>> '{esims,0,activation_code}' is null and (j ->> 'secrets_visible')::boolean = false,
                     'support (no esims.manage) does not get activation codes');
  perform pg_temp.ok(j #>> '{order,cost_usd}' is null, 'support does not see cost / profit');
  perform pg_temp.ok(j #>> '{customer,email}' = 'ops-customer@test.invalid', 'support (customers.pii) sees the e-mail');

  perform pg_temp.as_user(fin);                          -- finance: reports, settlement, exports, refund approval; no tickets
  perform public.admin_report_sales_daily(); perform public.admin_report_sales_by_destination(); perform public.admin_report_sales_by_channel();
  perform public.admin_report_sales_by_partner(); perform public.admin_report_margin(); perform public.admin_report_cashback_liability();
  perform public.admin_report_refunds(); perform public.admin_report_promos(); perform public.admin_report_calling();
  perform public.admin_report_settlement(); perform public.admin_partners_list(); perform public.admin_audit_search();
  j := public.admin_log_export('orders', 'xlsx', 12, '{"status":"paid"}');
  perform pg_temp.ok(j ->> 'email' = 'ops-finance@test.invalid', 'export log returns the exporting user');
  perform pg_temp.ok(exists (select 1 from public.agent_actions where action::text = 'admin_export' and approved_by = fin
                              and input ->> 'report' = 'orders'), 'export is audited');
  foreach f in array array[
    'select public.admin_tickets_search()', format('select public.admin_order_cancel(%L, %L)', o_pend, 'finance cannot cancel'),
    format('select public.admin_partner_set_archived(%L, true)', t1), 'select public.admin_supplier_config_get()',
    'select public.admin_site_content_list()', 'select public.admin_user_tenants()', format('select public.admin_esim_detail(%L)', v_iccid),
    $q$select public.admin_set_calling_setting('calling_enabled', 'false')$q$] loop
    e := pg_temp.err(f);
    perform pg_temp.ok(e = 'forbidden', 'finance must be refused: ' || f || ' -> ' || coalesce(e, 'no error'));
  end loop;
  j := public.admin_order_detail(o_paid);
  perform pg_temp.ok((j #>> '{order,cost_usd}')::numeric >= 0 and (j #>> '{actions,can_refund}')::boolean, 'finance sees cost and may refund');
  perform pg_temp.ok((j #>> '{actions,can_cancel}')::boolean = false, 'finance has no cancel action');

  perform pg_temp.as_user(cnt);                          -- content: only site content
  perform pg_temp.ok(pg_temp.err('select public.admin_orders_search()') = 'forbidden', 'content role cannot read orders');
  perform pg_temp.ok(pg_temp.err('select public.admin_customers_search()') = 'forbidden', 'content role cannot read customers');

  -- ───────── 3. PII masking ─────────
  perform pg_temp.as_user(nop);
  j := public.admin_customers_search('ops-customer@test.invalid');
  perform pg_temp.ok((j ->> 'total')::int = 1 and j #>> '{rows,0,email}' = 'o***@test.invalid', 'masked e-mail in customer search: ' || coalesce(j #>> '{rows,0,email}', 'null'));
  perform pg_temp.ok(j #>> '{rows,0,full_name}' = 'Z*** K***', 'masked name: ' || coalesce(j #>> '{rows,0,full_name}', 'null'));
  perform pg_temp.ok((public.admin_customers_search('ops-customer') ->> 'total')::int = 0, 'no partial e-mail search without customers.pii');
  perform pg_temp.ok((public.admin_customers_search('Zeynep') ->> 'total')::int = 0, 'no name search without customers.pii');
  j := public.admin_customer_detail(c1);
  perform pg_temp.ok(j #>> '{customer,email}' = 'o***@test.invalid' and (j #>> '{customer,masked}')::boolean, 'masked profile');
  perform pg_temp.ok(j::text not like '%ops-customer@test.invalid%', 'customer detail leaks no clear e-mail');
  j := public.admin_orders_search('ops-customer@test.invalid');
  perform pg_temp.ok((j ->> 'total')::int = 2 and j::text not like '%ops-customer@test.invalid%', 'orders search: exact e-mail finds, result masked');
  perform pg_temp.ok((public.admin_orders_search('ops-custom') ->> 'total')::int = 0, 'orders: no partial e-mail search without pii');
  j := public.admin_order_detail(o_paid);
  perform pg_temp.ok(j::text not like '%ops-customer@test.invalid%' and j::text not like '%Zeynep%', 'order detail masked');
  j := public.admin_esims_search(v_iccid);
  perform pg_temp.ok((j ->> 'total')::int = 1 and j #>> '{rows,0,email}' = 'o***@test.invalid', 'eSIM search masked');
  j := public.admin_customer_wallet(c1);
  perform pg_temp.ok(j #>> '{customer,email}' = 'o***@test.invalid', 'wallet by customer id masked');
  j := public.admin_report_refunds();
  perform pg_temp.ok(j::text not like '%ops-customer@test.invalid%', 'refund report masked');
  perform pg_temp.ok(exists (select 1 from public.agent_actions where action::text = 'admin_customer_view' and approved_by = nop
                              and input ->> 'customer_id' = c1::text), 'customer profile view is audited');

  perform pg_temp.as_user(opr);                          -- operations has customers.pii + esims.manage
  j := public.admin_customers_search('ops-customer');
  perform pg_temp.ok((j ->> 'total')::int >= 2 and j::text like '%ops-customer@test.invalid%', 'pii role: partial search, clear e-mail');
  perform pg_temp.ok((public.admin_customers_search('Zeynep Kılıç') ->> 'total')::int >= 1, 'pii role: name search');
  j := public.admin_order_detail(o_paid);
  perform pg_temp.ok((j ->> 'secrets_visible')::boolean, 'operations (esims.manage) may see activation data');
  j := public.admin_esim_detail(v_iccid);
  perform pg_temp.ok(j #>> '{esim,iccid}' = v_iccid and j #>> '{order,id}' = o_paid::text, 'eSIM detail links to its order');

  -- ───────── 4. orders: cancel pending, resend ─────────
  e := pg_temp.err(format('select public.admin_order_cancel(%L, %L)', o_pend, 'x'));
  perform pg_temp.ok(e = 'reason_required', 'cancel needs a reason');
  e := pg_temp.err(format('select public.admin_order_cancel(%L, %L)', o_paid, 'paid order cannot be cancelled'));
  perform pg_temp.ok(e = 'order_not_cancellable', 'paid order is not cancellable: ' || coalesce(e, 'no error'));
  -- wallet part of a pending order returns to the wallet
  perform private.w2_post(c1, 2, 'topup', null, 'ops test topup');
  perform private.w2_post(c1, -2, 'purchase', o_pend, 'ops test wallet part');
  insert into public.payments (order_id, customer_id, provider, amount_usd, status) values (o_pend, c1, 'wallet', 2, 'succeeded');
  b0 := private.w2_balance(c1);
  update public.payments set provider_ref = 'cs_test_open', updated_at = now() where order_id = o_pend and provider = 'stripe' and status = 'pending';
  e := pg_temp.err(format('select public.admin_order_cancel(%L, %L)', o_pend, 'customer asked to cancel'));
  perform pg_temp.ok(e = 'payment_in_progress', 'open Stripe checkout blocks cancel without force: ' || coalesce(e, 'no error'));
  j := public.admin_order_cancel(o_pend, 'customer asked to cancel', true);
  perform pg_temp.ok((j ->> 'wallet_refund_usd')::numeric = 2 and (j ->> 'forced')::boolean, 'cancel returns the wallet part');
  perform pg_temp.ok(private.w2_balance(c1) = b0 + 2, 'wallet balance restored');
  perform pg_temp.ok((select status::text from public.orders where id = o_pend) = 'cancelled', 'order cancelled');
  perform pg_temp.ok(not exists (select 1 from public.payments where order_id = o_pend and status = 'pending'), 'no pending payment left');
  perform pg_temp.ok(exists (select 1 from public.agent_actions where action::text = 'order_cancel' and approved_by = opr
                              and input ->> 'order_id' = o_pend::text), 'cancel audited');
  e := pg_temp.err(format('select public.admin_order_cancel(%L, %L)', o_pend, 'cancel twice'));
  perform pg_temp.ok(e = 'order_not_cancellable', 'cancel is not repeatable');
  j := public.admin_order_resend_esim(o_paid);
  perform pg_temp.ok(j ? 'queued', 'resend answers with queued true/false: ' || j::text);
  perform pg_temp.ok((public.admin_order_detail(o_pend) -> 'timeline')::text like '%order_cancel%', 'timeline shows the cancellation');

  -- ───────── 5. support queue ─────────
  perform pg_temp.as_user(cus);
  tk := public.open_ticket(p_subject => 'Ops test ticket', p_category => 'chat', p_body => 'Merhaba, yardım lütfen', p_iccid => null);
  perform pg_temp.as_user(nop);                          -- support.view without support.reply
  perform pg_temp.ok((public.admin_ticket_detail(tk) #>> '{customer,email}') = 'o***@test.invalid', 'ticket detail masked without pii');
  perform pg_temp.ok(pg_temp.err(format('select public.admin_ticket_assign(%L)', tk)) = 'forbidden', 'assign needs support.reply');
  perform pg_temp.ok(pg_temp.err(format('select public.admin_ticket_reply(%L, %L)', tk, 'hi')) = 'forbidden', 'reply needs support.reply');
  perform pg_temp.as_user(sup);
  j := public.admin_ticket_assign(tk);
  perform pg_temp.ok(j ->> 'assigned_admin' = sup::text, 'assign to me');
  perform pg_temp.ok((public.admin_tickets_search('mine') ->> 'total')::int >= 1, 'ticket in my queue');
  perform public.admin_ticket_reply(tk, 'Merhaba, hemen bakıyorum.');
  perform pg_temp.ok(exists (select 1 from public.ticket_messages where ticket_id = tk and author::text = 'agent'), 'agent reply stored');
  e := pg_temp.err(format('select public.admin_ticket_assign(%L, %L)', tk, cnt));
  perform pg_temp.ok(e = 'assignee_not_allowed', 'cannot assign to an admin without support.reply');
  perform public.admin_ticket_escalate(tk, 'Finans onayı gerekiyor');
  perform pg_temp.ok((public.admin_tickets_search('escalated') ->> 'total')::int >= 1, 'escalated view');
  perform public.admin_ticket_set_status(tk, 'resolved');
  perform pg_temp.ok((select resolved_at is not null from public.tickets where id = tk), 'ticket resolved');
  perform pg_temp.ok((public.admin_ticket_detail(tk) #>> '{ticket,is_open}')::boolean = false, 'resolved ticket is closed');
  perform public.admin_ticket_set_status(tk, 'open');
  perform pg_temp.ok((select resolved_at is null from public.tickets where id = tk), 'ticket reopened');
  perform pg_temp.ok((select count(*) from public.agent_actions where approved_by = sup
                       and action::text in ('ticket_assign','ticket_reply','ticket_escalate','ticket_status')) >= 5, 'ticket actions audited');

  -- ───────── 6. reseller scoping ─────────
  perform pg_temp.as_user(rs0);                          -- reseller user without a partner
  perform pg_temp.ok(pg_temp.err('select public.admin_reseller_overview()') = 'no_tenant_assigned', 'reseller without partner is refused');
  perform pg_temp.as_user(sup);
  perform pg_temp.ok(pg_temp.err(format('select public.admin_set_user_tenant(%L, %L)', rs1, t1)) = 'forbidden', 'support cannot link partners');
  perform pg_temp.as_user(own);
  perform public.admin_set_user_tenant(rs1, t1);
  perform public.admin_set_user_tenant(rs2, t2);
  perform pg_temp.ok(jsonb_array_length(public.admin_user_tenants()) >= 2, 'owner lists partner links');
  perform pg_temp.ok(pg_temp.err(format('select public.admin_set_user_tenant(%L, %L)', own, t1)) = 'cannot_change_self', 'no self change');

  perform pg_temp.as_user(rs1);
  j := public.admin_reseller_overview();
  perform pg_temp.ok(j #>> '{tenant,id}' = t1::text and (j #>> '{kpi,orders}')::int = 1, 'reseller 1 sees exactly its own sale');
  perform pg_temp.ok((public.admin_reseller_sales() ->> 'total')::int = 1, 'reseller 1 sales list');
  j := public.admin_reseller_esims();
  perform pg_temp.ok((j ->> 'total')::int >= 1 and j #>> '{rows,0,iccid}' = v_iccid, 'reseller 1 sees its eSIM');
  perform pg_temp.ok(jsonb_array_length(public.admin_reseller_settlement() -> 'rows') = 1, 'reseller 1 settlement month');
  perform pg_temp.ok(public.admin_reseller_sales()::text not like '%test.invalid%', 'reseller data carries no customer e-mail');
  e := pg_temp.err(format('select public.admin_reseller_overview(null, null, %L)', t2));
  perform pg_temp.ok(e = 'forbidden', 'reseller 1 cannot read partner 2: ' || coalesce(e, 'no error'));
  e := pg_temp.err(format('select public.admin_reseller_sales(null, null, %L)', t2));
  perform pg_temp.ok(e = 'forbidden', 'reseller 1 cannot list partner 2 sales');
  e := pg_temp.err(format('select public.admin_reseller_esims(null, %L)', t2));
  perform pg_temp.ok(e = 'forbidden', 'reseller 1 cannot list partner 2 eSIMs');
  e := pg_temp.err(format('select public.admin_reseller_settlement(null, null, %L)', t2));
  perform pg_temp.ok(e = 'forbidden', 'reseller 1 cannot read partner 2 settlement');
  foreach f in array array['select public.admin_orders_search()', 'select public.admin_customers_search()', 'select public.admin_report_settlement()',
                           'select public.admin_partners_list()', 'select public.admin_dashboard_kpis()',
                           $q$select public.admin_log_export('orders', 'xlsx', 1, null)$q$] loop
    e := pg_temp.err(f);
    perform pg_temp.ok(e = 'forbidden', 'reseller must be refused: ' || f || ' -> ' || coalesce(e, 'no error'));
  end loop;
  perform public.admin_log_export('reseller.sales', 'pdf', 1, null);          -- own portal export is allowed and logged
  perform pg_temp.as_user(rs2);
  j := public.admin_reseller_overview();
  perform pg_temp.ok(j #>> '{tenant,id}' = t2::text and (j #>> '{kpi,orders}')::int = 1 and (j #>> '{tenant,share_pct}')::numeric = 40,
                     'reseller 2 sees only partner 2');
  perform pg_temp.ok(public.admin_reseller_esims()::text not like '%' || v_iccid || '%', 'reseller 2 does not see partner 1 eSIM');
  perform pg_temp.as_user(fin);                          -- staff preview (settlement.view) needs reseller.portal too
  perform pg_temp.ok(pg_temp.err(format('select public.admin_reseller_overview(null, null, %L)', t1)) = 'forbidden', 'finance has no reseller.portal');
  perform pg_temp.as_user(own);
  perform pg_temp.ok(pg_temp.err('select public.admin_reseller_overview()') = 'tenant_required', 'owner preview needs a partner');
  perform pg_temp.ok((public.admin_reseller_overview(null, null, t2) ->> 'preview')::boolean, 'owner may preview a partner');

  -- ───────── 7. owner: partners, supplier settings, content, settings, audit ─────────
  perform public.admin_partner_set_archived(t2, true);
  perform pg_temp.ok(not exists (select 1 from jsonb_array_elements(public.admin_partners_list()) x where x ->> 'id' = t2::text), 'archived partner hidden');
  perform pg_temp.ok(exists (select 1 from jsonb_array_elements(public.admin_partners_list(true)) x where x ->> 'id' = t2::text), 'archived partner listed on request');
  perform public.admin_partner_set_archived(t2, false);
  e := pg_temp.err(format('select public.admin_partner_set_archived(%L, true)', (select id from public.tenants where type::text = 'house' limit 1)));
  perform pg_temp.ok(e = 'house_tenant_protected', 'house account cannot be archived');

  e := pg_temp.err($q$select public.admin_supplier_config_set('{"base_url":"http://insecure.example","mode":"test"}')$q$);
  perform pg_temp.ok(e = 'invalid_base_url', 'supplier URL must be https');
  e := pg_temp.err($q$select public.admin_supplier_config_set('{"base_url":"https://user:pw@api.example","mode":"test"}')$q$);
  perform pg_temp.ok(e = 'invalid_base_url', 'no credentials in supplier URL');
  e := pg_temp.err($q$select public.admin_supplier_config_set('{"mode":"test","api_key_secret":"sk_live_abc123"}')$q$);
  perform pg_temp.ok(e = 'invalid_secret_name', 'a secret VALUE is rejected (names only)');
  e := pg_temp.err($q$select public.admin_supplier_config_set('{"mode":"live"}')$q$);
  perform pg_temp.ok(e = 'live_needs_url_and_key', 'live mode needs URL + key name');
  j := public.admin_supplier_config_set('{"base_url":"https://api.operator.example/v1","mode":"test","api_key_secret":"SUPPLIER_API_KEY","timeout_ms":20000}');
  perform pg_temp.ok(j #>> '{config,api_key_secret}' = 'SUPPLIER_API_KEY' and (j #>> '{config,timeout_ms}')::int = 20000, 'supplier settings stored');

  e := pg_temp.err($q$select public.admin_site_content_upsert('{"key":"marquee","locale":"tr","value":{"text":"x","href":"javascript:alert(1)"}}')$q$);
  perform pg_temp.ok(e = 'invalid_link', 'unsafe link rejected');
  e := pg_temp.err($q$select public.admin_site_content_upsert('{"key":"marquee","locale":"tr","value":{"text":"x","href":"//evil.example"}}')$q$);
  perform pg_temp.ok(e = 'invalid_link', 'protocol-relative link rejected');
  e := pg_temp.err($q$select public.admin_site_content_upsert('{"key":"nope","locale":"tr","value":{"text":"x"}}')$q$);
  perform pg_temp.ok(e = 'invalid_content_key', 'unknown content kind rejected');
  j := public.admin_site_content_upsert('{"key":"marquee","locale":"xx","value":{"text":"Ops test bandı ğüşiöç","icon":"gift","href":"/wallet","junk":"dropped"}}');
  perform pg_temp.ok((select value from public.site_content where id = (j ->> 'id')::uuid)
                     = '{"text":"Ops test bandı ğüşiöç","icon":"gift","href":"/wallet"}'::jsonb, 'content saved, unknown fields dropped');
  perform pg_temp.as_user(cus);                          -- any visitor reads live content
  perform pg_temp.ok(public.public_site_content('xx') #>> '{marquee,0,text}' = 'Ops test bandı ğüşiöç', 'public content shows the live item');
  perform pg_temp.ok(not (public.public_site_content('xx') -> 'marquee' -> 0 ? 'updated_by'), 'public content has no internal fields');
  perform pg_temp.as_user(cnt);                          -- content role may edit, not owner-only
  perform public.admin_site_content_set_state((j ->> 'id')::uuid, 'deactivate');
  perform pg_temp.ok(not exists (select 1 from jsonb_array_elements(public.public_site_content('xx') -> 'marquee') x
                                  where x ->> 'id' = j ->> 'id'), 'deactivated item is not public');
  perform public.admin_site_content_set_state((j ->> 'id')::uuid, 'archive');
  perform pg_temp.ok(not exists (select 1 from jsonb_array_elements(public.admin_site_content_list() -> 'rows') x where x ->> 'id' = j ->> 'id'),
                     'archived item leaves the list');

  perform pg_temp.as_user(opr);                          -- operations has calling.manage, not settings.edit
  j := public.admin_set_calling_setting('calling_blocked_countries', '["ae","IR","AE"]');
  perform pg_temp.ok(j #> '{calling,calling_blocked_countries}' = '["AE","IR"]'::jsonb, 'blocked countries normalised');
  e := pg_temp.err($q$select public.admin_set_calling_setting('calling_max_starts_per_hour', '0')$q$);
  perform pg_temp.ok(e = 'invalid_value', 'calling limit validated');
  e := pg_temp.err($q$select public.admin_set_calling_setting('payment_mode', '"test"')$q$);
  perform pg_temp.ok(e = 'setting_not_allowed', 'only calling keys can be changed here');
  e := pg_temp.err($q$select public.admin_set_platform_setting('report_timezone', '"UTC"')$q$);
  perform pg_temp.ok(e = 'forbidden', 'report time zone needs settings.edit');

  perform pg_temp.as_user(own);
  e := pg_temp.err($q$select public.admin_set_platform_setting('report_timezone', '"Mars/Olympus"')$q$);
  perform pg_temp.ok(e = 'invalid_timezone', 'time zone validated');
  j := public.admin_dashboard_kpis();
  perform pg_temp.ok((j #>> '{kpis,today,orders}')::int >= 2 and jsonb_typeof(j -> 'partners') = 'array'
                     and jsonb_array_length(j -> 'daily') = 30, 'owner dashboard: today KPIs, partner split, 30 daily points');
  perform pg_temp.ok((public.admin_audit_search(null, null, 'supplier_config_set') ->> 'total')::int >= 1, 'audit search finds the supplier change');
  perform pg_temp.ok((public.admin_audit_search(null, null, null, null, opr) ->> 'total')::int >= 2, 'audit search by actor');
  perform pg_temp.ok((public.admin_refunds_queue(null) ->> 'total')::int >= 1, 'refund queue lists the cancellation refund');

  raise exception 'ADMIN OPS TESTS PASSED';
end $$;

rollback;
