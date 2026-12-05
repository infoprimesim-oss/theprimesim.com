-- 030_admin_rbac_test.sql — run with execute_sql AFTER 030 is applied. begin … rollback: no data left.
-- A failed assertion raises "RBAC TEST FAILED: …"; a clean run ends with the notice "RBAC TESTS PASSED".
begin;

create function pg_temp.ok(c boolean, msg text) returns void language plpgsql as $$
begin if c is not true then raise exception 'RBAC TEST FAILED: %', msg; end if; end $$;
create function pg_temp.as_user(p_auth uuid, p_aal text) returns void language sql as $$
  select set_config('request.jwt.claims', jsonb_build_object('sub', p_auth, 'role', 'authenticated', 'aal', p_aal)::text, true) $$;
create function pg_temp.mk(p_email text) returns uuid language plpgsql as $$
declare a uuid := gen_random_uuid();
begin
  insert into auth.users (id, email, aud, role, created_at, email_confirmed_at) values (a, p_email, 'authenticated', 'authenticated', now(), now());
  return a;
end $$;
create function pg_temp.err(p_sql text) returns text language plpgsql as $$
begin execute p_sql; return null; exception when others then return sqlerrm; end $$;

do $$
declare own uuid := pg_temp.mk('rbac-owner@test.invalid'); sup uuid := pg_temp.mk('rbac-support@test.invalid');
        fin uuid := pg_temp.mk('rbac-finance@test.invalid'); cus uuid := pg_temp.mk('rbac-customer@test.invalid');
        own2 uuid := pg_temp.mk('rbac-owner2@test.invalid'); me jsonb; e text; n int;
