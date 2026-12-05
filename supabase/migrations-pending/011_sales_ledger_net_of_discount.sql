-- Owner decision 5 Dec 2026: revenue in reports is net of promo discounts.
create or replace view public.v_sales_ledger with (security_invoker = true) as
 SELECT 'order'::text AS source, o.id AS source_id, o.tenant_id, o.channel::text AS channel,
    COALESCE(o.paid_at, o.created_at)::date AS sale_date, sum(oi.quantity)::integer AS units,
    o.gross_usd - o.discount_usd AS gross_usd,
    sum(oi.quantity::numeric * oi.unit_cost_usd) AS cost_usd,
    o.payment_fee_usd + o.tax_usd AS fees_usd,
    o.gross_usd - o.discount_usd - sum(oi.quantity::numeric * oi.unit_cost_usd) - o.payment_fee_usd - o.tax_usd AS net_profit_usd
   FROM public.orders o JOIN public.order_items oi ON oi.order_id = o.id
  WHERE o.status = ANY (ARRAY['paid'::public.order_status, 'provisioning'::public.order_status, 'completed'::public.order_status])
  GROUP BY o.id
UNION ALL
 SELECT 'bulk'::text, b.id, b.tenant_id, 'bulk'::text, b.distributed_on, b.quantity,
    b.quantity::numeric * b.unit_price_usd, b.quantity::numeric * b.unit_cost_usd, b.extra_costs_usd,
    b.quantity::numeric * (b.unit_price_usd - b.unit_cost_usd) - b.extra_costs_usd
   FROM public.bulk_batches b;
