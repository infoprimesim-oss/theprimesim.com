-- =====================================================================================
-- 040_reviews.sql — Verified-buyer customer reviews (BACKLOG 8f). Design: docs/reviews.md
-- Owner rule (5 Dec 2026): no invented reviews, ever. Only a customer with a completed, used (or
-- 3+ days old), non-refunded order can review it; one review per order; every review is checked by
-- a human (AI only flags) before it is published; negative reviews are published too.
-- PENDING: orchestrator applies with apply_migration. Idempotent: safe to re-run. No drop/delete.
-- =====================================================================================
--
-- LIVE SCHEMA THIS IS WRITTEN AGAINST (from the orchestrator, 5 Dec 2026):
--   customers(id, auth_user_id, email, full_name, country_iso2)
--   orders(id, order_no, customer_id, status order_status{pending,paid,provisioning,completed,failed,refunded,cancelled},
--          completed_at, created_at)
--   order_items(id, order_id, product_id), products(id, name, destination?, ...)
--   esims(order_item_id, status{created,installed,active,depleted,expired,cancelled}, installed_at, data_used_mb)
--   private.my_customer() -> uuid, private.require_admin() (to be replaced by private.require_perm(text))
--   agent_actions(agent, action, input jsonb, rationale, status, approved_by, executed_at)
--   public.refunds (from 010, optional): a non-failed refund row also blocks a review.
--
-- PERMISSION: admin RPCs need 'reviews.moderate' (private.require_perm) — or admin while RBAC is not live.
-- =====================================================================================


-- ─────────────────────────────────────────────────────────────────────────────────────
-- 0. PREFLIGHT
-- ─────────────────────────────────────────────────────────────────────────────────────
do $pre$
begin
  if to_regprocedure('private.my_customer()') is null then raise exception '040 preflight: private.my_customer() missing'; end if;
  if to_regprocedure('private.require_perm(text)') is null and to_regprocedure('private.require_admin()') is null then
    raise exception '040 preflight: neither private.require_perm(text) nor private.require_admin() exists';
  end if;
  if (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'customers'
       and column_name in ('id','auth_user_id','email','full_name','country_iso2')) < 5 then
    raise exception '040 preflight: customers lacks one of id, auth_user_id, email, full_name, country_iso2';
  end if;
  if (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'orders'
       and column_name in ('id','order_no','customer_id','status','completed_at','created_at')) < 6 then
    raise exception '040 preflight: orders lacks one of id, order_no, customer_id, status, completed_at, created_at';
  end if;
  if (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'esims'
       and column_name in ('order_item_id','status','data_used_mb')) < 3 then
    raise exception '040 preflight: esims lacks one of order_item_id, status, data_used_mb';
  end if;
  if (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'agent_actions'
       and column_name in ('agent','action','input','rationale','status','approved_by','executed_at')) < 7 then
    raise exception '040 preflight: agent_actions lacks one of agent,action,input,rationale,status,approved_by,executed_at';
  end if;
end
$pre$;


-- ─────────────────────────────────────────────────────────────────────────────────────
-- 1. TABLE
-- ─────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.reviews (
  id               uuid primary key default gen_random_uuid(),
  order_id         uuid not null references public.orders(id),
  customer_id      uuid not null references public.customers(id),
  product_id       uuid references public.products(id),
  destination      text,
  rating           smallint not null check (rating between 1 and 5),
  title            text check (title is null or char_length(title) <= 80),
  body             text check (body is null or char_length(body) <= 1000),
  language         text check (language is null or language ~ '^[a-z]{2}$'),
  display_name     text not null check (char_length(display_name) <= 60),
  anonymous        boolean not null default false,
  country_iso2     text check (country_iso2 is null or country_iso2 ~ '^[A-Z]{2}$'),
  status           text not null default 'pending' check (status in ('pending','published','rejected')),
  moderation       jsonb,            -- AI flags + suggestion (svc_review_flags); never changes status
  rejection_reason text check (rejection_reason is null or char_length(rejection_reason) <= 500),
  moderated_by     uuid,
  moderated_at     timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  published_at     timestamptz,
  constraint reviews_order_uniq unique (order_id),   -- one review per order
  constraint reviews_rejected_reason check (status <> 'rejected' or rejection_reason is not null)
);
create index if not exists reviews_status_idx on public.reviews (status, created_at desc);
create index if not exists reviews_published_idx on public.reviews (published_at desc) where status = 'published';
create index if not exists reviews_customer_idx on public.reviews (customer_id);
create index if not exists reviews_destination_idx on public.reviews (lower(destination)) where status = 'published';