begin
  insert into public.platform_admins (user_id) values (own);                 -- trigger → admin_users owner
  perform pg_temp.ok((select role_key from public.admin_users where user_id = own) = 'owner', 'platform_admins insert mirrored as owner');
  insert into public.admin_users (user_id, role_key) values (sup, 'support'), (fin, 'finance');

  -- every legacy platform admin is an owner in admin_users
  perform pg_temp.ok(not exists (select 1 from public.platform_admins p where not exists
                     (select 1 from public.admin_users a where a.user_id = p.user_id)), 'all platform_admins migrated');

  -- customer: not admin, admin RPCs forbidden
  perform pg_temp.as_user(cus, 'aal1');
  me := public.admin_me();
  perform pg_temp.ok((me ->> 'is_admin')::boolean = false, 'customer is not admin');
  perform pg_temp.ok(not private.is_platform_admin(), 'customer is_platform_admin false');
  e := pg_temp.err('select public.admin_list_users()');
  perform pg_temp.ok(e = 'forbidden', 'customer cannot list admins: ' || coalesce(e, 'no error'));
  e := pg_temp.err('select public.admin_wallet_settings()');
  perform pg_temp.ok(e is not null, 'customer cannot read wallet settings');

  -- owner at aal1: admin_me works, actions need MFA
  perform pg_temp.as_user(own, 'aal1');
  me := public.admin_me();
  perform pg_temp.ok((me ->> 'is_admin')::boolean and not (me ->> 'aal_ok')::boolean, 'owner aal1 → aal_ok false');
  e := pg_temp.err('select public.admin_list_users()');
  perform pg_temp.ok(e = 'mfa_required', 'aal1 owner gets mfa_required: ' || coalesce(e, 'no error'));
  e := pg_temp.err('select private.require_admin()');
  perform pg_temp.ok(e = 'mfa_required', 'require_admin needs aal2');
  perform pg_temp.ok(not private.is_platform_admin(), 'is_platform_admin false at aal1');

  -- owner at aal2: everything
  perform pg_temp.as_user(own, 'aal2');
  perform pg_temp.ok(private.is_platform_admin(), 'owner aal2 is admin');
  perform pg_temp.ok(jsonb_array_length(public.admin_list_users()) >= 3, 'owner lists users');
  perform pg_temp.ok(jsonb_array_length(public.admin_list_roles()) >= 8, '8 system roles');
  perform pg_temp.ok(jsonb_array_length(public.admin_list_permissions()) >= 32, 'permission catalogue');
  perform public.admin_wallet_settings();
  perform pg_temp.ok(jsonb_array_length(public.admin_audit_log(10, null, null)) >= 0, 'audit log readable');
  perform public.admin_upsert_role('support_plus', 'Destek+', 'test', array['support.view','support.reply','wallet.adjust','wallet.adjust']);
  perform pg_temp.ok((select permissions from public.admin_roles where key = 'support_plus') = array['support.reply','support.view','wallet.adjust'],
                     'custom role saved, deduped, sorted');
  e := pg_temp.err($q$select public.admin_upsert_role('support', 'Destek X', null, array['users.manage'])$q$);
  perform pg_temp.ok(e = 'system_role_read_only', 'system role read-only');
  e := pg_temp.err($q$select public.admin_upsert_role('bad_perm', 'Bad perm', null, array['nope.nope'])$q$);
  perform pg_temp.ok(e = 'unknown_permission', 'unknown permission rejected');
  perform public.admin_set_user_role(sup, 'support_plus');
  perform pg_temp.ok((select role_key from public.admin_users where user_id = sup) = 'support_plus', 'role changed');
  perform pg_temp.ok(exists (select 1 from public.agent_actions where action = 'admin_user_role' and approved_by = own), 'role change audited');
  e := pg_temp.err(format('select public.admin_set_user_active(%L, false)', own));
  perform pg_temp.ok(e = 'cannot_change_self', 'owner cannot deactivate self');

  -- last owner protection (only owners in this transaction may be the live owner + test owner)
  insert into public.admin_users (user_id, role_key) values (own2, 'owner');
  perform public.admin_set_user_active(own2, false);
  perform pg_temp.ok(not (select active from public.admin_users where user_id = own2), 'owner can deactivate another owner');

  -- support: no users.manage, no wallet.adjust on plain support role
  perform pg_temp.as_user(sup, 'aal2');   -- now support_plus: has wallet.adjust, not refunds
  e := pg_temp.err('select public.admin_list_users()');
  perform pg_temp.ok(e = 'forbidden', 'support cannot list admins');
  e := pg_temp.err('select public.admin_set_wallet_setting(''cashback_pct'', 5)');
  perform pg_temp.ok(e = 'forbidden', 'support cannot change settings');
  e := pg_temp.err(format('select public.admin_refund_order(%L, ''wallet'', null, ''test refund'')', gen_random_uuid()));
  perform pg_temp.ok(e = 'forbidden', 'support cannot refund to wallet (refunds.approve)');
  perform pg_temp.ok(private.is_platform_admin(), 'support is still platform admin for RLS');

  -- finance: may approve refunds, cannot manage users; cannot grant roles
  perform pg_temp.as_user(fin, 'aal2');
  e := pg_temp.err(format('select public.admin_refund_order(%L, ''wallet'', null, ''test refund'')', gen_random_uuid()));
  perform pg_temp.ok(e = 'order_not_found', 'finance passes the permission check (core says order_not_found): ' || coalesce(e, 'no error'));
  perform pg_temp.ok(public.svc_admin_has(fin, 'refunds.approve') and not public.svc_admin_has(sup, 'refunds.approve'), 'svc_admin_has');
  perform pg_temp.ok(not private.admin_can_grant(fin, 'owner') and not private.admin_can_grant(fin, 'operations'), 'finance cannot grant');

  -- deactivated admin: nothing
  perform pg_temp.as_user(own, 'aal2');
  perform public.admin_set_user_active(fin, false);
  perform pg_temp.as_user(fin, 'aal2');
  perform pg_temp.ok((public.admin_me() ->> 'is_admin')::boolean = false, 'deactivated → not admin');
  perform pg_temp.ok(not private.is_platform_admin() and not public.svc_admin_has(fin, 'refunds.approve'), 'deactivated → no access');
  e := pg_temp.err('select public.admin_wallet_settings()');
  perform pg_temp.ok(e = 'forbidden', 'deactivated cannot call admin RPCs');

  -- grants: anon cannot execute
  perform pg_temp.ok(not has_function_privilege('anon', 'public.admin_list_users()', 'execute'), 'anon no execute');
  perform pg_temp.ok(not has_function_privilege('authenticated', 'public.svc_admin_has(uuid,text)', 'execute'), 'svc_ not for authenticated');
  select count(*) into n from pg_proc where proname like '%\_core' and pronamespace = 'private'::regnamespace and proname like 'admin\_%';
  perform pg_temp.ok(n >= 10, 'wrapped cores exist in private: ' || n);

  raise notice 'RBAC TESTS PASSED';
end $$;

rollback;
