-- =====================================================================================
-- 031_admin_rls_scoping.sql — OPTIONAL hardening, apply AFTER 030 and after the 030 test passes.
-- Idempotent, no DROP / DELETE.
--
-- Why: the existing permissive admin read policies use private.is_platform_admin(), which (after 030)
-- is true for EVERY active admin with aal2 — whatever the role. The console only shows allowed screens,
-- but a Content or Catalog admin could still read e.g. customers/wallet_ledger directly via the API.
-- This file adds RESTRICTIVE select policies: for a user who has an admin_users row, rows of these
-- tables are visible only with one of the listed permissions. Users WITHOUT an admin_users row
-- (customers) are not affected at all (the restrictive policy is true for them).
--
-- Side effect (intended, dedicated admin accounts): an admin account that is ALSO a customer and lacks
-- the permission no longer sees its own customer rows on these tables.
--
-- VERIFY FIRST: table names below exist (missing ones are skipped with a notice); views used by the
-- console are security_invoker (003), so they inherit these restrictions.
-- =====================================================================================

create or replace function private.rbac_read_ok(p_perms text[])
returns boolean language sql stable security definer set search_path = '' as $$
  select not exists (select 1 from public.admin_users where user_id = auth.uid())
      or private.admin_has_any(p_perms)
$$;
revoke all on function private.rbac_read_ok(text[]) from public, anon;
grant execute on function private.rbac_read_ok(text[]) to authenticated;

do $rls$
declare m record;
begin
  for m in select * from (values
    ('tickets',           array['support.view']),
    ('ticket_messages',   array['support.view']),
    ('customers',         array['customers.view','support.view','wallet.view']),
    ('wallet_ledger',     array['wallet.view']),
    ('refunds',           array['wallet.view','refunds.request','refunds.approve']),
    ('promo_codes',       array['promos.manage','wallet.view']),
    ('promo_redemptions', array['promos.manage','wallet.view','reports.view']),
    ('orders',            array['orders.view','dashboard.view','reports.view','wallet.view']),
    ('order_items',       array['orders.view','dashboard.view','reports.view','wallet.view']),
    ('payments',          array['orders.view','dashboard.view','reports.view','wallet.view']),
    ('esims',             array['esims.view','dashboard.view','reports.view']),
    ('bulk_batches',      array['partners.view','settlement.view','dashboard.view','reports.view']),
    ('tenants',           array['partners.view','settlement.view','dashboard.view','reports.view','promos.manage','wallet.view']),
    ('agent_actions',     array['audit.view'])
  ) as t(tbl, perms)
  loop
    if to_regclass('public.' || m.tbl) is null then
      raise notice '031: public.% missing — skipped', m.tbl; continue;
    end if;
    if exists (select 1 from pg_policies where schemaname = 'public' and tablename = m.tbl and policyname = 'admin_rbac_read') then
      continue;
    end if;
    execute format('create policy admin_rbac_read on public.%I as restrictive for select to authenticated '
                   'using ((select private.rbac_read_ok(%L::text[])))', m.tbl, m.perms);
  end loop;
end
$rls$;