comment on table public.reviews is 'Verified-buyer reviews. Written only by the customer via submit_review; never by staff or AI. Published only by a human moderator.';
comment on column public.reviews.moderation is 'AI moderation output (flags, suggest approve|reject|manual, reasons, checked_at). Advisory only.';

-- Only security definer functions touch the table.
alter table public.reviews enable row level security;
revoke all on public.reviews from public, anon, authenticated;
grant all on public.reviews to service_role;


-- ─────────────────────────────────────────────────────────────────────────────────────
-- 2. HELPERS (private)
-- ─────────────────────────────────────────────────────────────────────────────────────
-- Moderator check: private.require_perm('reviews.moderate') once RBAC exists, else require_admin().
-- Dynamic EXECUTE so the function compiles and works before and after the RBAC migration.
create or replace function private.rv_require_moderator()
returns void language plpgsql security definer set search_path = '' as $$
begin
  if to_regprocedure('private.require_perm(text)') is not null then
    execute 'select private.require_perm($1)' using 'reviews.moderate';
  else
    execute 'select private.require_admin()';
  end if;
end $$;

-- Audit log into agent_actions (agent may be an enum: first existing label is used).
do $gen$
declare v_agent_typ regtype; v_agent text := 'admin';
begin
  select a.atttypid::regtype into v_agent_typ from pg_attribute a
   where a.attrelid = 'public.agent_actions'::regclass and a.attname = 'agent';
  if exists (select 1 from pg_type t where t.oid = v_agent_typ and t.typtype = 'e') then
    select l into v_agent from unnest(array['admin','support','qa','ops','fraud']) with ordinality u(l, o)
     where exists (select 1 from pg_enum e where e.enumtypid = v_agent_typ and e.enumlabel = l) order by o limit 1;
    if v_agent is null then
      select e.enumlabel into v_agent from pg_enum e where e.enumtypid = v_agent_typ order by e.enumsortorder limit 1;
    end if;
    if v_agent is null then raise exception '040: enum % for agent_actions.agent has no labels', v_agent_typ; end if;
  end if;
  execute format($f$
    create or replace function private.rv_log(p_action text, p_input jsonb, p_rationale text default null)
    returns void language sql security definer set search_path = '' as $b$
      insert into public.agent_actions (agent, action, input, rationale, status, approved_by, executed_at)
      values (%L, p_action, p_input, p_rationale, 'executed', auth.uid(), now())
    $b$ $f$, v_agent);
end
$gen$;

-- Free text clean-up: remove control characters (keep newlines), trim, collapse blank lines; '' -> null.
create or replace function private.rv_clean(p_text text, p_single_line boolean default false)
returns text language sql immutable set search_path = '' as $$
  select nullif(btrim(
    case when p_single_line
      then regexp_replace(regexp_replace(coalesce(p_text, ''), '[\x00-\x1F\x7F]', ' ', 'g'), '\s{2,}', ' ', 'g')
      else regexp_replace(regexp_replace(replace(coalesce(p_text, ''), E'\r', ''), '[\x00-\x09\x0B-\x1F\x7F]', ' ', 'g'),
                          E'\n{3,}', E'\n\n', 'g')
    end), '')
$$;

-- "Ayşe Kaya Demir" -> "Ayşe D."; single name -> "Ayşe"; nothing -> null.
create or replace function private.rv_display_name(p_full_name text)
returns text language sql immutable set search_path = '' as $$
  with parts as (
    select regexp_split_to_array(btrim(regexp_replace(coalesce(p_full_name, ''), '[^[:alpha:][:space:]''-]', '', 'g')), '\s+') as a
  )
  select case
    when coalesce(a[1], '') = '' then null
    when array_length(a, 1) = 1 then left(initcap(a[1]), 30)
    else left(initcap(a[1]), 30) || ' ' || upper(left(a[array_length(a, 1)], 1)) || '.'
  end from parts
