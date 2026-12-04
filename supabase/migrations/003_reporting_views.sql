-- PENDING: waits for approval in Supabase (contains DROP VIEW public.catalogue, which is replaced below)
drop view public.catalogue;
revoke all on public.products from anon, authenticated;
grant select (id, name, coverage, countries, data_mb, validity_days, network_speed, retail_price_usd, is_active) on public.products to anon, authenticated;
create policy products_storefront on public.products for select to anon, authenticated using (is_active);
create view public.catalogue with (security_invoker = true) as
  select id, name, coverage, countries, data_mb, validity_days, network_speed, retail_price_usd
  from public.products where is_active;
grant select on public.catalogue to anon, authenticated;

create view public.v_sales_ledger with (security_invoker = true) as
  select 'order'::text as source, o.id as source_id, o.tenant_id, o.channel::text as channel,
         coalesce(o.paid_at, o.created_at)::date as sale_date,
         sum(oi.quantity)::int as units, o.gross_usd,
         sum(oi.quantity * oi.unit_cost_usd) as cost_usd,
         o.payment_fee_usd + o.tax_usd as fees_usd,
         o.gross_usd - sum(oi.quantity * oi.unit_cost_usd) - o.payment_fee_usd - o.tax_usd as net_profit_usd
  from public.orders o join public.order_items oi on oi.order_id = o.id
  where o.status in ('paid','provisioning','completed')
  group by o.id
  union all
  select 'bulk', b.id, b.tenant_id, 'bulk', b.distributed_on, b.quantity,
         b.quantity * b.unit_price_usd, b.quantity * b.unit_cost_usd, b.extra_costs_usd,
         b.quantity * (b.unit_price_usd - b.unit_cost_usd) - b.extra_costs_usd
  from public.bulk_batches b;

create view public.v_partner_settlement_monthly with (security_invoker = true) as
  select date_trunc('month', l.sale_date)::date as month,
         t.id as tenant_id, t.name as tenant, t.type::text as tenant_type, t.market,
         count(*) as transactions, sum(l.units) as units,
         round(sum(l.gross_usd),2) as gross_usd, round(sum(l.cost_usd),2) as cost_usd,
         round(sum(l.fees_usd),2) as fees_usd, round(sum(l.net_profit_usd),2) as net_profit_usd,
         round(case when t.type = 'house' then 0 else sum(l.net_profit_usd) * t.partner_share_pct / 100 end, 2) as partner_payout_usd,
         round(sum(l.net_profit_usd) - case when t.type = 'house' then 0 else sum(l.net_profit_usd) * t.partner_share_pct / 100 end, 2) as primesim_profit_usd,
         round(100 * sum(l.net_profit_usd) / nullif(sum(l.gross_usd),0), 1) as net_margin_pct
  from public.v_sales_ledger l join public.tenants t on t.id = l.tenant_id
  group by 1, t.id;

create view public.v_sales_by_destination_monthly with (security_invoker = true) as
  select date_trunc('month', coalesce(o.paid_at,o.created_at))::date as month,
         unnest(p.countries) as country_iso2, o.channel::text as channel,
         sum(oi.quantity) as units, round(sum(oi.quantity * oi.unit_price_usd),2) as revenue_usd
  from public.orders o join public.order_items oi on oi.order_id = o.id join public.products p on p.id = oi.product_id
  where o.status in ('paid','provisioning','completed')
  group by 1,2,3;

create view public.v_usage_breakage with (security_invoker = true) as
  select e.tenant_id, date_trunc('month', e.created_at)::date as month, count(*) as esims,
         count(*) filter (where e.installed_at is not null) as installed,
         round(100.0 * count(*) filter (where e.installed_at is not null) / nullif(count(*),0), 1) as install_rate_pct,
         round(sum(e.data_total_mb)/1024.0, 2) as purchased_gb, round(sum(e.data_used_mb)/1024.0, 2) as used_gb,
         round(100 - 100.0 * sum(e.data_used_mb) / nullif(sum(e.data_total_mb),0), 2) as breakage_pct
  from public.esims e where e.data_total_mb is not null
  group by 1,2;

create view public.v_support_health with (security_invoker = true) as
  select date_trunc('month', tk.created_at)::date as month, tk.tenant_id, tk.category,
         count(*) as tickets, count(*) filter (where tk.handled_by_ai) as ai_handled,
         round(100.0 * count(*) filter (where tk.handled_by_ai) / nullif(count(*),0), 1) as ai_share_pct,
         round(avg(extract(epoch from (tk.resolved_at - tk.created_at))/3600)::numeric, 1) as avg_resolution_hours
  from public.tickets tk group by 1,2,3;