$$;

-- Eligibility of one order. Returns null when it may be reviewed, otherwise a reason code:
--   order_not_found | order_refunded | order_not_completed | too_early
-- Rule: status 'completed' AND (an eSIM of the order is installed/active/depleted/expired OR has
-- data_used_mb > 0 OR completed_at is more than 3 days ago) AND no (partial) refund.
create or replace function private.rv_eligibility(p_order uuid)
returns text language plpgsql stable security definer set search_path = '' as $$
declare o record; v_refund boolean := false;
begin
  select id, status::text as status, completed_at into o from public.orders where id = p_order;
  if not found then return 'order_not_found'; end if;
  if o.status = 'refunded' then return 'order_refunded'; end if;
  if to_regclass('public.refunds') is not null then
    execute 'select exists (select 1 from public.refunds r where r.order_id = $1 and r.status::text <> ''failed'')'
      into v_refund using p_order;
    if v_refund then return 'order_refunded'; end if;
  end if;
  if o.status <> 'completed' then return 'order_not_completed'; end if;
  if exists (select 1 from public.esims e join public.order_items oi on oi.id = e.order_item_id
              where oi.order_id = p_order
                and (e.status::text in ('installed','active','depleted','expired') or coalesce(e.data_used_mb, 0) > 0)) then
    return null;
  end if;
  if o.completed_at is not null and o.completed_at < now() - interval '3 days' then return null; end if;
  return 'too_early';
end $$;

-- Product + destination of an order (first item). destination: products.destination if that column
-- exists, else the part of the plan name before " · " (e.g. "Turkey · 5 GB · 30 days" -> "Turkey").
create or replace function private.rv_order_product(p_order uuid, out product_id uuid, out product_name text, out destination text)
language sql stable security definer set search_path = '' as $$
  select p.id, p.name,
         coalesce(nullif(to_jsonb(p) ->> 'destination', ''), nullif(btrim(split_part(p.name, '·', 1)), ''))
    from public.order_items oi join public.products p on p.id = oi.product_id
   where oi.order_id = p_order
   order by oi.id
   limit 1
$$;

create or replace function private.rv_touch()
returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;
do $trg$
begin
  if not exists (select 1 from pg_trigger where tgname = 'reviews_touch' and tgrelid = 'public.reviews'::regclass) then
    create trigger reviews_touch before update on public.reviews for each row execute function private.rv_touch();
  end if;
end
$trg$;


-- ─────────────────────────────────────────────────────────────────────────────────────
-- 3. CUSTOMER RPCs
-- ─────────────────────────────────────────────────────────────────────────────────────
-- Completed orders of the caller (last 365 days, newest first, max 20), with eligibility and own review.
-- [{order_id, order_no, product_name, destination, completed_at, eligible, reason, review:{...}|null}]
create or replace function public.my_reviewable_orders()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_customer uuid := private.my_customer();
begin
  if v_customer is null then raise exception 'not_signed_in' using errcode = '42501'; end if;
  return coalesce((
    select jsonb_agg(x.j order by x.ts desc)
      from (
        select coalesce(o.completed_at, o.created_at) as ts,
               jsonb_build_object(
                 'order_id', o.id, 'order_no', o.order_no,
                 'product_name', op.product_name, 'destination', op.destination,
                 'completed_at', o.completed_at,
                 'eligible', r.id is null and private.rv_eligibility(o.id) is null,
                 'reason', case when r.id is not null then 'already_reviewed' else private.rv_eligibility(o.id) end,
                 'review', case when r.id is null then null else jsonb_build_object(
                   'rating', r.rating, 'title', r.title, 'body', r.body, 'anonymous', r.anonymous,
                   'display_name', r.display_name, 'status', r.status, 'rejection_reason', r.rejection_reason,
                   'created_at', r.created_at, 'published_at', r.published_at) end) as j
          from public.orders o
          left join public.reviews r on r.order_id = o.id
          left join lateral private.rv_order_product(o.id) op on true
         where o.customer_id = v_customer
           and o.status::text = 'completed'
           and coalesce(o.completed_at, o.created_at) > now() - interval '365 days'
         order by coalesce(o.completed_at, o.created_at) desc
         limit 20) x), '[]'::jsonb);
end $$;

-- Create (or, while still pending, edit) the review of one of the caller's orders. Always lands as 'pending'.
create or replace function public.submit_review(p_order uuid, p_rating integer, p_title text default null,
                                                p_body text default null, p_anonymous boolean default false,
                                                p_language text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_customer uuid := private.my_customer();
  c record; o record; op record; r public.reviews; v_reason text;
  v_title text := private.rv_clean(p_title, true);
  v_body text := private.rv_clean(p_body, false);
  v_lang text := lower(nullif(btrim(coalesce(p_language, '')), ''));
  v_name text; v_anon boolean := coalesce(p_anonymous, false);
begin
  if v_customer is null then raise exception 'not_signed_in' using errcode = '42501'; end if;
  if p_rating is null or p_rating not between 1 and 5 then raise exception 'invalid_rating' using detail = 'Rating must be 1 to 5 stars.'; end if;
  if char_length(coalesce(v_title, '')) > 80 then raise exception 'title_too_long' using detail = 'Title: max. 80 characters.'; end if;
  if char_length(coalesce(v_body, '')) > 1000 then raise exception 'body_too_long' using detail = 'Review: max. 1000 characters.'; end if;
  if v_lang is not null and v_lang !~ '^[a-z]{2}$' then v_lang := null; end if;

  select id, customer_id into o from public.orders where id = p_order for update;
  if not found or o.customer_id <> v_customer then raise exception 'order_not_found' using errcode = '42501'; end if;

  v_reason := private.rv_eligibility(p_order);
  if v_reason is not null then
    raise exception '%', v_reason using detail = case v_reason
      when 'too_early' then 'You can review this order once your eSIM is installed or 3 days after purchase.'
      when 'order_refunded' then 'Refunded orders cannot be reviewed.'
      else 'This order cannot be reviewed.' end;
  end if;

  select full_name, country_iso2 into c from public.customers where id = v_customer;
  v_name := private.rv_display_name(c.full_name);
  if v_name is null then v_anon := true; end if;
  if v_anon then v_name := 'Anonymous traveler'; end if;

  select * into r from public.reviews where order_id = p_order for update;
  if found then
    if r.status <> 'pending' then
      raise exception 'already_reviewed' using detail = 'This order has already been reviewed.';
    end if;
    update public.reviews
       set rating = p_rating, title = v_title, body = v_body, language = coalesce(v_lang, language),
           anonymous = v_anon, display_name = v_name,
           -- edited text must be checked again; keep requested_at so edits cannot loop the AI (10-min throttle)
           moderation = case when moderation ? 'requested_at'
                             then jsonb_build_object('requested_at', moderation -> 'requested_at') end
     where id = r.id returning * into r;
  else
    select * into op from private.rv_order_product(p_order);
    insert into public.reviews (order_id, customer_id, product_id, destination, rating, title, body, language,
                                display_name, anonymous, country_iso2, status)
    values (p_order, v_customer, op.product_id, op.destination, p_rating, v_title, v_body, v_lang,
            v_name, v_anon, case when upper(c.country_iso2) ~ '^[A-Z]{2}$' then upper(c.country_iso2) end, 'pending')
    returning * into r;
  end if;
  return jsonb_build_object('review_id', r.id, 'status', r.status, 'rating', r.rating,
                            'display_name', r.display_name, 'anonymous', r.anonymous);
end $$;


-- ─────────────────────────────────────────────────────────────────────────────────────
-- 4. PUBLIC RPCs (anon) — published reviews only; no e-mail, no ids, no order numbers.
-- ─────────────────────────────────────────────────────────────────────────────────────
create or replace function public.public_reviews(p_limit integer default 12, p_destination text default null)
returns table (rating smallint, title text, body text, display_name text, anonymous boolean, country_iso2 text,
               destination text, product_name text, language text, verified boolean, reviewed_on date, published_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select r.rating, r.title, r.body, r.display_name, r.anonymous, r.country_iso2,
         r.destination, p.name, r.language, true, r.created_at::date, r.published_at
    from public.reviews r
    left join public.products p on p.id = r.product_id
   where r.status = 'published'
     and (nullif(btrim(p_destination), '') is null or lower(r.destination) = lower(btrim(p_destination)))
   order by r.published_at desc nulls last, r.created_at desc
   limit least(greatest(coalesce(p_limit, 12), 1), 50)
$$;

-- {count, average, distribution:{"1":n..."5":n}} over published reviews (optionally one destination).
create or replace function public.review_stats(p_destination text default null)
returns jsonb language sql stable security definer set search_path = '' as $$
  with r as (
    select rating from public.reviews
     where status = 'published'
       and (nullif(btrim(p_destination), '') is null or lower(destination) = lower(btrim(p_destination)))
  )
  select jsonb_build_object(
    'count', (select count(*) from r),
    'average', (select round(avg(rating)::numeric, 2) from r),
    'distribution', jsonb_build_object(
      '1', (select count(*) from r where rating = 1), '2', (select count(*) from r where rating = 2),
      '3', (select count(*) from r where rating = 3), '4', (select count(*) from r where rating = 4),
      '5', (select count(*) from r where rating = 5)))
$$;


-- ─────────────────────────────────────────────────────────────────────────────────────
-- 5. ADMIN RPCs (permission 'reviews.moderate')
-- ─────────────────────────────────────────────────────────────────────────────────────
-- p_status: 'pending' | 'published' | 'rejected' | null (all). Newest first, max 200.
create or replace function public.admin_list_reviews(p_status text default 'pending')
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.rv_require_moderator();
  if p_status is not null and p_status not in ('pending','published','rejected') then raise exception 'invalid_status'; end if;
  return coalesce((
    select jsonb_agg(x.j order by x.created_at desc) from (
      select r.created_at, jsonb_build_object(
        'id', r.id, 'order_id', r.order_id, 'order_no', o.order_no, 'order_status', o.status::text,
        'customer_email', c.email, 'customer_name', c.full_name, 'display_name', r.display_name,
        'anonymous', r.anonymous, 'country_iso2', r.country_iso2, 'destination', r.destination,
        'product_name', p.name, 'rating', r.rating, 'title', r.title, 'body', r.body, 'language', r.language,
        'status', r.status, 'moderation', r.moderation, 'rejection_reason', r.rejection_reason,
        'eligible_now', private.rv_eligibility(r.order_id) is null,
        'moderated_at', r.moderated_at, 'created_at', r.created_at, 'published_at', r.published_at) as j
        from public.reviews r
        join public.orders o on o.id = r.order_id
        join public.customers c on c.id = r.customer_id
        left join public.products p on p.id = r.product_id
       where p_status is null or r.status = p_status
       order by r.created_at desc
       limit 200) x), '[]'::jsonb);
end $$;

-- Publish / reject / send back to pending. Never edits the customer's text. Logged in agent_actions.
create or replace function public.admin_moderate_review(p_id uuid, p_status text, p_reason text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare r public.reviews; v_reason text := private.rv_clean(p_reason, true);
begin
  perform private.rv_require_moderator();
  if p_status is null or p_status not in ('pending','published','rejected') then raise exception 'invalid_status'; end if;
  if p_status = 'rejected' and char_length(coalesce(v_reason, '')) < 3 then
    raise exception 'reason_required' using detail = 'Give a rejection reason (min. 3 characters).';
  end if;
  select * into r from public.reviews where id = p_id for update;
  if not found then raise exception 'review_not_found'; end if;
  if p_status = 'published' and private.rv_eligibility(r.order_id) = 'order_refunded' then
    raise exception 'order_refunded' using detail = 'The order was refunded; this review cannot be published.';
  end if;

  update public.reviews
     set status = p_status,
         rejection_reason = case when p_status = 'rejected' then left(v_reason, 500) else null end,
         published_at = case when p_status = 'published' then coalesce(r.published_at, now()) else null end,
         moderated_by = auth.uid(), moderated_at = now()
   where id = p_id returning * into r;

  perform private.rv_log('review_moderate',
    jsonb_build_object('review_id', r.id, 'order_id', r.order_id, 'rating', r.rating, 'to', p_status,
                       'ai_suggest', r.moderation ->> 'suggest'),
    coalesce(v_reason, 'review ' || p_status));
  return jsonb_build_object('id', r.id, 'status', r.status, 'published_at', r.published_at,
                            'rejection_reason', r.rejection_reason);
end $$;


-- ─────────────────────────────────────────────────────────────────────────────────────
-- 6. AI MODERATION PLUMBING (edge function review-moderator)
-- ─────────────────────────────────────────────────────────────────────────────────────
-- Called with the END USER's JWT by the edge function: returns the text to check if the caller is
-- (a) the review's author, review pending and not yet checked (once; retry after 10 min if it failed), or
-- (b) a moderator. Marks the request time so the author cannot loop it.
create or replace function public.review_moderation_input(p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare r public.reviews; v_customer uuid;
begin
  if auth.uid() is null then raise exception 'not_signed_in' using errcode = '42501'; end if;
  select * into r from public.reviews where id = p_id for update;
  if not found then raise exception 'review_not_found'; end if;
  v_customer := private.my_customer();
  if v_customer is not null and r.customer_id = v_customer then
    if r.status <> 'pending' or (r.moderation ? 'checked_at')
       or coalesce((r.moderation ->> 'requested_at')::timestamptz, '-infinity') > now() - interval '10 minutes' then
      raise exception 'already_checked' using errcode = '42501';
    end if;
  else
    perform private.rv_require_moderator();
  end if;
  update public.reviews set moderation = coalesce(moderation, '{}'::jsonb) || jsonb_build_object('requested_at', now())
   where id = p_id;
  return jsonb_build_object('id', r.id, 'rating', r.rating, 'title', r.title, 'body', r.body,
                            'language', r.language, 'destination', r.destination);
end $$;

-- Service role only: store AI flags. Never changes status or text (sets language only if unknown).
-- p_suggest: 'approve' | 'reject' | 'manual' (AI unavailable / unsure).
create or replace function public.svc_review_flags(p_id uuid, p_flags jsonb, p_suggest text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare r public.reviews; v_lang text;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_suggest is null or p_suggest not in ('approve','reject','manual') then raise exception 'invalid_suggest'; end if;
  if p_flags is null or jsonb_typeof(p_flags) <> 'object' then raise exception 'invalid_flags'; end if;
  v_lang := lower(p_flags ->> 'language');
  update public.reviews
     set moderation = (coalesce(moderation, '{}'::jsonb) - 'requested_at') || p_flags
                      || jsonb_build_object('suggest', p_suggest, 'checked_at', now()),
         language = coalesce(language, case when v_lang ~ '^[a-z]{2}$' then v_lang end)
   where id = p_id returning * into r;
  if not found then raise exception 'review_not_found'; end if;
  return jsonb_build_object('id', r.id, 'status', r.status, 'suggest', p_suggest);
end $$;


-- ─────────────────────────────────────────────────────────────────────────────────────
-- 7. GRANTS
-- ─────────────────────────────────────────────────────────────────────────────────────
do $grants$
declare f text;
begin
  foreach f in array array[
    'private.rv_require_moderator()', 'private.rv_log(text,jsonb,text)', 'private.rv_clean(text,boolean)',
    'private.rv_display_name(text)', 'private.rv_eligibility(uuid)', 'private.rv_order_product(uuid)',
    'private.rv_touch()'] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
  -- signed-in customers / moderators (identity checked in the first lines)
  foreach f in array array[
    'public.my_reviewable_orders()', 'public.submit_review(uuid,integer,text,text,boolean,text)',
    'public.admin_list_reviews(text)', 'public.admin_moderate_review(uuid,text,text)',
    'public.review_moderation_input(uuid)'] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
  -- anyone: published data only
  foreach f in array array['public.public_reviews(integer,text)', 'public.review_stats(text)'] loop
    execute format('revoke all on function %s from public', f);
    execute format('grant execute on function %s to anon, authenticated', f);
  end loop;
  -- service role only
  execute 'revoke all on function public.svc_review_flags(uuid,jsonb,text) from public, anon, authenticated';
  execute 'grant execute on function public.svc_review_flags(uuid,jsonb,text) to service_role';
end
$grants$;
