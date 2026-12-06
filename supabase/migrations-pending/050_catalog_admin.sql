-- =====================================================================================
-- 050_catalog_admin.sql — eSIM catalogue management for the admin console ("our headquarters"):
-- add / edit / archive plans, price editing with history, destinations & regions, catalogue images.
-- Owner: catalog-supply (console screens /catalog and /destinations). Docs: docs/admin-catalog.md
-- PENDING: orchestrator applies with apply_migration AFTER 030_admin_rbac.sql.
-- Idempotent: safe to re-run. NO drop / delete / truncate: removing a plan = archiving it.
-- Test: supabase/tests/050_catalog_admin_test.sql ("CATALOG TESTS PASSED").
-- =====================================================================================
--
-- WRITTEN WITHOUT DATABASE ACCESS — ASSUMPTIONS ABOUT THE LIVE SCHEMA (verify before applying)
--  A1  public.products: id uuid PK, supplier_id uuid -> suppliers(id), name text,
--      coverage 'country'|'region'|'global' (enum coverage_type OR text), countries ISO-3166 alpha-2 array
--      (char(2)[] OR text[]), data_mb integer (null = unlimited), validity_days integer,
--      retail_price_usd numeric (nullable), cost_usd numeric, is_active boolean.
--      Section 0 aborts when one of these is missing. Values are written through
--      jsonb_populate_record(null::public.products, …), so the functions do not depend on the exact types.
--  A2  SKU column: the brief says "sku", scripts/build_import.py says "supplier_sku". Both work:
--      private.cat_sku_col() looks the column up at run time ("sku" wins when both exist; supplier_sku is
--      then exposed as a second field). If neither exists, "sku text" is added.
--  A3  Optional columns destination text, network_speed text, fair_use_gb numeric, cost_is_estimate boolean
--      are added when missing (nullable / default false) so the code can rely on them.
--  A4  View public.catalogue: columns 1-8 are id, name, coverage, countries, data_mb, validity_days,
--      network_speed, retail_price_usd (supabase/migrations/003). Section 8 aborts if not. The stored
--      definition (WHERE clause, security_invoker option, grants) is kept; the new columns are appended to it.
--  A5  030_admin_rbac.sql is live: private.require_perm(text), private.require_any_perm(text[]),
--      private.admin_has(text), private.admin_log(text, jsonb, text, uuid).
--      Permissions used: catalog.view, catalog.edit, pricing.edit (no new permission keys).
--  A6  public.suppliers(id uuid, …): only id is required; code / name / status are read through to_jsonb().
--  A7  Supabase Storage: storage.buckets(id, name, public [, file_size_limit, allowed_mime_types]) and
--      storage.objects(bucket_id, name) with RLS enabled; the migration role may insert a bucket and create
--      policies on storage.objects.
--  A8  Role "authenticated" may call functions of schema private from RLS policies (the existing policies
--      with private.is_platform_admin() need the same). If it has no USAGE on schema private, section 9
--      puts the policy helper into schema public instead and says so in a NOTICE.
--  A9  auth.uid() exists; gen_random_uuid() is available (pg 13+); views support security_invoker (pg 15+).
--
-- WHAT CHANGES FOR EXISTING CODE
--  * public.products: 12 new columns (section 1) and two triggers (section 7):
--      products_catalog_biu (BEFORE INSERT/UPDATE)  plan_type always follows coverage; default region_key;
--        an archived plan can never be active ("archive wins" — also against a later import); updated_at/by.
--      products_catalog_price_audit (AFTER INSERT/UPDATE)  every change of retail_price_usd / cost_usd, by
--        whatever code path (console, import, SQL), is written to public.price_history.
--  * View public.catalogue: 7 columns appended at the END (plan_type, region_key, image_url, is_featured,
--    sort_order, description, network_types). `select *` callers receive more fields; nothing else changes.
--    With security_invoker = true the API roles that can read the view get column SELECT on those 7 columns.
--  * New public read models (anon + authenticated): destinations_public, regions_public.
--  * New tables: regions, destinations (public rows readable, writes only through RPC), price_history (RPC only).
--  * Storage bucket "catalog-images": public read through the bucket's public URL; uploads only for admins
--    with catalog.edit.
--
-- DESIGN DECISIONS
--  * coverage stays the source of truth; plan_type mirrors it (country=local, region=regional, global=global).
--  * Link product -> destination (no extra column): local = destinations.iso2 = products.countries[1];
--    regional / global = same plan_type + region_key. One regional destination per region.
--  * destinations is seeded with EVERY ISO country (names in en/tr/de/es/ru/ar, home region) so that a plan for
--    a new country finds its destination; destinations_public only lists destinations with at least one active plan.
--    Regional / global destinations are seeded from the products that exist. English names follow the
--    storefront (web/lib/countries.js); other languages are CLDR names (Intl.DisplayNames).
--  * Home region of a country is a storefront grouping, editable in the console. Defaults: continents, with
--    MENA = Middle East + North Africa, Central America under north_america (as the supplier's bundle),
--    Turkey / Cyprus / Caucasus under europe. balkans, gcc, central_asia, latin_america are regional-plan keys.
--  * "Margin" everywhere = gross margin on the sale price: (retail - cost) / retail. Bulk mode 'margin' sets
--    retail = cost / (1 - margin%/100). Low-margin warning (owner rule): retail < cost * 1.2.
--  * Storage: NO public SELECT policy on storage.objects for the bucket. A public bucket serves files through
--    /storage/v1/object/public/… without any policy; a broad SELECT policy would only let anyone LIST the
--    bucket (Supabase advisor: "public bucket allows listing"). Admins with catalog.edit can select/list.
--  * No DELETE policy / RPC anywhere: images stay in the bucket, plans / destinations / regions are archived
--    or deactivated.
-- =====================================================================================


-- ─────────────────────────────────────────────────────────────────────────────────────
-- 0. PREFLIGHT
-- ─────────────────────────────────────────────────────────────────────────────────────
do $pre$
declare v_missing text;
begin
  if to_regclass('public.products') is null then raise exception '050 preflight: public.products missing'; end if;
  select string_agg(c, ', ') into v_missing
    from unnest(array['id','supplier_id','name','coverage','countries','data_mb','validity_days',
                      'retail_price_usd','cost_usd','is_active']) c
   where not exists (select 1 from information_schema.columns
                      where table_schema = 'public' and table_name = 'products' and column_name = c);
  if v_missing is not null then raise exception '050 preflight: public.products lacks column(s): %', v_missing; end if;
  if (select data_type from information_schema.columns
       where table_schema = 'public' and table_name = 'products' and column_name = 'id') <> 'uuid' then
    raise exception '050 preflight: products.id is not uuid';
  end if;
  if (select data_type from information_schema.columns
       where table_schema = 'public' and table_name = 'products' and column_name = 'countries') <> 'ARRAY' then
    raise exception '050 preflight: products.countries is not an array';
  end if;
  if to_regclass('public.suppliers') is null
     or not exists (select 1 from information_schema.columns
                     where table_schema = 'public' and table_name = 'suppliers' and column_name = 'id') then
    raise exception '050 preflight: public.suppliers(id) missing';
  end if;
  if to_regclass('public.catalogue') is null
     or (select relkind from pg_class where oid = 'public.catalogue'::regclass) <> 'v' then
    raise exception '050 preflight: view public.catalogue missing';
  end if;
  if to_regprocedure('private.require_perm(text)') is null or to_regprocedure('private.require_any_perm(text[])') is null
     or to_regprocedure('private.admin_has(text)') is null
     or to_regprocedure('private.admin_log(text,jsonb,text,uuid)') is null then
    raise exception '050 preflight: RBAC helpers missing — apply 030_admin_rbac.sql first';
  end if;
  if to_regclass('public.admin_permissions') is not null
     and (select count(*) from public.admin_permissions where key in ('catalog.view','catalog.edit','pricing.edit')) < 3 then
    raise exception '050 preflight: permissions catalog.view / catalog.edit / pricing.edit missing in admin_permissions';
  end if;
  if to_regclass('storage.buckets') is null or to_regclass('storage.objects') is null then
    raise exception '050 preflight: storage.buckets / storage.objects missing';
  end if;
  if to_regprocedure('auth.uid()') is null then raise exception '050 preflight: auth.uid() missing'; end if;
end
$pre$;


-- ─────────────────────────────────────────────────────────────────────────────────────
-- 1. PRODUCT COLUMNS (only added when missing)
-- ─────────────────────────────────────────────────────────────────────────────────────
-- A2: SKU column. Nothing happens when sku or supplier_sku already exists.
do $sku$
begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'products'
                  and column_name in ('sku', 'supplier_sku')) then
    alter table public.products add column sku text;
    raise notice '050: products had neither sku nor supplier_sku — column sku added';
  end if;
end
$sku$;

-- A3: optional base columns the brief lists as existing.
alter table public.products add column if not exists destination      text;
alter table public.products add column if not exists network_speed    text;
alter table public.products add column if not exists fair_use_gb      numeric;
alter table public.products add column if not exists cost_is_estimate boolean not null default false;

-- new catalogue-management columns
alter table public.products add column if not exists plan_type     text;
alter table public.products add column if not exists region_key    text;
alter table public.products add column if not exists image_url     text;
alter table public.products add column if not exists description   jsonb   not null default '{}'::jsonb;
alter table public.products add column if not exists tags          text[]  not null default '{}';
alter table public.products add column if not exists is_featured   boolean not null default false;
alter table public.products add column if not exists sort_order    integer not null default 100;
alter table public.products add column if not exists network_types text[]  not null default '{}';
alter table public.products add column if not exists speed_note    text;
alter table public.products add column if not exists archived_at   timestamptz;
alter table public.products add column if not exists updated_at    timestamptz;
alter table public.products add column if not exists updated_by    uuid;

comment on column public.products.plan_type     is 'local | regional | global. Mirrors coverage (country/region/global); kept in sync by trigger products_catalog_biu.';
comment on column public.products.region_key    is 'regions.key. Regional/global plan: the region it covers. Local plan: storefront grouping (home region of the country).';
comment on column public.products.image_url     is 'Plan image (public URL in storage bucket catalog-images).';
comment on column public.products.description   is 'Customer-facing description per language: {"tr": "...", "en": "..."}.';
comment on column public.products.tags          is 'Free labels for search / merchandising (lower case).';
comment on column public.products.is_featured   is 'Highlighted on the storefront.';
comment on column public.products.sort_order    is 'Storefront order inside a destination (ascending).';
comment on column public.products.network_types is 'Subset of {2G,3G,4G,LTE,5G}.';
comment on column public.products.speed_note    is 'Free text about speed / throttling shown next to the plan.';
comment on column public.products.archived_at   is 'Not null = archived (removed from the catalogue). An archived plan is never active.';
comment on column public.products.updated_by    is 'auth.uid() of the last change; null = changed by a service / SQL.';


-- ─────────────────────────────────────────────────────────────────────────────────────
-- 2. TABLES: regions, destinations, price_history
-- ─────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.regions (
  key         text primary key check (key ~ '^[a-z][a-z0-9_]{1,39}$'),
  names       jsonb   not null default '{}'::jsonb check (jsonb_typeof(names) = 'object'),
  sort        integer not null default 100,
  icon        text check (icon is null or char_length(icon) <= 600),
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  updated_by  uuid
);
comment on table public.regions is 'Storefront regions (Europe, Asia, …). names = {"tr": "...", "en": "..."}; icon = icon name or https image URL. Written only through admin_region_upsert.';

create table if not exists public.destinations (
  slug            text primary key check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 64),
  iso2            text check (iso2 is null or iso2 ~ '^[A-Z]{2}$'),
  display_names   jsonb   not null default '{}'::jsonb check (jsonb_typeof(display_names) = 'object'),
  region_key      text references public.regions(key) on update cascade,
  plan_type       text    not null default 'local' check (plan_type in ('local', 'regional', 'global')),
  hero_image_url  text,
  card_image_url  text,
  description     jsonb   not null default '{}'::jsonb check (jsonb_typeof(description) = 'object'),
  is_popular      boolean not null default false,
  sort_order      integer not null default 100,
  seo             jsonb   not null default '{}'::jsonb check (jsonb_typeof(seo) = 'object'),
  is_active       boolean not null default true,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  updated_by      uuid,
  constraint destinations_local_needs_iso2    check (plan_type <> 'local' or iso2 is not null),
  constraint destinations_region_needs_key    check (plan_type = 'local' or (region_key is not null and iso2 is null))
);
-- one local destination per country, one regional / global destination per region
create unique index if not exists destinations_local_iso2_uniq on public.destinations (iso2) where plan_type = 'local';
create unique index if not exists destinations_region_uniq on public.destinations (plan_type, region_key) where plan_type <> 'local';
create index if not exists destinations_region_idx on public.destinations (region_key);
comment on table public.destinations is 'Destination master data for the storefront (names per language, images, SEO). local: iso2 = products.countries[1]; regional/global: plan_type + region_key. Written only through admin_destination_upsert.';
comment on column public.destinations.seo is '{"title": {"tr": "...", "en": "..."}, "description": {"tr": "...", "en": "..."}}';

create table if not exists public.price_history (
  id              bigint generated always as identity primary key,
  product_id      uuid not null references public.products(id) on delete cascade,
  old_retail_usd  numeric,
  new_retail_usd  numeric,
  old_cost_usd    numeric,
  new_cost_usd    numeric,
  changed_by      uuid,              -- auth.uid(); null = service / SQL
  reason          text,
  source          text,              -- admin_product_upsert | admin_product_bulk_price | insert | update (other code paths)
  changed_at      timestamptz not null default now()
);
create index if not exists price_history_product_idx on public.price_history (product_id, changed_at desc, id desc);
comment on table public.price_history is 'Every change of products.retail_price_usd / cost_usd (trigger products_catalog_price_audit). Read through admin_price_history.';

-- products.region_key -> regions, plan_type values
do $fk$
begin
  if not exists (select 1 from pg_constraint where conname = 'products_region_key_fkey' and conrelid = 'public.products'::regclass) then
    alter table public.products add constraint products_region_key_fkey
      foreign key (region_key) references public.regions(key) on update cascade;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'products_plan_type_chk' and conrelid = 'public.products'::regclass) then
    alter table public.products add constraint products_plan_type_chk
      check (plan_type is null or plan_type in ('local', 'regional', 'global'));
  end if;
end
$fk$;
create index if not exists products_region_key_idx on public.products (region_key);
create index if not exists products_archived_idx on public.products (archived_at) where archived_at is not null;

-- access: RLS on. price_history = RPC only. regions / destinations: active rows readable (public data),
-- writes only through the admin RPCs (security definer).
alter table public.regions       enable row level security;
alter table public.destinations  enable row level security;
alter table public.price_history enable row level security;
revoke all on public.regions, public.destinations, public.price_history from public, anon, authenticated;
grant all on public.regions, public.destinations, public.price_history to service_role;
grant select (key, names, sort, icon, is_active) on public.regions to anon, authenticated;
grant select (slug, iso2, display_names, region_key, plan_type, hero_image_url, card_image_url, description,
              is_popular, sort_order, seo, is_active) on public.destinations to anon, authenticated;
do $pol$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'regions' and policyname = 'regions_public_read') then
    create policy regions_public_read on public.regions for select to anon, authenticated using (is_active);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'destinations' and policyname = 'destinations_public_read') then
    create policy destinations_public_read on public.destinations for select to anon, authenticated using (is_active);
  end if;
end
$pol$;


-- ─────────────────────────────────────────────────────────────────────────────────────
-- 3. HELPERS (schema private; not callable through the API)
-- ─────────────────────────────────────────────────────────────────────────────────────
-- "Côte d'Ivoire" -> "cote-divoire", "Bosnia & Herzegovina" -> "bosnia-and-herzegovina"; null when nothing is left.
create or replace function private.cat_slug(p_text text)
returns text language sql immutable set search_path = '' as $$
  select nullif(btrim(regexp_replace(
           replace(regexp_replace(lower(translate(coalesce(p_text, ''),
             'ÇĞİÖŞÜçğıöşüÂÀÁÄÃÅâàáäãåāÈÉÊËèéêëēÌÍÎÏìíîïīÑñÒÓÔÕØòóôõøōÙÚÛùúûūÝýÿŽžŠšĐđĆćČčŁłŃńßÆæŒœ',
             'cgiosucgiosuaaaaaaaaaaaaaeeeeeeeeeiiiiiiiiinnooooooooooouuuuuuuyyyzzssddccccllnnsaaoo')),
             '[''’`´.]', '', 'g'), '&', ' and '),
           '[^a-z0-9]+', '-', 'g'), '-'), '')
$$;

create or replace function private.cat_plan_type(p_coverage text)
returns text language sql immutable set search_path = '' as $$
  select case lower(p_coverage) when 'country' then 'local' when 'region' then 'regional' when 'global' then 'global' end
$$;

-- Destination label of a plan: products.destination, else the part of the name before " · "
-- ("Turkey · 5 GB · 30 days" -> "Turkey"; legacy "Turkey 3 GB / 30 gün" -> "Turkey").
create or replace function private.cat_label(p_destination text, p_name text)
returns text language sql immutable set search_path = '' as $$
  select coalesce(
    nullif(btrim(p_destination), ''),
    nullif(btrim(regexp_replace(split_part(coalesce(p_name, ''), '·', 1),
                                '\s+(\d+(\.\d+)?\s*(GB|MB)|Unlimited)\M.*$', '', 'i')), ''))
$$;

-- Supplier's regional label -> seeded region key ("Balkans 5 Countries" -> balkans, "Global One" -> global).
-- null = no seeded region matches.
create or replace function private.cat_region_of_label(p_label text)
returns text language sql immutable set search_path = '' as $$
  select case
    when s.l is null then null
    when s.l ~ '(^|-)(global|world|worldwide)(-|$)' then 'global'
    when s.l ~ 'middle-east|north-africa|(^|-)mena(-|$)' then 'mena'
    when s.l ~ '(^|-)(gcc|gulf)(-|$)' then 'gcc'
    when s.l ~ 'central-asia' then 'central_asia'
    when s.l ~ 'balkan' then 'balkans'
    when s.l ~ 'latin-america|(^|-)latam(-|$)' then 'latin_america'
    when s.l ~ 'north-america' then 'north_america'
    when s.l ~ 'south-america' then 'south_america'
    when s.l ~ 'caribbean' then 'caribbean'
    when s.l ~ 'oceania|pacific' then 'oceania'
    when s.l ~ '(^|-)(europe|eu|avrupa)(-|$)' then 'europe'
    when s.l ~ '(^|-)(asia|asya)(-|$)' then 'asia'
    when s.l ~ '(^|-)(africa|afrika)(-|$)' then 'africa'
    else null end
  from (select private.cat_slug(p_label) as l) s
$$;

-- Owner rule: warn when the sale price is below cost + 20 %.
create or replace function private.cat_low_margin(p_retail numeric, p_cost numeric)
returns boolean language sql immutable set search_path = '' as $$
  select p_retail is not null and p_cost is not null and p_cost > 0 and p_retail < p_cost * 1.2
$$;

-- Name of the SKU column of public.products (A2).
create or replace function private.cat_sku_col()
returns text language sql stable security definer set search_path = '' as $$
  select a.attname::text from pg_catalog.pg_attribute a
   where a.attrelid = 'public.products'::regclass and a.attnum > 0 and not a.attisdropped
     and a.attname in ('sku', 'supplier_sku')
   order by case a.attname when 'sku' then 0 else 1 end
   limit 1
$$;

create or replace function private.cat_has_col(p_column text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from pg_catalog.pg_attribute a
                  where a.attrelid = 'public.products'::regclass and a.attnum > 0 and not a.attisdropped
                    and a.attname = p_column)
$$;

-- ── input parsing (raise short error codes; the console translates them) ─────────────
create or replace function private.cat_uuid(p_text text, p_field text)
returns uuid language plpgsql immutable set search_path = '' as $$
begin
  if nullif(btrim(p_text), '') is null then return null; end if;
  if btrim(p_text) !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    raise exception 'invalid_id' using detail = format('%s is not a valid id.', p_field);
  end if;
  return btrim(p_text)::uuid;
end $$;

-- JSON number or numeric string ("12.5", "12,5"); null / '' -> null.
create or replace function private.cat_num(p jsonb, p_key text)
returns numeric language plpgsql immutable set search_path = '' as $$
declare t text := replace(nullif(btrim(p ->> p_key), ''), ',', '.');
begin
  if t is null then return null; end if;
  if t !~ '^-?[0-9]{1,12}(\.[0-9]{1,8})?$' then
    raise exception 'invalid_number' using detail = format('%s: "%s" is not a number.', p_key, p ->> p_key);
  end if;
  return t::numeric;
end $$;

create or replace function private.cat_int(p jsonb, p_key text)
returns integer language plpgsql immutable set search_path = '' as $$
declare n numeric := private.cat_num(p, p_key);
begin
  if n is null then return null; end if;
  if n <> trunc(n) or abs(n) > 2000000000 then
    raise exception 'invalid_number' using detail = format('%s must be a whole number.', p_key);
  end if;
  return n::integer;
end $$;

create or replace function private.cat_bool(p jsonb, p_key text)
returns boolean language plpgsql immutable set search_path = '' as $$
declare t text := lower(nullif(btrim(p ->> p_key), ''));
begin
  if t is null then return null; end if;
  if t not in ('true', 'false') then
    raise exception 'invalid_boolean' using detail = format('%s must be true or false.', p_key);
  end if;
  return t = 'true';
end $$;

-- One line of text: control characters removed, whitespace collapsed; '' -> null; length checked.
create or replace function private.cat_text(p jsonb, p_key text, p_max integer)
returns text language plpgsql immutable set search_path = '' as $$
declare t text;
begin
  if p -> p_key is null or jsonb_typeof(p -> p_key) = 'null' then return null; end if;
  if jsonb_typeof(p -> p_key) not in ('string', 'number') then
    raise exception 'invalid_text' using detail = format('%s must be text.', p_key);
  end if;
  t := nullif(btrim(regexp_replace(regexp_replace(p ->> p_key, '[\x01-\x1F\x7F]', ' ', 'g'), '\s+', ' ', 'g')), '');
  if char_length(t) > p_max then
    raise exception 'text_too_long' using detail = format('%s: max. %s characters.', p_key, p_max);
  end if;
  return t;
end $$;

-- https URL (catalogue images); '' -> null.
create or replace function private.cat_url(p jsonb, p_key text)
returns text language plpgsql immutable set search_path = '' as $$
declare t text := nullif(btrim(p ->> p_key), '');
begin
  if t is null then return null; end if;
  if char_length(t) > 600 or t !~ '^https://[A-Za-z0-9.-]+(:[0-9]{2,5})?/[^[:space:]"''<>\\]*$' then
    raise exception 'invalid_url' using detail = format('%s must be an https:// URL (max. 600 characters).', p_key);
  end if;
  return t;
end $$;

-- Text per language: {"tr": "...", "en": "..."}. Keys = 2-letter codes, empty values dropped, length checked.
create or replace function private.cat_i18n(p jsonb, p_field text, p_max integer)
returns jsonb language plpgsql immutable set search_path = '' as $$
declare k text; v jsonb; t text; v_out jsonb := '{}'::jsonb;
begin
  if p is null or jsonb_typeof(p) = 'null' then return v_out; end if;
  if jsonb_typeof(p) <> 'object' then
    raise exception 'invalid_translations' using detail = format('%s must be an object keyed by language, e.g. {"tr": "…", "en": "…"}.', p_field);
  end if;
  for k, v in select e.key, e.value from jsonb_each(p) e loop
    if k !~ '^[a-z]{2}$' then
      raise exception 'invalid_language' using detail = format('%s: "%s" is not a 2-letter language code.', p_field, left(k, 20));
    end if;
    if jsonb_typeof(v) = 'null' then continue; end if;
    if jsonb_typeof(v) <> 'string' then
      raise exception 'invalid_translations' using detail = format('%s (%s) must be text.', p_field, k);
    end if;
    t := btrim(regexp_replace(replace(v #>> '{}', E'\r', ''), '[\x01-\x09\x0B-\x1F\x7F]', ' ', 'g'));
    if t = '' then continue; end if;
    if char_length(t) > p_max then
      raise exception 'text_too_long' using detail = format('%s (%s): max. %s characters.', p_field, k, p_max);
    end if;
    v_out := v_out || jsonb_build_object(k, t);
  end loop;
  return v_out;
end $$;

-- ISO-3166 alpha-2 list from a JSON array (or "TR,GR"): upper case, distinct, sorted.
create or replace function private.cat_countries(p jsonb)
returns text[] language plpgsql immutable set search_path = '' as $$
declare v_arr text[]; v_bad text;
begin
  if p is null or jsonb_typeof(p) = 'null' then return '{}'; end if;
  if jsonb_typeof(p) = 'array' then
    select array_agg(distinct upper(btrim(x)) order by upper(btrim(x))) into v_arr
      from jsonb_array_elements_text(p) x where btrim(coalesce(x, '')) <> '';
  elsif jsonb_typeof(p) = 'string' then
    select array_agg(distinct upper(btrim(x)) order by upper(btrim(x))) into v_arr
      from regexp_split_to_table(p #>> '{}', '[,;[:space:]]+') x where btrim(x) <> '';
  else
    raise exception 'invalid_countries' using detail = 'countries must be an array of ISO country codes.';
  end if;
  v_arr := coalesce(v_arr, '{}');
  select x into v_bad from unnest(v_arr) x where x !~ '^[A-Z]{2}$' limit 1;
  if v_bad is not null then
    raise exception 'invalid_countries' using detail = format('"%s" is not a 2-letter ISO country code.', left(v_bad, 20));
  end if;
  if cardinality(v_arr) > 260 then raise exception 'invalid_countries' using detail = 'Too many countries.'; end if;
  return v_arr;
end $$;

-- Free tags: lower case, distinct, max. 15 of max. 30 characters.
create or replace function private.cat_tags(p jsonb)
returns text[] language plpgsql immutable set search_path = '' as $$
declare v_arr text[]; v_bad text;
begin
  if p is null or jsonb_typeof(p) = 'null' then return '{}'; end if;
  if jsonb_typeof(p) = 'array' then
    select array_agg(distinct t order by t) into v_arr
      from (select lower(btrim(regexp_replace(x, '\s+', ' ', 'g'))) as t from jsonb_array_elements_text(p) x) q where t <> '';
  elsif jsonb_typeof(p) = 'string' then
    select array_agg(distinct t order by t) into v_arr
      from (select lower(btrim(regexp_replace(x, '\s+', ' ', 'g'))) as t from regexp_split_to_table(p #>> '{}', '[,;]') x) q where t <> '';
  else
    raise exception 'invalid_tags' using detail = 'tags must be an array of short texts.';
  end if;
  v_arr := coalesce(v_arr, '{}');
  select x into v_bad from unnest(v_arr) x where char_length(x) > 30 or x ~ '[\x01-\x1F\x7F<>"]' limit 1;
  if v_bad is not null then raise exception 'invalid_tags' using detail = format('Tag "%s": max. 30 characters, no special characters.', left(v_bad, 30)); end if;
  if cardinality(v_arr) > 15 then raise exception 'invalid_tags' using detail = 'Max. 15 tags.'; end if;
  return v_arr;
end $$;

-- Network generations in a fixed order; unknown values are rejected.
create or replace function private.cat_network_types(p jsonb)
returns text[] language plpgsql immutable set search_path = '' as $$
declare v_in text[]; v_bad text; v_out text[];
begin
  if p is null or jsonb_typeof(p) = 'null' then return '{}'; end if;
  if jsonb_typeof(p) = 'array' then
    select array_agg(upper(btrim(x))) into v_in from jsonb_array_elements_text(p) x where btrim(coalesce(x, '')) <> '';
  elsif jsonb_typeof(p) = 'string' then
    select array_agg(upper(btrim(x))) into v_in from regexp_split_to_table(p #>> '{}', '[,;/[:space:]]+') x where btrim(x) <> '';
  else
    raise exception 'invalid_network_types' using detail = 'network_types must be an array out of 2G, 3G, 4G, LTE, 5G.';
  end if;
  select x into v_bad from unnest(coalesce(v_in, '{}')) x where x not in ('2G', '3G', '4G', 'LTE', '5G') limit 1;
  if v_bad is not null then
    raise exception 'invalid_network_types' using detail = format('"%s" is not one of 2G, 3G, 4G, LTE, 5G.', left(v_bad, 20));
  end if;
  select coalesce(array_agg(t order by o), '{}') into v_out
    from unnest(array['2G', '3G', '4G', 'LTE', '5G']) with ordinality u(t, o) where t = any (coalesce(v_in, '{}'));
  return v_out;
end $$;

-- SEO block of a destination: {"title": {lang: text}, "description": {lang: text}}.
create or replace function private.cat_seo(p jsonb)
returns jsonb language plpgsql immutable set search_path = '' as $$
declare v_title jsonb; v_desc jsonb; v_out jsonb := '{}'::jsonb; k text;
begin
  if p is null or jsonb_typeof(p) = 'null' then return v_out; end if;
  if jsonb_typeof(p) <> 'object' then raise exception 'invalid_seo' using detail = 'seo must be an object with title and description.'; end if;
  select e.key into k from jsonb_each(p) e where e.key not in ('title', 'description') limit 1;
  if k is not null then raise exception 'invalid_seo' using detail = format('Unknown seo field "%s" (allowed: title, description).', left(k, 30)); end if;
  v_title := private.cat_i18n(p -> 'title', 'seo.title', 120);
  v_desc  := private.cat_i18n(p -> 'description', 'seo.description', 320);
  if v_title <> '{}'::jsonb then v_out := v_out || jsonb_build_object('title', v_title); end if;
  if v_desc  <> '{}'::jsonb then v_out := v_out || jsonb_build_object('description', v_desc); end if;
  return v_out;
end $$;

-- One catalogue row for the console. Cost, estimate flag and margins only with pricing.edit (p_pricing).
-- Whitelist: columns of products that are not listed here never leave the database.
create or replace function private.cat_product_json(p public.products, p_pricing boolean)
returns jsonb language sql stable security definer set search_path = '' as $$
  select (select coalesce(jsonb_object_agg(k, x.j -> k), '{}'::jsonb)
            from unnest(array['id', 'supplier_id', 'name', 'destination', 'coverage', 'plan_type', 'region_key', 'countries',
                              'data_mb', 'validity_days', 'network_speed', 'network_types', 'speed_note', 'fair_use_gb',
                              'retail_price_usd', 'is_active', 'is_featured', 'sort_order', 'image_url', 'description',
                              'tags', 'archived_at', 'updated_at', 'created_at']) k
           where x.j ? k)
      || jsonb_build_object(
           'sku', x.j -> private.cat_sku_col(),
           'supplier_code', (select to_jsonb(s) ->> 'code' from public.suppliers s where s.id = p.supplier_id),
           'supplier_name', (select to_jsonb(s) ->> 'name' from public.suppliers s where s.id = p.supplier_id),
           'updated_by_email', (select u.email from auth.users u where u.id = p.updated_by),
           'status', case when p.archived_at is not null then 'archived' when p.is_active then 'active' else 'inactive' end)
      || case when private.cat_sku_col() = 'sku' and x.j ? 'supplier_sku'
              then jsonb_build_object('supplier_sku', x.j -> 'supplier_sku') else '{}'::jsonb end
      || case when coalesce(p_pricing, false) then jsonb_build_object(
           'cost_usd', p.cost_usd,
           'cost_is_estimate', coalesce(p.cost_is_estimate, false),
           'margin_usd', round(p.retail_price_usd - p.cost_usd, 2),
           'margin_pct', case when p.retail_price_usd > 0 then round(100 * (p.retail_price_usd - p.cost_usd) / p.retail_price_usd, 1) end,
           'markup_pct', case when p.cost_usd > 0 then round(100 * (p.retail_price_usd - p.cost_usd) / p.cost_usd, 1) end,
           'low_margin', private.cat_low_margin(p.retail_price_usd, p.cost_usd),
           'below_cost', coalesce(p.retail_price_usd < p.cost_usd and p.cost_usd > 0, false))
         else '{}'::jsonb end
    from (select to_jsonb(p) as j) x
$$;

-- Makes sure a plan has its destination row (new country outside the seed, new region).
create or replace function private.cat_ensure_destination(p_plan_type text, p_iso2 text, p_region text, p_label text)
returns text language plpgsql security definer set search_path = '' as $$
declare v_slug text;
begin
  if p_plan_type = 'local' then
    if p_iso2 is null or p_iso2 !~ '^[A-Z]{2}$' then return null; end if;
    select d.slug into v_slug from public.destinations d where d.plan_type = 'local' and d.iso2 = p_iso2;
    if found then return v_slug; end if;
    v_slug := left(coalesce(private.cat_slug(p_label), lower(p_iso2)), 60);
    if exists (select 1 from public.destinations d where d.slug = v_slug) then v_slug := left(v_slug, 57) || '-' || lower(p_iso2); end if;
    insert into public.destinations (slug, iso2, display_names, region_key, plan_type, updated_by)
    values (v_slug, p_iso2, jsonb_build_object('en', coalesce(nullif(btrim(p_label), ''), p_iso2)),
            (select r.key from public.regions r where r.key = p_region), 'local', auth.uid())
    on conflict do nothing;
    return v_slug;
  elsif p_plan_type in ('regional', 'global') then
    if p_region is null or not exists (select 1 from public.regions r where r.key = p_region) then return null; end if;
    select d.slug into v_slug from public.destinations d where d.plan_type = p_plan_type and d.region_key = p_region;
    if found then return v_slug; end if;
    v_slug := replace(p_region, '_', '-');
    if exists (select 1 from public.destinations d where d.slug = v_slug) then v_slug := v_slug || '-' || p_plan_type; end if;
    insert into public.destinations (slug, display_names, region_key, plan_type, sort_order, updated_by)
    select v_slug, case when r.names = '{}'::jsonb then jsonb_build_object('en', initcap(replace(r.key, '_', ' '))) else r.names end,
           r.key, p_plan_type, r.sort, auth.uid()
      from public.regions r where r.key = p_region
    on conflict do nothing;
    return v_slug;
  end if;
  return null;
end $$;


-- ─────────────────────────────────────────────────────────────────────────────────────
-- 4. SEED: regions (insert once; later edits in the console are kept)
-- ─────────────────────────────────────────────────────────────────────────────────────
insert into public.regions (key, names, sort, icon) values
  ('europe',        '{"tr":"Avrupa","en":"Europe","de":"Europa","es":"Europa","ru":"Европа","ar":"أوروبا"}', 10, 'globe-europe'),
  ('asia',          '{"tr":"Asya","en":"Asia","de":"Asien","es":"Asia","ru":"Азия","ar":"آسيا"}', 20, 'globe-asia'),
  ('mena',          '{"tr":"Orta Doğu ve Kuzey Afrika","en":"Middle East & North Africa","de":"Naher Osten und Nordafrika","es":"Oriente Medio y Norte de África","ru":"Ближний Восток и Северная Африка","ar":"الشرق الأوسط وشمال أفريقيا"}', 30, 'globe-mena'),
  ('balkans',       '{"tr":"Balkanlar","en":"Balkans","de":"Balkan","es":"Balcanes","ru":"Балканы","ar":"البلقان"}', 40, 'globe-europe'),
  ('africa',        '{"tr":"Afrika","en":"Africa","de":"Afrika","es":"África","ru":"Африка","ar":"أفريقيا"}', 50, 'globe-africa'),
  ('latin_america', '{"tr":"Latin Amerika","en":"Latin America","de":"Lateinamerika","es":"América Latina","ru":"Латинская Америка","ar":"أمريكا اللاتينية"}', 60, 'globe-americas'),
  ('north_america', '{"tr":"Kuzey Amerika","en":"North America","de":"Nordamerika","es":"América del Norte","ru":"Северная Америка","ar":"أمريكا الشمالية"}', 70, 'globe-americas'),
  ('south_america', '{"tr":"Güney Amerika","en":"South America","de":"Südamerika","es":"América del Sur","ru":"Южная Америка","ar":"أمريكا الجنوبية"}', 80, 'globe-americas'),
  ('caribbean',     '{"tr":"Karayipler","en":"Caribbean","de":"Karibik","es":"Caribe","ru":"Карибский бассейн","ar":"الكاريبي"}', 90, 'globe-americas'),
  ('oceania',       '{"tr":"Okyanusya","en":"Oceania","de":"Ozeanien","es":"Oceanía","ru":"Океания","ar":"أوقيانوسيا"}', 100, 'globe-oceania'),
  ('gcc',           '{"tr":"Körfez Ülkeleri","en":"Gulf Countries (GCC)","de":"Golfstaaten","es":"Países del Golfo","ru":"Страны Персидского залива","ar":"دول الخليج العربي"}', 110, 'globe-mena'),
  ('central_asia',  '{"tr":"Orta Asya","en":"Central Asia","de":"Zentralasien","es":"Asia Central","ru":"Центральная Азия","ar":"آسيا الوسطى"}', 120, 'globe-asia'),
  ('global',        '{"tr":"Global","en":"Global","de":"Weltweit","es":"Global","ru":"Весь мир","ar":"عالمي"}', 130, 'globe')
on conflict (key) do nothing;


-- ─────────────────────────────────────────────────────────────────────────────────────
-- 5. BACKFILL products (before the triggers exist: existing rows keep updated_at = null)
-- ─────────────────────────────────────────────────────────────────────────────────────
update public.products p
   set plan_type = private.cat_plan_type(p.coverage::text)
 where p.plan_type is distinct from private.cat_plan_type(p.coverage::text)
   and private.cat_plan_type(p.coverage::text) is not null;

-- '4G/5G' -> {4G,5G}
update public.products p
   set network_types = (select coalesce(array_agg(u.t order by u.o), '{}')
                          from unnest(array['2G', '3G', '4G', 'LTE', '5G']) with ordinality u(t, o)
                         where p.network_speed ~* ('(^|[^a-z0-9])' || u.t || '([^a-z0-9]|$)'))
 where p.network_types = '{}' and coalesce(p.network_speed, '') <> '';

-- Regional bundles whose label matches no seeded region get a region of their own (e.g. "Scandinavia").
insert into public.regions (key, names, sort)
select distinct on (z.k) z.k, jsonb_build_object('en', z.label), 200
  from (select q.label,
               left(replace(case when private.cat_slug(q.label) ~ '^[a-z]' then private.cat_slug(q.label)
                                 else 'r-' || private.cat_slug(q.label) end, '-', '_'), 40) as k
          from (select private.cat_label(p.destination, p.name) as label
                  from public.products p
                 where p.plan_type = 'regional' and p.region_key is null) q
         where private.cat_slug(q.label) is not null and private.cat_region_of_label(q.label) is null) z
 where z.k ~ '^[a-z][a-z0-9_]{1,39}$'
 order by z.k, z.label
on conflict (key) do nothing;

update public.products p
   set region_key = x.k
  from (select p2.id,
               coalesce(private.cat_region_of_label(private.cat_label(p2.destination, p2.name)),
                        left(replace(case when private.cat_slug(private.cat_label(p2.destination, p2.name)) ~ '^[a-z]'
                                          then private.cat_slug(private.cat_label(p2.destination, p2.name))
                                          else 'r-' || private.cat_slug(private.cat_label(p2.destination, p2.name)) end, '-', '_'), 40)) as k
          from public.products p2
         where p2.plan_type = 'regional' and p2.region_key is null) x
 where p.id = x.id and exists (select 1 from public.regions r where r.key = x.k);

update public.products p set region_key = 'global' where p.plan_type = 'global' and p.region_key is null;


-- ─────────────────────────────────────────────────────────────────────────────────────
-- 6. SEED: destinations
-- ─────────────────────────────────────────────────────────────────────────────────────
-- 6a. Every ISO-3166 country (+ XK). English names as on the storefront (web/lib/countries.js), other languages
--     from CLDR (Intl.DisplayNames), home region = storefront grouping (see DESIGN DECISIONS).
--     Popular flags / order follow web/lib/campaigns.js POPULAR_DESTINATIONS. Insert once; edits are kept.
insert into public.destinations (slug, iso2, display_names, region_key, plan_type, is_popular, sort_order)
select private.cat_slug(c.en), c.iso2,
       jsonb_build_object('en', c.en, 'tr', c.tr, 'de', c.de, 'es', c.es, 'ru', c.ru, 'ar', c.ar),
       c.region_key, 'local', pop.ord is not null, coalesce(pop.ord::integer * 10, 100)
  from (values
    ('AD', 'europe', 'Andorra', 'Andorra', 'Andorra', 'Andorra', 'Андорра', 'أندورا'),
    ('AE', 'mena', 'United Arab Emirates', 'Birleşik Arap Emirlikleri', 'Vereinigte Arabische Emirate', 'Emiratos Árabes Unidos', 'ОАЭ', 'الإمارات العربية المتحدة'),
    ('AF', 'asia', 'Afghanistan', 'Afganistan', 'Afghanistan', 'Afganistán', 'Афганистан', 'أفغانستان'),
    ('AG', 'caribbean', 'Antigua and Barbuda', 'Antigua ve Barbuda', 'Antigua und Barbuda', 'Antigua y Barbuda', 'Антигуа и Барбуда', 'أنتيغوا وبربودا'),
    ('AI', 'caribbean', 'Anguilla', 'Anguilla', 'Anguilla', 'Anguila', 'Ангилья', 'أنغويلا'),
    ('AL', 'europe', 'Albania', 'Arnavutluk', 'Albanien', 'Albania', 'Албания', 'ألبانيا'),
    ('AM', 'europe', 'Armenia', 'Ermenistan', 'Armenien', 'Armenia', 'Армения', 'أرمينيا'),
    ('AO', 'africa', 'Angola', 'Angola', 'Angola', 'Angola', 'Ангола', 'أنغولا'),
    ('AQ', null, 'Antarctica', 'Antarktika', 'Antarktis', 'Antártida', 'Антарктида', 'أنتاركتيكا'),
    ('AR', 'south_america', 'Argentina', 'Arjantin', 'Argentinien', 'Argentina', 'Аргентина', 'الأرجنتين'),
    ('AS', 'oceania', 'American Samoa', 'Amerikan Samoası', 'Amerikanisch-Samoa', 'Samoa Americana', 'Американское Самоа', 'ساموا الأمريكية'),
    ('AT', 'europe', 'Austria', 'Avusturya', 'Österreich', 'Austria', 'Австрия', 'النمسا'),
    ('AU', 'oceania', 'Australia', 'Avustralya', 'Australien', 'Australia', 'Австралия', 'أستراليا'),
    ('AW', 'caribbean', 'Aruba', 'Aruba', 'Aruba', 'Aruba', 'Аруба', 'أروبا'),
    ('AX', 'europe', 'Aland Islands', 'Åland Adaları', 'Ålandinseln', 'Islas Aland', 'Аландские о-ва', 'جزر آلاند'),
    ('AZ', 'europe', 'Azerbaijan', 'Azerbaycan', 'Aserbaidschan', 'Azerbaiyán', 'Азербайджан', 'أذربيجان'),
    ('BA', 'europe', 'Bosnia and Herzegovina', 'Bosna-Hersek', 'Bosnien und Herzegowina', 'Bosnia y Herzegovina', 'Босния и Герцеговина', 'البوسنة والهرسك'),
    ('BB', 'caribbean', 'Barbados', 'Barbados', 'Barbados', 'Barbados', 'Барбадос', 'بربادوس'),
    ('BD', 'asia', 'Bangladesh', 'Bangladeş', 'Bangladesch', 'Bangladés', 'Бангладеш', 'بنغلاديش'),
    ('BE', 'europe', 'Belgium', 'Belçika', 'Belgien', 'Bélgica', 'Бельгия', 'بلجيكا'),
    ('BF', 'africa', 'Burkina Faso', 'Burkina Faso', 'Burkina Faso', 'Burkina Faso', 'Буркина-Фасо', 'بوركينا فاسو'),
    ('BG', 'europe', 'Bulgaria', 'Bulgaristan', 'Bulgarien', 'Bulgaria', 'Болгария', 'بلغاريا'),
    ('BH', 'mena', 'Bahrain', 'Bahreyn', 'Bahrain', 'Baréin', 'Бахрейн', 'البحرين'),
    ('BI', 'africa', 'Burundi', 'Burundi', 'Burundi', 'Burundi', 'Бурунди', 'بوروندي'),
    ('BJ', 'africa', 'Benin', 'Benin', 'Benin', 'Benín', 'Бенин', 'بنين'),
    ('BL', 'caribbean', 'Saint Barthélemy', 'Saint Barthelemy', 'St. Barthélemy', 'San Bartolomé', 'Сен-Бартелеми', 'سان بارتليمي'),
    ('BM', 'north_america', 'Bermuda', 'Bermuda', 'Bermuda', 'Bermudas', 'Бермудские о-ва', 'برمودا'),
    ('BN', 'asia', 'Brunei', 'Brunei', 'Brunei Darussalam', 'Brunéi', 'Бруней', 'بروناي'),
    ('BO', 'south_america', 'Bolivia', 'Bolivya', 'Bolivien', 'Bolivia', 'Боливия', 'بوليفيا'),
    ('BQ', 'caribbean', 'Bonaire', 'Karayip Hollandası', 'Karibische Niederlande', 'Caribe neerlandés', 'Бонэйр, Синт-Эстатиус и Саба', 'هولندا الكاريبية'),
    ('BR', 'south_america', 'Brazil', 'Brezilya', 'Brasilien', 'Brasil', 'Бразилия', 'البرازيل'),
    ('BS', 'caribbean', 'Bahamas', 'Bahamalar', 'Bahamas', 'Bahamas', 'Багамы', 'جزر البهاما'),
    ('BT', 'asia', 'Bhutan', 'Butan', 'Bhutan', 'Bután', 'Бутан', 'بوتان'),
    ('BV', null, 'Bouvet Island', 'Bouvet Adası', 'Bouvetinsel', 'Isla Bouvet', 'о-в Буве', 'جزيرة بوفيه'),
    ('BW', 'africa', 'Botswana', 'Botsvana', 'Botsuana', 'Botsuana', 'Ботсвана', 'بوتسوانا'),
    ('BY', 'europe', 'Belarus', 'Belarus', 'Belarus', 'Bielorrusia', 'Беларусь', 'بيلاروس'),
    ('BZ', 'north_america', 'Belize', 'Belize', 'Belize', 'Belice', 'Белиз', 'بليز'),
    ('CA', 'north_america', 'Canada', 'Kanada', 'Kanada', 'Canadá', 'Канада', 'كندا'),
    ('CC', 'oceania', 'Cocos (Keeling) Islands', 'Cocos (Keeling) Adaları', 'Kokosinseln', 'Islas Cocos', 'Кокосовые о-ва', 'جزر كوكوس (كيلينغ)'),
    ('CD', 'africa', 'Democratic Republic of the Congo', 'Kongo - Kinşasa', 'Kongo-Kinshasa', 'República Democrática del Congo', 'Конго - Киншаса', 'الكونغو - كينشاسا'),
    ('CF', 'africa', 'Central African Republic', 'Orta Afrika Cumhuriyeti', 'Zentralafrikanische Republik', 'República Centroafricana', 'Центрально-Африканская Республика', 'جمهورية أفريقيا الوسطى'),
    ('CG', 'africa', 'Republic of the Congo', 'Kongo - Brazavil', 'Kongo-Brazzaville', 'Congo', 'Конго - Браззавиль', 'الكونغو - برازافيل'),
    ('CH', 'europe', 'Switzerland', 'İsviçre', 'Schweiz', 'Suiza', 'Швейцария', 'سويسرا'),
    ('CI', 'africa', 'Ivory Coast', 'Côte d’Ivoire', 'Côte d’Ivoire', 'Côte d’Ivoire', 'Кот-д’Ивуар', 'ساحل العاج'),
    ('CK', 'oceania', 'Cook Islands', 'Cook Adaları', 'Cookinseln', 'Islas Cook', 'о-ва Кука', 'جزر كوك'),
    ('CL', 'south_america', 'Chile', 'Şili', 'Chile', 'Chile', 'Чили', 'تشيلي'),
    ('CM', 'africa', 'Cameroon', 'Kamerun', 'Kamerun', 'Camerún', 'Камерун', 'الكاميرون'),
    ('CN', 'asia', 'China', 'Çin', 'China', 'China', 'Китай', 'الصين'),
    ('CO', 'south_america', 'Colombia', 'Kolombiya', 'Kolumbien', 'Colombia', 'Колумбия', 'كولومبيا'),
    ('CR', 'north_america', 'Costa Rica', 'Kosta Rika', 'Costa Rica', 'Costa Rica', 'Коста-Рика', 'كوستاريكا'),
    ('CU', 'caribbean', 'Cuba', 'Küba', 'Kuba', 'Cuba', 'Куба', 'كوبا'),
    ('CV', 'africa', 'Cabo Verde', 'Cabo Verde', 'Cabo Verde', 'Cabo Verde', 'Кабо-Верде', 'الرأس الأخضر'),
    ('CW', 'caribbean', 'Curaçao', 'Curaçao', 'Curaçao', 'Curazao', 'Кюрасао', 'كوراساو'),
    ('CX', 'oceania', 'Christmas Island', 'Christmas Adası', 'Weihnachtsinsel', 'Isla de Navidad', 'о-в Рождества', 'جزيرة كريسماس'),
    ('CY', 'europe', 'Cyprus', 'Kıbrıs', 'Zypern', 'Chipre', 'Кипр', 'قبرص'),
    ('CZ', 'europe', 'Czech Republic', 'Çekya', 'Tschechien', 'Chequia', 'Чехия', 'التشيك'),
    ('DE', 'europe', 'Germany', 'Almanya', 'Deutschland', 'Alemania', 'Германия', 'ألمانيا'),
    ('DJ', 'africa', 'Djibouti', 'Cibuti', 'Dschibuti', 'Yibuti', 'Джибути', 'جيبوتي'),
    ('DK', 'europe', 'Denmark', 'Danimarka', 'Dänemark', 'Dinamarca', 'Дания', 'الدانمرك'),
    ('DM', 'caribbean', 'Dominica', 'Dominika', 'Dominica', 'Dominica', 'Доминика', 'دومينيكا'),
    ('DO', 'caribbean', 'Dominican Republic', 'Dominik Cumhuriyeti', 'Dominikanische Republik', 'República Dominicana', 'Доминиканская Республика', 'جمهورية الدومينيكان'),
    ('DZ', 'mena', 'Algeria', 'Cezayir', 'Algerien', 'Argelia', 'Алжир', 'الجزائر'),
    ('EC', 'south_america', 'Ecuador', 'Ekvador', 'Ecuador', 'Ecuador', 'Эквадор', 'الإكوادور'),
    ('EE', 'europe', 'Estonia', 'Estonya', 'Estland', 'Estonia', 'Эстония', 'إستونيا'),
    ('EG', 'mena', 'Egypt', 'Mısır', 'Ägypten', 'Egipto', 'Египет', 'مصر'),
    ('EH', 'mena', 'Western Sahara', 'Batı Sahra', 'Westsahara', 'Sáhara Occidental', 'Западная Сахара', 'الصحراء الغربية'),
    ('ER', 'africa', 'Eritrea', 'Eritre', 'Eritrea', 'Eritrea', 'Эритрея', 'إريتريا'),
    ('ES', 'europe', 'Spain', 'İspanya', 'Spanien', 'España', 'Испания', 'إسبانيا'),
    ('ET', 'africa', 'Ethiopia', 'Etiyopya', 'Äthiopien', 'Etiopía', 'Эфиопия', 'إثيوبيا'),
    ('FI', 'europe', 'Finland', 'Finlandiya', 'Finnland', 'Finlandia', 'Финляндия', 'فنلندا'),
    ('FJ', 'oceania', 'Fiji', 'Fiji', 'Fidschi', 'Fiyi', 'Фиджи', 'فيجي'),
    ('FK', 'south_america', 'Falkland Islands', 'Falkland Adaları', 'Falklandinseln', 'Islas Malvinas', 'Фолклендские о-ва', 'جزر فوكلاند'),
    ('FM', 'oceania', 'Micronesia', 'Mikronezya', 'Mikronesien', 'Micronesia', 'Федеративные Штаты Микронезии', 'ميكرونيزيا'),
    ('FO', 'europe', 'Faroe Islands', 'Faroe Adaları', 'Färöer', 'Islas Feroe', 'Фарерские о-ва', 'جزر فارو'),
    ('FR', 'europe', 'France', 'Fransa', 'Frankreich', 'Francia', 'Франция', 'فرنسا'),
    ('GA', 'africa', 'Gabon', 'Gabon', 'Gabun', 'Gabón', 'Габон', 'الغابون'),
    ('GB', 'europe', 'United Kingdom', 'Birleşik Krallık', 'Vereinigtes Königreich', 'Reino Unido', 'Великобритания', 'المملكة المتحدة'),
    ('GD', 'caribbean', 'Grenada', 'Grenada', 'Grenada', 'Granada', 'Гренада', 'غرينادا'),
    ('GE', 'europe', 'Georgia', 'Gürcistan', 'Georgien', 'Georgia', 'Грузия', 'جورجيا'),
    ('GF', 'south_america', 'French Guiana', 'Fransız Guyanası', 'Französisch-Guayana', 'Guayana Francesa', 'Французская Гвиана', 'غويانا الفرنسية'),
    ('GG', 'europe', 'Guernsey', 'Guernsey', 'Guernsey', 'Guernesey', 'Гернси', 'غيرنزي'),
    ('GH', 'africa', 'Ghana', 'Gana', 'Ghana', 'Ghana', 'Гана', 'غانا'),
    ('GI', 'europe', 'Gibraltar', 'Cebelitarık', 'Gibraltar', 'Gibraltar', 'Гибралтар', 'جبل طارق'),
    ('GL', 'north_america', 'Greenland', 'Grönland', 'Grönland', 'Groenlandia', 'Гренландия', 'غرينلاند'),
    ('GM', 'africa', 'Gambia', 'Gambiya', 'Gambia', 'Gambia', 'Гамбия', 'غامبيا'),
    ('GN', 'africa', 'Guinea', 'Gine', 'Guinea', 'Guinea', 'Гвинея', 'غينيا'),
    ('GP', 'caribbean', 'Guadeloupe', 'Guadeloupe', 'Guadeloupe', 'Guadalupe', 'Гваделупа', 'غوادلوب'),
    ('GQ', 'africa', 'Equatorial Guinea', 'Ekvator Ginesi', 'Äquatorialguinea', 'Guinea Ecuatorial', 'Экваториальная Гвинея', 'غينيا الاستوائية'),
    ('GR', 'europe', 'Greece', 'Yunanistan', 'Griechenland', 'Grecia', 'Греция', 'اليونان'),
    ('GS', null, 'South Georgia and the South Sandwich Islands', 'Güney Georgia ve Güney Sandwich Adaları', 'Südgeorgien und die Südlichen Sandwichinseln', 'Islas Georgia del Sur y Sandwich del Sur', 'Южная Георгия и Южные Сандвичевы о-ва', 'جورجيا الجنوبية وجزر ساندويتش الجنوبية'),
    ('GT', 'north_america', 'Guatemala', 'Guatemala', 'Guatemala', 'Guatemala', 'Гватемала', 'غواتيمالا'),
    ('GU', 'oceania', 'Guam', 'Guam', 'Guam', 'Guam', 'Гуам', 'غوام'),
    ('GW', 'africa', 'Guinea-Bissau', 'Gine-Bissau', 'Guinea-Bissau', 'Guinea-Bisáu', 'Гвинея-Бисау', 'غينيا بيساو'),
    ('GY', 'south_america', 'Guyana', 'Guyana', 'Guyana', 'Guyana', 'Гайана', 'غيانا'),
    ('HK', 'asia', 'Hong Kong', 'Hong Kong', 'Hongkong', 'Hong Kong', 'Гонконг', 'هونغ كونغ'),
    ('HM', null, 'Heard Island and McDonald Islands', 'Heard Adası ve McDonald Adaları', 'Heard und McDonaldinseln', 'Islas Heard y McDonald', 'о-ва Херд и Макдональд', 'جزيرة هيرد وجزر ماكدونالد'),
    ('HN', 'north_america', 'Honduras', 'Honduras', 'Honduras', 'Honduras', 'Гондурас', 'هندوراس'),
    ('HR', 'europe', 'Croatia', 'Hırvatistan', 'Kroatien', 'Croacia', 'Хорватия', 'كرواتيا'),
    ('HT', 'caribbean', 'Haiti', 'Haiti', 'Haiti', 'Haití', 'Гаити', 'هايتي'),
    ('HU', 'europe', 'Hungary', 'Macaristan', 'Ungarn', 'Hungría', 'Венгрия', 'هنغاريا'),
    ('ID', 'asia', 'Indonesia', 'Endonezya', 'Indonesien', 'Indonesia', 'Индонезия', 'إندونيسيا'),
    ('IE', 'europe', 'Ireland', 'İrlanda', 'Irland', 'Irlanda', 'Ирландия', 'أيرلندا'),
    ('IL', 'mena', 'Israel', 'İsrail', 'Israel', 'Israel', 'Израиль', 'إسرائيل'),
    ('IM', 'europe', 'Isle of Man', 'Man Adası', 'Isle of Man', 'Isla de Man', 'о-в Мэн', 'جزيرة مان'),
    ('IN', 'asia', 'India', 'Hindistan', 'Indien', 'India', 'Индия', 'الهند'),
    ('IO', null, 'British Indian Ocean Territory', 'Britanya Hint Okyanusu Toprakları', 'Britisches Territorium im Indischen Ozean', 'Territorio Británico del Océano Índico', 'Британская территория в Индийском океане', 'الإقليم البريطاني في المحيط الهندي'),
    ('IQ', 'mena', 'Iraq', 'Irak', 'Irak', 'Irak', 'Ирак', 'العراق'),
    ('IR', 'mena', 'Iran', 'İran', 'Iran', 'Irán', 'Иран', 'إيران'),
    ('IS', 'europe', 'Iceland', 'İzlanda', 'Island', 'Islandia', 'Исландия', 'آيسلندا'),
    ('IT', 'europe', 'Italy', 'İtalya', 'Italien', 'Italia', 'Италия', 'إيطاليا'),
    ('JE', 'europe', 'Jersey', 'Jersey', 'Jersey', 'Jersey', 'Джерси', 'جيرسي'),
    ('JM', 'caribbean', 'Jamaica', 'Jamaika', 'Jamaika', 'Jamaica', 'Ямайка', 'جامايكا'),
    ('JO', 'mena', 'Jordan', 'Ürdün', 'Jordanien', 'Jordania', 'Иордания', 'الأردن'),
    ('JP', 'asia', 'Japan', 'Japonya', 'Japan', 'Japón', 'Япония', 'اليابان'),
    ('KE', 'africa', 'Kenya', 'Kenya', 'Kenia', 'Kenia', 'Кения', 'كينيا'),
    ('KG', 'asia', 'Kyrgyzstan', 'Kırgızistan', 'Kirgisistan', 'Kirguistán', 'Киргизия', 'قيرغيزستان'),
    ('KH', 'asia', 'Cambodia', 'Kamboçya', 'Kambodscha', 'Camboya', 'Камбоджа', 'كمبوديا'),
    ('KI', 'oceania', 'Kiribati', 'Kiribati', 'Kiribati', 'Kiribati', 'Кирибати', 'كيريباتي'),
    ('KM', 'africa', 'Comoros', 'Komorlar', 'Komoren', 'Comoras', 'Коморы', 'جزر القمر'),
    ('KN', 'caribbean', 'Saint Kitts and Nevis', 'Saint Kitts ve Nevis', 'St. Kitts und Nevis', 'San Cristóbal y Nieves', 'Сент-Китс и Невис', 'سانت كيتس ونيفيس'),
    ('KP', 'asia', 'North Korea', 'Kuzey Kore', 'Nordkorea', 'Corea del Norte', 'КНДР', 'كوريا الشمالية'),
    ('KR', 'asia', 'South Korea', 'Güney Kore', 'Südkorea', 'Corea del Sur', 'Республика Корея', 'كوريا الجنوبية'),
    ('KW', 'mena', 'Kuwait', 'Kuveyt', 'Kuwait', 'Kuwait', 'Кувейт', 'الكويت'),
    ('KY', 'caribbean', 'Cayman Islands', 'Cayman Adaları', 'Kaimaninseln', 'Islas Caimán', 'о-ва Кайман', 'جزر كايمان'),
    ('KZ', 'asia', 'Kazakhstan', 'Kazakistan', 'Kasachstan', 'Kazajistán', 'Казахстан', 'كازاخستان'),
    ('LA', 'asia', 'Laos', 'Laos', 'Laos', 'Laos', 'Лаос', 'لاوس'),
    ('LB', 'mena', 'Lebanon', 'Lübnan', 'Libanon', 'Líbano', 'Ливан', 'لبنان'),
    ('LC', 'caribbean', 'Saint Lucia', 'Saint Lucia', 'St. Lucia', 'Santa Lucía', 'Сент-Люсия', 'سانت لوسيا'),
    ('LI', 'europe', 'Liechtenstein', 'Liechtenstein', 'Liechtenstein', 'Liechtenstein', 'Лихтенштейн', 'ليختنشتاين'),
    ('LK', 'asia', 'Sri Lanka', 'Sri Lanka', 'Sri Lanka', 'Sri Lanka', 'Шри-Ланка', 'سريلانكا'),
    ('LR', 'africa', 'Liberia', 'Liberya', 'Liberia', 'Liberia', 'Либерия', 'ليبيريا'),
    ('LS', 'africa', 'Lesotho', 'Lesotho', 'Lesotho', 'Lesoto', 'Лесото', 'ليسوتو'),
    ('LT', 'europe', 'Lithuania', 'Litvanya', 'Litauen', 'Lituania', 'Литва', 'ليتوانيا'),
    ('LU', 'europe', 'Luxembourg', 'Lüksemburg', 'Luxemburg', 'Luxemburgo', 'Люксембург', 'لوكسمبورغ'),
    ('LV', 'europe', 'Latvia', 'Letonya', 'Lettland', 'Letonia', 'Латвия', 'لاتفيا'),
    ('LY', 'mena', 'Libya', 'Libya', 'Libyen', 'Libia', 'Ливия', 'ليبيا'),
    ('MA', 'mena', 'Morocco', 'Fas', 'Marokko', 'Marruecos', 'Марокко', 'المغرب'),
    ('MC', 'europe', 'Monaco', 'Monako', 'Monaco', 'Mónaco', 'Монако', 'موناكو'),
    ('MD', 'europe', 'Moldova', 'Moldova', 'Republik Moldau', 'Moldavia', 'Молдова', 'مولدوفا'),
    ('ME', 'europe', 'Montenegro', 'Karadağ', 'Montenegro', 'Montenegro', 'Черногория', 'الجبل الأسود'),
    ('MF', 'caribbean', 'Saint Martin', 'Saint Martin', 'St. Martin', 'San Martín', 'Сен-Мартен', 'سان مارتن'),
    ('MG', 'africa', 'Madagascar', 'Madagaskar', 'Madagaskar', 'Madagascar', 'Мадагаскар', 'مدغشقر'),
    ('MH', 'oceania', 'Marshall Islands', 'Marshall Adaları', 'Marshallinseln', 'Islas Marshall', 'Маршалловы о-ва', 'جزر مارشال'),
    ('MK', 'europe', 'North Macedonia', 'Kuzey Makedonya', 'Nordmazedonien', 'Macedonia del Norte', 'Северная Македония', 'مقدونيا الشمالية'),
    ('ML', 'africa', 'Mali', 'Mali', 'Mali', 'Mali', 'Мали', 'مالي'),
    ('MM', 'asia', 'Myanmar', 'Myanmar (Burma)', 'Myanmar', 'Myanmar (Birmania)', 'Мьянма (Бирма)', 'ميانمار (بورما)'),
    ('MN', 'asia', 'Mongolia', 'Moğolistan', 'Mongolei', 'Mongolia', 'Монголия', 'منغوليا'),
    ('MO', 'asia', 'Macau', 'Makao', 'Macau', 'Macao', 'Макао', 'مكاو'),
    ('MP', 'oceania', 'Northern Mariana Islands', 'Kuzey Mariana Adaları', 'Nördliche Marianen', 'Islas Marianas del Norte', 'Северные Марианские о-ва', 'جزر ماريانا الشمالية'),
    ('MQ', 'caribbean', 'Martinique', 'Martinik', 'Martinique', 'Martinica', 'Мартиника', 'جزر المارتينيك'),
    ('MR', 'africa', 'Mauritania', 'Moritanya', 'Mauretanien', 'Mauritania', 'Мавритания', 'موريتانيا'),
    ('MS', 'caribbean', 'Montserrat', 'Montserrat', 'Montserrat', 'Montserrat', 'Монтсеррат', 'مونتسرات'),
    ('MT', 'europe', 'Malta', 'Malta', 'Malta', 'Malta', 'Мальта', 'مالطا'),
    ('MU', 'africa', 'Mauritius', 'Mauritius', 'Mauritius', 'Mauricio', 'Маврикий', 'موريشيوس'),
    ('MV', 'asia', 'Maldives', 'Maldivler', 'Malediven', 'Maldivas', 'Мальдивы', 'جزر المالديف'),
    ('MW', 'africa', 'Malawi', 'Malavi', 'Malawi', 'Malaui', 'Малави', 'ملاوي'),
    ('MX', 'north_america', 'Mexico', 'Meksika', 'Mexiko', 'México', 'Мексика', 'المكسيك'),
    ('MY', 'asia', 'Malaysia', 'Malezya', 'Malaysia', 'Malasia', 'Малайзия', 'ماليزيا'),
    ('MZ', 'africa', 'Mozambique', 'Mozambik', 'Mosambik', 'Mozambique', 'Мозамбик', 'موزمبيق'),
    ('NA', 'africa', 'Namibia', 'Namibya', 'Namibia', 'Namibia', 'Намибия', 'ناميبيا'),
    ('NC', 'oceania', 'New Caledonia', 'Yeni Kaledonya', 'Neukaledonien', 'Nueva Caledonia', 'Новая Каледония', 'كاليدونيا الجديدة'),
    ('NE', 'africa', 'Niger', 'Nijer', 'Niger', 'Níger', 'Нигер', 'النيجر'),
    ('NF', 'oceania', 'Norfolk Island', 'Norfolk Adası', 'Norfolkinsel', 'Isla Norfolk', 'о-в Норфолк', 'جزيرة نورفولك'),
    ('NG', 'africa', 'Nigeria', 'Nijerya', 'Nigeria', 'Nigeria', 'Нигерия', 'نيجيريا'),
    ('NI', 'north_america', 'Nicaragua', 'Nikaragua', 'Nicaragua', 'Nicaragua', 'Никарагуа', 'نيكاراغوا'),
    ('NL', 'europe', 'Netherlands', 'Hollanda', 'Niederlande', 'Países Bajos', 'Нидерланды', 'هولندا'),
    ('NO', 'europe', 'Norway', 'Norveç', 'Norwegen', 'Noruega', 'Норвегия', 'النرويج'),
    ('NP', 'asia', 'Nepal', 'Nepal', 'Nepal', 'Nepal', 'Непал', 'نيبال'),
    ('NR', 'oceania', 'Nauru', 'Nauru', 'Nauru', 'Nauru', 'Науру', 'ناورو'),
    ('NU', 'oceania', 'Niue', 'Niue', 'Niue', 'Niue', 'Ниуэ', 'نيوي'),
    ('NZ', 'oceania', 'New Zealand', 'Yeni Zelanda', 'Neuseeland', 'Nueva Zelanda', 'Новая Зеландия', 'نيوزيلندا'),
    ('OM', 'mena', 'Oman', 'Umman', 'Oman', 'Omán', 'Оман', 'عُمان'),
    ('PA', 'north_america', 'Panama', 'Panama', 'Panama', 'Panamá', 'Панама', 'بنما'),
    ('PE', 'south_america', 'Peru', 'Peru', 'Peru', 'Perú', 'Перу', 'بيرو'),
    ('PF', 'oceania', 'French Polynesia', 'Fransız Polinezyası', 'Französisch-Polynesien', 'Polinesia Francesa', 'Французская Полинезия', 'بولينيزيا الفرنسية'),
    ('PG', 'oceania', 'Papua New Guinea', 'Papua Yeni Gine', 'Papua-Neuguinea', 'Papúa Nueva Guinea', 'Папуа — Новая Гвинея', 'بابوا غينيا الجديدة'),
    ('PH', 'asia', 'Philippines', 'Filipinler', 'Philippinen', 'Filipinas', 'Филиппины', 'الفلبين'),
    ('PK', 'asia', 'Pakistan', 'Pakistan', 'Pakistan', 'Pakistán', 'Пакистан', 'باكستان'),
    ('PL', 'europe', 'Poland', 'Polonya', 'Polen', 'Polonia', 'Польша', 'بولندا'),
    ('PM', 'north_america', 'Saint Pierre and Miquelon', 'Saint Pierre ve Miquelon', 'St. Pierre und Miquelon', 'San Pedro y Miquelón', 'Сен-Пьер и Микелон', 'سان بيير ومكويلون'),
    ('PN', 'oceania', 'Pitcairn', 'Pitcairn Adaları', 'Pitcairninseln', 'Islas Pitcairn', 'о-ва Питкэрн', 'جزر بيتكيرن'),
    ('PR', 'caribbean', 'Puerto Rico', 'Porto Riko', 'Puerto Rico', 'Puerto Rico', 'Пуэрто-Рико', 'بورتوريكو'),
    ('PS', 'mena', 'Palestine', 'Filistin', 'Palästina', 'Palestina', 'Палестина', 'فلسطين'),
    ('PT', 'europe', 'Portugal', 'Portekiz', 'Portugal', 'Portugal', 'Португалия', 'البرتغال'),
    ('PW', 'oceania', 'Palau', 'Palau', 'Palau', 'Palaos', 'Палау', 'بالاو'),
    ('PY', 'south_america', 'Paraguay', 'Paraguay', 'Paraguay', 'Paraguay', 'Парагвай', 'باراغواي'),
    ('QA', 'mena', 'Qatar', 'Katar', 'Katar', 'Catar', 'Катар', 'قطر'),
    ('RE', 'africa', 'Réunion', 'Reunion', 'Réunion', 'Reunión', 'Реюньон', 'روينيون'),
    ('RO', 'europe', 'Romania', 'Romanya', 'Rumänien', 'Rumanía', 'Румыния', 'رومانيا'),
    ('RS', 'europe', 'Serbia', 'Sırbistan', 'Serbien', 'Serbia', 'Сербия', 'صربيا'),
    ('RU', 'europe', 'Russia', 'Rusya', 'Russland', 'Rusia', 'Россия', 'روسيا'),
    ('RW', 'africa', 'Rwanda', 'Ruanda', 'Ruanda', 'Ruanda', 'Руанда', 'رواندا'),
    ('SA', 'mena', 'Saudi Arabia', 'Suudi Arabistan', 'Saudi-Arabien', 'Arabia Saudí', 'Саудовская Аравия', 'المملكة العربية السعودية'),
    ('SB', 'oceania', 'Solomon Islands', 'Solomon Adaları', 'Salomonen', 'Islas Salomón', 'Соломоновы о-ва', 'جزر سليمان'),
    ('SC', 'africa', 'Seychelles', 'Seyşeller', 'Seychellen', 'Seychelles', 'Сейшельские о-ва', 'سيشل'),
    ('SD', 'africa', 'Sudan', 'Sudan', 'Sudan', 'Sudán', 'Судан', 'السودان'),
    ('SE', 'europe', 'Sweden', 'İsveç', 'Schweden', 'Suecia', 'Швеция', 'السويد'),
    ('SG', 'asia', 'Singapore', 'Singapur', 'Singapur', 'Singapur', 'Сингапур', 'سنغافورة'),
    ('SH', 'africa', 'Saint Helena', 'Saint Helena', 'St. Helena', 'Santa Elena', 'о-в Св. Елены', 'سانت هيلينا'),
    ('SI', 'europe', 'Slovenia', 'Slovenya', 'Slowenien', 'Eslovenia', 'Словения', 'سلوفينيا'),
    ('SJ', 'europe', 'Svalbard and Jan Mayen', 'Svalbard ve Jan Mayen', 'Spitzbergen und Jan Mayen', 'Svalbard y Jan Mayen', 'Шпицберген и Ян-Майен', 'سفالبارد وجان ماين'),
    ('SK', 'europe', 'Slovakia', 'Slovakya', 'Slowakei', 'Eslovaquia', 'Словакия', 'سلوفاكيا'),
    ('SL', 'africa', 'Sierra Leone', 'Sierra Leone', 'Sierra Leone', 'Sierra Leona', 'Сьерра-Леоне', 'سيراليون'),
    ('SM', 'europe', 'San Marino', 'San Marino', 'San Marino', 'San Marino', 'Сан-Марино', 'سان مارينو'),
    ('SN', 'africa', 'Senegal', 'Senegal', 'Senegal', 'Senegal', 'Сенегал', 'السنغال'),
    ('SO', 'africa', 'Somalia', 'Somali', 'Somalia', 'Somalia', 'Сомали', 'الصومال'),
    ('SR', 'south_america', 'Suriname', 'Surinam', 'Suriname', 'Surinam', 'Суринам', 'سورينام'),
    ('SS', 'africa', 'South Sudan', 'Güney Sudan', 'Südsudan', 'Sudán del Sur', 'Южный Судан', 'جنوب السودان'),
    ('ST', 'africa', 'Sao Tome and Principe', 'Sao Tome ve Principe', 'São Tomé und Príncipe', 'Santo Tomé y Príncipe', 'Сан-Томе и Принсипи', 'ساو تومي وبرينسيبي'),
    ('SV', 'north_america', 'El Salvador', 'El Salvador', 'El Salvador', 'El Salvador', 'Сальвадор', 'السلفادور'),
    ('SX', 'caribbean', 'Sint Maarten', 'Sint Maarten', 'Sint Maarten', 'Sint Maarten', 'Синт-Мартен', 'سانت مارتن'),
    ('SY', 'mena', 'Syria', 'Suriye', 'Syrien', 'Siria', 'Сирия', 'سوريا'),
    ('SZ', 'africa', 'Eswatini', 'Esvatini', 'Eswatini', 'Esuatini', 'Эсватини', 'إسواتيني'),
    ('TC', 'caribbean', 'Turks and Caicos Islands', 'Turks ve Caicos Adaları', 'Turks- und Caicosinseln', 'Islas Turcas y Caicos', 'Тёркс и Кайкос', 'جزر توركس وكايكوس'),
    ('TD', 'africa', 'Chad', 'Çad', 'Tschad', 'Chad', 'Чад', 'تشاد'),
    ('TF', null, 'French Southern Territories', 'Fransız Güney Toprakları', 'Französische Süd- und Antarktisgebiete', 'Territorios Australes Franceses', 'Французские Южные территории', 'الأقاليم الجنوبية الفرنسية'),
    ('TG', 'africa', 'Togo', 'Togo', 'Togo', 'Togo', 'Того', 'توغو'),
    ('TH', 'asia', 'Thailand', 'Tayland', 'Thailand', 'Tailandia', 'Таиланд', 'تايلاند'),
    ('TJ', 'asia', 'Tajikistan', 'Tacikistan', 'Tadschikistan', 'Tayikistán', 'Таджикистан', 'طاجيكستان'),
    ('TK', 'oceania', 'Tokelau', 'Tokelau', 'Tokelau', 'Tokelau', 'Токелау', 'توكيلاو'),
    ('TL', 'asia', 'Timor-Leste', 'Timor-Leste', 'Timor-Leste', 'Timor-Leste', 'Восточный Тимор', 'تيمور - ليشتي'),
    ('TM', 'asia', 'Turkmenistan', 'Türkmenistan', 'Turkmenistan', 'Turkmenistán', 'Туркменистан', 'تركمانستان'),
    ('TN', 'mena', 'Tunisia', 'Tunus', 'Tunesien', 'Túnez', 'Тунис', 'تونس'),
    ('TO', 'oceania', 'Tonga', 'Tonga', 'Tonga', 'Tonga', 'Тонга', 'تونغا'),
    ('TR', 'europe', 'Turkey', 'Türkiye', 'Türkei', 'Turquía', 'Турция', 'تركيا'),
    ('TT', 'caribbean', 'Trinidad and Tobago', 'Trinidad ve Tobago', 'Trinidad und Tobago', 'Trinidad y Tobago', 'Тринидад и Тобаго', 'ترينيداد وتوباغو'),
    ('TV', 'oceania', 'Tuvalu', 'Tuvalu', 'Tuvalu', 'Tuvalu', 'Тувалу', 'توفالو'),
    ('TW', 'asia', 'Taiwan', 'Tayvan', 'Taiwan', 'Taiwán', 'Тайвань', 'تايوان'),
    ('TZ', 'africa', 'Tanzania', 'Tanzanya', 'Tansania', 'Tanzania', 'Танзания', 'تنزانيا'),
    ('UA', 'europe', 'Ukraine', 'Ukrayna', 'Ukraine', 'Ucrania', 'Украина', 'أوكرانيا'),
    ('UG', 'africa', 'Uganda', 'Uganda', 'Uganda', 'Uganda', 'Уганда', 'أوغندا'),
    ('UM', null, 'United States Minor Outlying Islands', 'ABD Küçük Harici Adaları', 'Amerikanische Überseeinseln', 'Islas menores alejadas de EE. UU.', 'Внешние малые о-ва (США)', 'جزر الولايات المتحدة النائية'),
    ('US', 'north_america', 'United States', 'Amerika Birleşik Devletleri', 'Vereinigte Staaten', 'Estados Unidos', 'Соединенные Штаты', 'الولايات المتحدة'),
    ('UY', 'south_america', 'Uruguay', 'Uruguay', 'Uruguay', 'Uruguay', 'Уругвай', 'أورغواي'),
    ('UZ', 'asia', 'Uzbekistan', 'Özbekistan', 'Usbekistan', 'Uzbekistán', 'Узбекистан', 'أوزبكستان'),
    ('VA', 'europe', 'Vatican City', 'Vatikan', 'Vatikanstadt', 'Ciudad del Vaticano', 'Ватикан', 'الفاتيكان'),
    ('VC', 'caribbean', 'Saint Vincent and the Grenadines', 'Saint Vincent ve Grenadinler', 'St. Vincent und die Grenadinen', 'San Vicente y las Granadinas', 'Сент-Винсент и Гренадины', 'سانت فنسنت وجزر غرينادين'),
    ('VE', 'south_america', 'Venezuela', 'Venezuela', 'Venezuela', 'Venezuela', 'Венесуэла', 'فنزويلا'),
    ('VG', 'caribbean', 'British Virgin Islands', 'Britanya Virjin Adaları', 'Britische Jungferninseln', 'Islas Vírgenes Británicas', 'Виргинские о-ва (Великобритания)', 'جزر فيرجن البريطانية'),
    ('VI', 'caribbean', 'US Virgin Islands', 'ABD Virjin Adaları', 'Amerikanische Jungferninseln', 'Islas Vírgenes de EE. UU.', 'Виргинские о-ва (США)', 'جزر فيرجن الأمريكية'),
    ('VN', 'asia', 'Vietnam', 'Vietnam', 'Vietnam', 'Vietnam', 'Вьетнам', 'فيتنام'),
    ('VU', 'oceania', 'Vanuatu', 'Vanuatu', 'Vanuatu', 'Vanuatu', 'Вануату', 'فانواتو'),
    ('WF', 'oceania', 'Wallis and Futuna', 'Wallis ve Futuna', 'Wallis und Futuna', 'Wallis y Futuna', 'Уоллис и Футуна', 'جزر والس وفوتونا'),
    ('WS', 'oceania', 'Samoa', 'Samoa', 'Samoa', 'Samoa', 'Самоа', 'ساموا'),
    ('XK', 'europe', 'Kosovo', 'Kosova', 'Kosovo', 'Kosovo', 'Косово', 'كوسوفو'),
    ('YE', 'mena', 'Yemen', 'Yemen', 'Jemen', 'Yemen', 'Йемен', 'اليمن'),
    ('YT', 'africa', 'Mayotte', 'Mayotte', 'Mayotte', 'Mayotte', 'Майотта', 'مايوت'),
    ('ZA', 'africa', 'South Africa', 'Güney Afrika', 'Südafrika', 'Sudáfrica', 'Южно-Африканская Республика', 'جنوب أفريقيا'),
    ('ZM', 'africa', 'Zambia', 'Zambiya', 'Sambia', 'Zambia', 'Замбия', 'زامبيا'),
    ('ZW', 'africa', 'Zimbabwe', 'Zimbabve', 'Simbabwe', 'Zimbabue', 'Зимбабве', 'زيمبابوي')
  ) as c(iso2, region_key, en, tr, de, es, ru, ar)
  left join unnest(array['TR','US','GB','DE','FR','IT','ES','AE','SA','JP','TH','RS','XK','BA','MK','AL','GR','EG'])
            with ordinality pop(iso2, ord) on pop.iso2 = c.iso2
on conflict do nothing;

-- 6b. Country codes used by products but unknown to the list above (non-ISO codes of the supplier).
insert into public.destinations (slug, iso2, display_names, plan_type)
select distinct on (x.iso2) coalesce(left(private.cat_slug(x.label), 60), lower(x.iso2)), x.iso2,
       jsonb_build_object('en', coalesce(x.label, x.iso2)), 'local'
  from (select upper((p.countries::text[])[1]) as iso2, private.cat_label(p.destination, p.name) as label
          from public.products p
         where p.plan_type = 'local' and cardinality(p.countries) = 1) x
 where x.iso2 ~ '^[A-Z]{2}$'
   and not exists (select 1 from public.destinations d where d.plan_type = 'local' and d.iso2 = x.iso2)
 order by x.iso2, x.label
on conflict do nothing;

-- 6c. Regional and global destinations, from the plans that exist.
insert into public.destinations (slug, display_names, region_key, plan_type, sort_order)
select replace(r.key, '_', '-'),
       case when r.names = '{}'::jsonb then jsonb_build_object('en', initcap(replace(r.key, '_', ' '))) else r.names end,
       r.key, x.plan_type, r.sort
  from (select distinct p.plan_type, p.region_key from public.products p
         where p.plan_type in ('regional', 'global') and p.region_key is not null) x
  join public.regions r on r.key = x.region_key
on conflict do nothing;

-- 6d. Local plans: storefront grouping = home region of their country.
update public.products p
   set region_key = d.region_key
  from public.destinations d
 where p.plan_type = 'local' and p.region_key is null and cardinality(p.countries) = 1
   and d.plan_type = 'local' and d.iso2 = upper((p.countries::text[])[1]) and d.region_key is not null;


-- ─────────────────────────────────────────────────────────────────────────────────────
-- 7. TRIGGERS on products
-- ─────────────────────────────────────────────────────────────────────────────────────
-- Kept deliberately simple and null-safe: it runs for every writer of products (imports, SQL, RPCs).
create or replace function private.cat_products_biu()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_plan text := private.cat_plan_type(new.coverage::text); v_key text;
begin
  if v_plan is not null then new.plan_type := v_plan; end if;

  if new.region_key is null then
    if new.plan_type = 'global' then
      select r.key into new.region_key from public.regions r where r.key = 'global';
    elsif new.plan_type = 'local' and cardinality(new.countries) = 1 then
      select d.region_key into new.region_key from public.destinations d
       where d.plan_type = 'local' and d.iso2 = upper((new.countries::text[])[1]);
    elsif new.plan_type = 'regional' then
      v_key := private.cat_region_of_label(private.cat_label(new.destination, new.name));
      select r.key into new.region_key from public.regions r where r.key = v_key;
    end if;
  end if;

  if new.archived_at is not null then new.is_active := false; end if;     -- archive wins

  if tg_op = 'INSERT' then
    new.updated_at := coalesce(new.updated_at, now());
    new.updated_by := coalesce(new.updated_by, auth.uid());
  elsif new is distinct from old then
    new.updated_at := now();
    new.updated_by := auth.uid();
  end if;
  return new;
end $$;

-- Price history. Reason / source come from the admin RPCs through transaction-local settings.
create or replace function private.cat_products_price_audit()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_reason text := nullif(current_setting('catalog.price_reason', true), '');
        v_source text := nullif(current_setting('catalog.price_source', true), '');
begin
  if tg_op = 'INSERT' then
    if new.retail_price_usd is not null or coalesce(new.cost_usd, 0) <> 0 then
      insert into public.price_history (product_id, old_retail_usd, new_retail_usd, old_cost_usd, new_cost_usd, changed_by, reason, source)
      values (new.id, null, new.retail_price_usd, null, new.cost_usd, auth.uid(), coalesce(v_reason, 'created'), coalesce(v_source, 'insert'));
    end if;
  elsif new.retail_price_usd is distinct from old.retail_price_usd or new.cost_usd is distinct from old.cost_usd then
    insert into public.price_history (product_id, old_retail_usd, new_retail_usd, old_cost_usd, new_cost_usd, changed_by, reason, source)
    values (new.id, old.retail_price_usd, new.retail_price_usd, old.cost_usd, new.cost_usd, auth.uid(), v_reason, coalesce(v_source, 'update'));
  end if;
  return null;
end $$;

do $trg$
begin
  if not exists (select 1 from pg_trigger where tgname = 'products_catalog_biu' and tgrelid = 'public.products'::regclass) then
    create trigger products_catalog_biu before insert or update on public.products
      for each row execute function private.cat_products_biu();
  end if;
  if not exists (select 1 from pg_trigger where tgname = 'products_catalog_price_audit' and tgrelid = 'public.products'::regclass) then
    create trigger products_catalog_price_audit after insert or update on public.products
      for each row execute function private.cat_products_price_audit();
  end if;
end
$trg$;

-- destinations / regions: updated_at
create or replace function private.cat_touch()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new is distinct from old then new.updated_at := now(); new.updated_by := auth.uid(); end if;
  return new;
end $$;
do $trg2$
begin
  if not exists (select 1 from pg_trigger where tgname = 'destinations_touch' and tgrelid = 'public.destinations'::regclass) then
    create trigger destinations_touch before update on public.destinations for each row execute function private.cat_touch();
  end if;
  if not exists (select 1 from pg_trigger where tgname = 'regions_touch' and tgrelid = 'public.regions'::regclass) then
    create trigger regions_touch before update on public.regions for each row execute function private.cat_touch();
  end if;
end
$trg2$;


-- ─────────────────────────────────────────────────────────────────────────────────────
-- 8. VIEWS
-- ─────────────────────────────────────────────────────────────────────────────────────
-- 8a. public.catalogue: append the new columns to the STORED definition (keeps WHERE, options and grants).
do $view$
declare
  v_oid oid := 'public.catalogue'::regclass;
  v_cols text[]; v_add text[]; v_def text; v_opts text; v_invoker boolean; v_role text;
  v_sp text := current_setting('search_path');
  v_new constant text[] := array['plan_type', 'region_key', 'image_url', 'is_featured', 'sort_order', 'description', 'network_types'];
begin
  select array_agg(a.attname::text order by a.attnum) into v_cols
    from pg_attribute a where a.attrelid = v_oid and a.attnum > 0 and not a.attisdropped;
  if v_cols[1:8] is distinct from array['id', 'name', 'coverage', 'countries', 'data_mb', 'validity_days', 'network_speed', 'retail_price_usd'] then
    raise exception '050: view public.catalogue does not start with the 8 expected columns (found %). Append % at the END by hand.', v_cols, v_new;
  end if;
  select array_agg(t.c order by t.o) into v_add from unnest(v_new) with ordinality t(c, o) where t.c <> all (v_cols);

  if v_add is not null then
    perform set_config('search_path', '', true);          -- pg_get_viewdef then schema-qualifies every relation
    v_def := regexp_replace(pg_get_viewdef(v_oid, true), ';\s*$', '');
    perform set_config('search_path', v_sp, true);
    -- pretty-printed: the top-level FROM stands on its own line, indented by exactly 3 spaces
    if (select count(*) from regexp_matches(v_def, E'\n   FROM ', 'g')) <> 1
       or v_def !~ E'\n   FROM public\\.products( [a-z_][a-z0-9_]*)?[[:space:]]*(\n|$)' then
      raise exception '050: public.catalogue has an unexpected definition; append % at the END by hand. Definition: %', v_add, v_def;
    end if;
    v_def := regexp_replace(v_def, E'\n   FROM ', E',\n    ' || array_to_string(v_add, E',\n    ') || E'\n   FROM ');
    select coalesce(' with (' || array_to_string(c.reloptions, ', ') || ')', '') into v_opts from pg_class c where c.oid = v_oid;
    execute 'create or replace view public.catalogue' || v_opts || ' as ' || v_def;
    raise notice '050: public.catalogue extended with %', v_add;
  end if;

  -- security_invoker view: the reading roles need column SELECT on the new product columns
  select coalesce(bool_or(o ~* '^security_invoker=(true|on|1)$'), false) into v_invoker
    from pg_class c left join lateral unnest(c.reloptions) o on true where c.oid = v_oid;
  if v_invoker then
    foreach v_role in array array['anon', 'authenticated'] loop
      if exists (select 1 from pg_roles where rolname = v_role) and has_table_privilege(v_role, v_oid, 'select') then
        execute format('grant select (plan_type, region_key, image_url, is_featured, sort_order, description, network_types) on public.products to %I', v_role);
      end if;
    end loop;
  end if;
end
$view$;

-- 8b. Public destination list: active destinations with at least one active plan (+ plan count, from-price).
--     Reads public.catalogue, so it sees exactly what the storefront sells.
create or replace view public.destinations_public with (security_invoker = true) as
  select d.slug, d.iso2, d.display_names, d.region_key, d.plan_type, d.hero_image_url, d.card_image_url,
         d.description, d.is_popular, d.sort_order, d.seo,
         r.names as region_names,
         s.plan_count::integer as plan_count,
         s.from_price_usd
    from public.destinations d
    left join public.regions r on r.key = d.region_key
    join (select c.plan_type,
                 case when c.plan_type = 'local' then upper((c.countries::text[])[1]) end as iso2,
                 case when c.plan_type <> 'local' then c.region_key end as region_key,
                 count(*) as plan_count, min(c.retail_price_usd) as from_price_usd
            from public.catalogue c
           where c.plan_type is not null
           group by 1, 2, 3) s
      on s.plan_type = d.plan_type
     and ((d.plan_type = 'local' and s.iso2 = d.iso2) or (d.plan_type <> 'local' and s.region_key = d.region_key))
   where d.is_active;

create or replace view public.regions_public with (security_invoker = true) as
  select r.key, r.names, r.sort, r.icon from public.regions r where r.is_active;

revoke all on public.destinations_public, public.regions_public from public, anon, authenticated;
grant select on public.destinations_public, public.regions_public to anon, authenticated, service_role;


-- ─────────────────────────────────────────────────────────────────────────────────────
-- 9. STORAGE: bucket catalog-images (public URL read; upload only with catalog.edit)
-- ─────────────────────────────────────────────────────────────────────────────────────
do $bucket$
declare v_limits boolean := (select count(*) = 2 from information_schema.columns
                              where table_schema = 'storage' and table_name = 'buckets'
                                and column_name in ('file_size_limit', 'allowed_mime_types'));
begin
  if v_limits then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('catalog-images', 'catalog-images', true, 3145728, array['image/webp', 'image/jpeg', 'image/png', 'image/avif'])
    on conflict (id) do nothing;
  else
    insert into storage.buckets (id, name, public) values ('catalog-images', 'catalog-images', true)
    on conflict (id) do nothing;
  end if;
end
$bucket$;

-- Policy helper (security definer: role authenticated cannot call private.admin_has itself).
create or replace function private.catalog_image_write_ok()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(private.admin_has('catalog.edit'), false)
$$;
revoke all on function private.catalog_image_write_ok() from public, anon;
grant execute on function private.catalog_image_write_ok() to authenticated;

do $spol$
declare v_fn text := 'private.catalog_image_write_ok()';
        v_path constant text := $re$^(products|destinations|regions)/[a-z0-9_-]{1,80}/[A-Za-z0-9._-]{1,120}\.(webp|jpg|jpeg|png|avif)$$re$;
begin
  if not has_schema_privilege('authenticated', 'private', 'usage') then               -- A8
    execute $f$create or replace function public.catalog_image_write_ok()
      returns boolean language sql stable security definer set search_path = '' as
      $b$ select coalesce(private.admin_has('catalog.edit'), false) $b$ $f$;
    execute 'revoke all on function public.catalog_image_write_ok() from public, anon';
    execute 'grant execute on function public.catalog_image_write_ok() to authenticated';
    v_fn := 'public.catalog_image_write_ok()';
    raise notice '050: role authenticated has no USAGE on schema private — storage policies use public.catalog_image_write_ok()';
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'catalog_images_admin_select') then
    execute format('create policy catalog_images_admin_select on storage.objects for select to authenticated '
                   'using (bucket_id = ''catalog-images'' and (select %s))', v_fn);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'catalog_images_admin_insert') then
    execute format('create policy catalog_images_admin_insert on storage.objects for insert to authenticated '
                   'with check (bucket_id = ''catalog-images'' and (select %s) and name ~ %L)', v_fn, v_path);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'catalog_images_admin_update') then
    execute format('create policy catalog_images_admin_update on storage.objects for update to authenticated '
                   'using (bucket_id = ''catalog-images'' and (select %s)) '
                   'with check (bucket_id = ''catalog-images'' and (select %s) and name ~ %L)', v_fn, v_fn, v_path);
  end if;
end
$spol$;


-- ─────────────────────────────────────────────────────────────────────────────────────
-- 10. ADMIN RPCs (security definer, search_path '', permission check first, writes logged in agent_actions)
-- ─────────────────────────────────────────────────────────────────────────────────────

-- 10.1 List. p_filters: q, coverage (country|region|global or local|regional|global), region, active
--      (true|'active' | false|'inactive' | 'archived' | 'all'; default = everything not archived), supplier (id or code),
--      featured, country (ISO2), no_image, no_price, low_margin (pricing.edit only), ids [uuid], ids_only,
--      sort (name|price|cost|margin|data|validity|updated|sort_order|status; "-price" or "price:desc" = descending),
--      page (1…), page_size (1…1000, default 50).
--      Cost / margin fields and cost / margin sorting only with pricing.edit.
create or replace function public.admin_catalog_list(p_filters jsonb default '{}'::jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  f jsonb := coalesce(p_filters, '{}'::jsonb);
  v_price boolean; v_q text; v_like text; v_cov text; v_region text; v_status text; v_sup uuid; v_sup_raw text;
  v_featured boolean; v_country text; v_noimg boolean; v_noprice boolean; v_low boolean; v_ids uuid[];
  v_sort text; v_desc boolean := false; v_order text; v_page integer; v_size integer;
  v_where text; v_total bigint; v_rows jsonb; v_idlist jsonb;
begin
  perform private.require_any_perm(array['catalog.view', 'catalog.edit', 'pricing.edit']);
  if jsonb_typeof(f) <> 'object' then raise exception 'invalid_payload' using detail = 'Filters must be a JSON object.'; end if;
  v_price := private.admin_has('pricing.edit');

  v_q := nullif(btrim(f ->> 'q'), '');
  if v_q is not null then v_like := '%' || replace(replace(replace(left(v_q, 100), '\', '\\'), '%', '\%'), '_', '\_') || '%'; end if;
  v_cov := lower(nullif(btrim(f ->> 'coverage'), ''));
  v_cov := case v_cov when 'local' then 'country' when 'regional' then 'region' else v_cov end;
  if v_cov is not null and v_cov not in ('country', 'region', 'global') then raise exception 'invalid_coverage'; end if;
  v_region := nullif(btrim(f ->> 'region'), '');
  v_status := lower(nullif(btrim(f ->> 'active'), ''));
  v_status := case v_status when 'true' then 'active' when 'false' then 'inactive' when 'any' then 'all' else v_status end;
  if v_status is not null and v_status not in ('active', 'inactive', 'archived', 'all') then raise exception 'invalid_status'; end if;
  v_sup_raw := nullif(btrim(f ->> 'supplier'), '');
  if v_sup_raw is not null then
    if v_sup_raw ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then v_sup := v_sup_raw::uuid;
    else
      select s.id into v_sup from public.suppliers s where to_jsonb(s) ->> 'code' = v_sup_raw;
      if v_sup is null then v_sup := '00000000-0000-0000-0000-000000000000'; end if;   -- unknown code -> no rows
    end if;
  end if;
  v_featured := private.cat_bool(f, 'featured');
  v_country := upper(nullif(btrim(f ->> 'country'), ''));
  v_noimg := private.cat_bool(f, 'no_image');
  v_noprice := private.cat_bool(f, 'no_price');
  v_low := case when v_price then private.cat_bool(f, 'low_margin') end;
  if jsonb_typeof(f -> 'ids') = 'array' then
    select coalesce(array_agg(private.cat_uuid(x, 'ids')), '{}') into v_ids from jsonb_array_elements_text(f -> 'ids') x;
  end if;

  v_sort := lower(coalesce(nullif(btrim(f ->> 'sort'), ''), 'name'));
  if left(v_sort, 1) = '-' then v_desc := true; v_sort := substr(v_sort, 2); end if;
  if v_sort like '%:desc' then v_desc := true; end if;
  v_sort := split_part(v_sort, ':', 1);
  if lower(coalesce(f ->> 'dir', '')) = 'desc' then v_desc := true; end if;
  if v_sort in ('cost', 'margin') and not v_price then v_sort := 'name'; end if;
  v_order := case v_sort
    when 'price'      then 'p.retail_price_usd'
    when 'cost'       then 'p.cost_usd'
    when 'margin'     then '(p.retail_price_usd - p.cost_usd) / nullif(p.retail_price_usd, 0)'
    when 'data'       then 'coalesce(p.data_mb, 2147483647)'
    when 'validity'   then 'p.validity_days'
    when 'updated'    then 'p.updated_at'
    when 'sort_order' then 'p.sort_order'
    when 'status'     then '(case when p.archived_at is not null then 2 when p.is_active then 0 else 1 end)'
    else 'lower(p.name)' end
    || case when v_desc then ' desc' else ' asc' end || ' nulls last, lower(p.name), p.id';
  v_page := greatest(coalesce(private.cat_int(f, 'page'), 1), 1);
  v_size := least(greatest(coalesce(private.cat_int(f, 'page_size'), 50), 1), 1000);

  v_where := format($w$
        ($1::text is null or p.name ilike $1 or coalesce(p.%1$I::text, '') ilike $1 or coalesce(p.destination, '') ilike $1
           or p.id::text = lower($2) or upper($2) = any (p.countries::text[]) or lower($2) = any (p.tags))
    and ($3::text is null or p.coverage::text = $3)
    and ($4::text is null or p.region_key = $4)
    and (case $5::text when 'active' then p.is_active and p.archived_at is null
                       when 'inactive' then not p.is_active and p.archived_at is null
                       when 'archived' then p.archived_at is not null
                       when 'all' then true
                       else p.archived_at is null end)
    and ($6::uuid is null or p.supplier_id = $6)
    and ($7::boolean is null or p.is_featured = $7)
    and ($8::text is null or $8 = any (p.countries::text[]))
    and ($9::boolean is null or (coalesce(p.image_url, '') = '') = $9)
    and ($10::boolean is null or (p.retail_price_usd is null) = $10)
    and ($11::boolean is null or private.cat_low_margin(p.retail_price_usd, p.cost_usd) = $11)
    and ($12::uuid[] is null or p.id = any ($12))$w$, private.cat_sku_col());

  if coalesce(private.cat_bool(f, 'ids_only'), false) then
    execute 'select coalesce(jsonb_agg(x.id), ''[]''::jsonb), count(*) from (select p.id from public.products p where ' || v_where
            || ' order by ' || v_order || ' limit 5000) x'
      into v_idlist, v_total
      using v_like, v_q, v_cov, v_region, v_status, v_sup, v_featured, v_country, v_noimg, v_noprice, v_low, v_ids;
    return jsonb_build_object('ids', v_idlist, 'total', v_total);
  end if;

  execute 'select count(*) from public.products p where ' || v_where into v_total
    using v_like, v_q, v_cov, v_region, v_status, v_sup, v_featured, v_country, v_noimg, v_noprice, v_low, v_ids;
  execute 'select coalesce(jsonb_agg(x.j order by x.rn), ''[]''::jsonb) from ('
          || 'select row_number() over (order by ' || v_order || ') as rn, private.cat_product_json(p, $13) as j '
          || 'from public.products p where ' || v_where || ' order by ' || v_order || ' limit $14 offset $15) x'
    into v_rows
    using v_like, v_q, v_cov, v_region, v_status, v_sup, v_featured, v_country, v_noimg, v_noprice, v_low, v_ids,
          v_price, v_size, (v_page - 1) * v_size;

  return jsonb_build_object('rows', v_rows, 'total', v_total, 'page', v_page, 'page_size', v_size,
                            'pages', greatest(ceil(v_total::numeric / v_size)::integer, 1),
                            'sort', v_sort, 'dir', case when v_desc then 'desc' else 'asc' end,
                            'can_edit', private.admin_has('catalog.edit'), 'can_price', v_price);
end $$;


-- 10.2 Create / update one plan. p = {id?, name, supplier_id, sku, supplier_sku?, destination, coverage | plan_type,
--      countries[], region_key, data_mb (null = unlimited), validity_days, network_speed, network_types[], speed_note,
--      fair_use_gb, retail_price_usd, cost_usd, cost_is_estimate, image_url, description{lang}, tags[], is_featured,
--      sort_order, is_active, reason?, if_updated_at?}.
--      Without id = create (name, supplier_id, coverage, data_mb key and validity_days required). With id = update of
--      the keys that are present. Price fields need pricing.edit. Returns {ok, id, created, changed[], warnings[], product}.
create or replace function public.admin_product_upsert(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_can_price boolean; v_id uuid; v_new boolean := false;
  o public.products; n public.products;
  j_old jsonb := '{}'::jsonb; j_new jsonb; s jsonb := '{}'::jsonb; m jsonb;
  v_sku_col text := private.cat_sku_col(); v_has_ssku boolean;
  v_reason text; v_text text; v_num numeric; v_int integer; v_bool boolean; v_uuid uuid;
  v_cov text; v_countries text[]; v_cols text; v_changed text[]; v_changes jsonb := '{}'::jsonb;
  v_warn text[] := '{}'; k text; v_dup boolean; v_base text; i integer := 0;
begin
  perform private.require_perm('catalog.edit');
  if p is null or jsonb_typeof(p) <> 'object' then raise exception 'invalid_payload' using detail = 'Expected a JSON object.'; end if;
  v_can_price := private.admin_has('pricing.edit');
  v_has_ssku := v_sku_col = 'sku' and private.cat_has_col('supplier_sku');
  v_reason := private.cat_text(p, 'reason', 300);

  v_id := private.cat_uuid(p ->> 'id', 'id');
  if v_id is not null then
    select * into o from public.products where id = v_id for update;
    if not found then raise exception 'product_not_found'; end if;
    j_old := to_jsonb(o);
    if nullif(p ->> 'if_updated_at', '') is not null and o.updated_at is distinct from (p ->> 'if_updated_at')::timestamptz then
      raise exception 'stale_product' using detail = 'This plan was changed by someone else in the meantime. Reload and try again.';
    end if;
  else
    v_new := true; v_id := gen_random_uuid();
    s := jsonb_build_object('id', v_id, 'is_active', false);
  end if;

  -- name
  if p ? 'name' then
    v_text := private.cat_text(p, 'name', 120);
    if char_length(coalesce(v_text, '')) < 3 then raise exception 'invalid_name' using detail = 'Plan name: 3 to 120 characters.'; end if;
    s := s || jsonb_build_object('name', v_text);
  elsif v_new then raise exception 'invalid_name' using detail = 'Plan name is required.';
  end if;

  -- supplier
  if nullif(p ->> 'supplier_id', '') is not null then
    v_uuid := private.cat_uuid(p ->> 'supplier_id', 'supplier_id');
    if not exists (select 1 from public.suppliers x where x.id = v_uuid) then raise exception 'supplier_not_found'; end if;
    s := s || jsonb_build_object('supplier_id', v_uuid);
  elsif v_new then raise exception 'supplier_required' using detail = 'Choose the supplier of the plan.';
  end if;

  -- SKU (A2)
  if p ? 'sku' then
    v_text := private.cat_text(p, 'sku', 80);
    if v_text is null and not v_new then raise exception 'invalid_sku' using detail = 'SKU cannot be empty.'; end if;
    if v_text is not null then s := s || jsonb_build_object(v_sku_col, v_text); end if;
  end if;
  if v_has_ssku and p ? 'supplier_sku' then
    s := s || jsonb_build_object('supplier_sku', private.cat_text(p, 'supplier_sku', 120));
  end if;

  if p ? 'destination' then s := s || jsonb_build_object('destination', private.cat_text(p, 'destination', 80)); end if;

  -- coverage (source of truth) / plan_type
  if nullif(btrim(coalesce(p ->> 'coverage', '')), '') is not null or nullif(btrim(coalesce(p ->> 'plan_type', '')), '') is not null then
    v_cov := lower(nullif(btrim(coalesce(p ->> 'coverage', '')), ''));
    if v_cov is null then
      v_cov := case lower(btrim(p ->> 'plan_type')) when 'local' then 'country' when 'regional' then 'region' when 'global' then 'global' end;
    end if;
    if v_cov is null or v_cov not in ('country', 'region', 'global') then
      raise exception 'invalid_coverage' using detail = 'coverage: country, region or global.';
    end if;
    if nullif(btrim(coalesce(p ->> 'plan_type', '')), '') is not null and lower(btrim(p ->> 'plan_type')) <> private.cat_plan_type(v_cov) then
      raise exception 'invalid_coverage' using detail = 'plan_type must match coverage (country = local, region = regional, global = global).';
    end if;
    s := s || jsonb_build_object('coverage', v_cov, 'plan_type', private.cat_plan_type(v_cov));
  elsif v_new then raise exception 'invalid_coverage' using detail = 'coverage is required: country, region or global.';
  end if;

  if p ? 'countries' then s := s || jsonb_build_object('countries', to_jsonb(private.cat_countries(p -> 'countries')));
  elsif v_new then s := s || jsonb_build_object('countries', '[]'::jsonb);
  end if;

  if p ? 'region_key' then
    v_text := private.cat_text(p, 'region_key', 40);
    if v_text is not null and not exists (select 1 from public.regions r where r.key = v_text) then raise exception 'region_not_found'; end if;
    s := s || jsonb_build_object('region_key', v_text);
  end if;

  -- data / validity
  if p ? 'data_mb' then
    v_int := private.cat_int(p, 'data_mb');
    if v_int is not null and (v_int < 1 or v_int > 10485760) then
      raise exception 'invalid_data' using detail = 'data_mb: 1 to 10485760 MB, or null for unlimited.';
    end if;
    s := s || jsonb_build_object('data_mb', v_int);
  elsif v_new then raise exception 'invalid_data' using detail = 'data_mb is required (null = unlimited).';
  end if;
  if p ? 'validity_days' then
    v_int := private.cat_int(p, 'validity_days');
    if v_int is null or v_int < 1 or v_int > 730 then raise exception 'invalid_validity' using detail = 'validity_days: 1 to 730.'; end if;
    s := s || jsonb_build_object('validity_days', v_int);
  elsif v_new then raise exception 'invalid_validity' using detail = 'validity_days is required.';
  end if;
  if p ? 'fair_use_gb' then
    v_num := private.cat_num(p, 'fair_use_gb');
    if v_num is not null and (v_num <= 0 or v_num > 1000) then raise exception 'invalid_fair_use' using detail = 'fair_use_gb: above 0, max. 1000.'; end if;
    s := s || jsonb_build_object('fair_use_gb', v_num);
  end if;

  if p ? 'network_speed' then s := s || jsonb_build_object('network_speed', private.cat_text(p, 'network_speed', 40)); end if;
  if p ? 'network_types' then s := s || jsonb_build_object('network_types', to_jsonb(private.cat_network_types(p -> 'network_types'))); end if;
  if p ? 'speed_note'    then s := s || jsonb_build_object('speed_note', private.cat_text(p, 'speed_note', 200)); end if;

  -- prices
  if p ? 'retail_price_usd' then
    v_num := round(private.cat_num(p, 'retail_price_usd'), 2);
    if v_num is not null and (v_num <= 0 or v_num > 9999.99) then raise exception 'invalid_price' using detail = 'Sale price: 0.01 to 9999.99 USD.'; end if;
    s := s || jsonb_build_object('retail_price_usd', v_num);
  end if;
  if p ? 'cost_usd' then
    v_num := round(private.cat_num(p, 'cost_usd'), 4);
    if v_num is not null and (v_num < 0 or v_num > 9999.99) then raise exception 'invalid_cost' using detail = 'Cost: 0 to 9999.99 USD.'; end if;
    if v_num is null and exists (select 1 from pg_catalog.pg_attribute a where a.attrelid = 'public.products'::regclass
                                  and a.attname = 'cost_usd' and a.attnotnull) then v_num := 0; end if;
    s := s || jsonb_build_object('cost_usd', v_num);
  end if;
  if p ? 'cost_is_estimate' then s := s || jsonb_build_object('cost_is_estimate', coalesce(private.cat_bool(p, 'cost_is_estimate'), false)); end if;
  foreach k in array array['retail_price_usd', 'cost_usd', 'cost_is_estimate'] loop
    if s ? k then
      if (v_new and jsonb_typeof(s -> k) <> 'null' and s -> k <> 'false'::jsonb and s -> k <> '0'::jsonb)
         or (not v_new and (s -> k) is distinct from (j_old -> k)) then
        if not v_can_price then
          raise exception 'forbidden' using errcode = '42501', detail = 'Missing permission: pricing.edit';
        end if;
      elsif not v_new then s := s - k;                       -- unchanged: nothing to write
      end if;
    end if;
  end loop;

  -- presentation
  if p ? 'image_url'   then s := s || jsonb_build_object('image_url', private.cat_url(p, 'image_url')); end if;
  if p ? 'description' then s := s || jsonb_build_object('description', private.cat_i18n(p -> 'description', 'description', 4000)); end if;
  if p ? 'tags'        then s := s || jsonb_build_object('tags', to_jsonb(private.cat_tags(p -> 'tags'))); end if;
  if p ? 'is_featured' then s := s || jsonb_build_object('is_featured', coalesce(private.cat_bool(p, 'is_featured'), false)); end if;
  if p ? 'sort_order'  then
    v_int := coalesce(private.cat_int(p, 'sort_order'), 100);
    if abs(v_int) > 100000 then raise exception 'invalid_number' using detail = 'sort_order: -100000 to 100000.'; end if;
    s := s || jsonb_build_object('sort_order', v_int);
  end if;
  if p ? 'is_active'   then s := s || jsonb_build_object('is_active', coalesce(private.cat_bool(p, 'is_active'), false)); end if;

  -- cross-field rules on the state after the change
  m := j_old || s;
  v_cov := m ->> 'coverage';
  select coalesce(array_agg(x), '{}') into v_countries from jsonb_array_elements_text(coalesce(m -> 'countries', '[]'::jsonb)) x;
  if v_new or s ? 'countries' or s ? 'coverage' then
    if v_cov = 'country' and cardinality(v_countries) <> 1 then
      raise exception 'invalid_countries' using detail = 'A local plan covers exactly one country.';
    elsif v_cov in ('region', 'global') and cardinality(v_countries) < 2 then
      raise exception 'invalid_countries' using detail = 'A regional or global plan needs at least two countries.';
    end if;
    if v_cov = 'region' and nullif(m ->> 'region_key', '') is null then
      raise exception 'region_required' using detail = 'Choose the region of a regional plan.';
    end if;
  end if;
  if coalesce((m ->> 'is_active')::boolean, false) and (v_new or not coalesce(o.is_active, false) or s ? 'retail_price_usd') then
    if nullif(m ->> 'archived_at', '') is not null then
      raise exception 'product_archived' using detail = 'Restore the plan from the archive before activating it.';
    end if;
    if coalesce((m ->> 'retail_price_usd')::numeric, 0) <= 0 then
      raise exception 'price_required' using detail = 'An active plan needs a sale price.';
    end if;
  end if;

  -- SKU: generate on create when empty ("PS-TR-5GB-30D"), unique per supplier
  if v_new and nullif(s ->> v_sku_col, '') is null then
    v_base := 'PS-' || upper(case v_cov when 'country' then v_countries[1] when 'global' then 'GLOBAL'
                                        else replace(coalesce(m ->> 'region_key', 'REGION'), '_', '') end)
              || '-' || case when (m ->> 'data_mb') is null then 'UNL'
                             when (m ->> 'data_mb')::integer % 1024 = 0 then ((m ->> 'data_mb')::integer / 1024)::text || 'GB'
                             else (m ->> 'data_mb') || 'MB' end
              || '-' || (m ->> 'validity_days') || 'D';
    v_text := v_base;
    loop
      execute format('select exists (select 1 from public.products x where x.supplier_id = $1 and x.%I = $2)', v_sku_col)
        into v_dup using (m ->> 'supplier_id')::uuid, v_text;
      exit when not v_dup;
      i := i + 1; v_text := v_base || '-' || (i + 1)::text;
      if i > 200 then v_text := v_base || '-' || upper(substr(replace(v_id::text, '-', ''), 1, 8)); exit; end if;
    end loop;
    s := s || jsonb_build_object(v_sku_col, v_text);
  elsif s ? v_sku_col or s ? 'supplier_id' then
    execute format('select exists (select 1 from public.products x where x.id <> $1 and x.supplier_id = $2 and x.%I = $3)', v_sku_col)
      into v_dup using v_id, ((j_old || s) ->> 'supplier_id')::uuid, (j_old || s) ->> v_sku_col;
    if v_dup then raise exception 'sku_exists' using detail = 'Another plan of this supplier already uses this SKU.'; end if;
  end if;
  if v_new and v_has_ssku and not s ? 'supplier_sku' then s := s || jsonb_build_object('supplier_sku', s -> v_sku_col); end if;

  -- write: only columns that exist; jsonb_populate_record converts to the column types (A1)
  select string_agg(quote_ident(a.attname::text), ', ' order by a.attnum) into v_cols
    from pg_catalog.pg_attribute a
   where a.attrelid = 'public.products'::regclass and a.attnum > 0 and not a.attisdropped and a.attgenerated = ''
     and s ? a.attname::text;
  perform set_config('catalog.price_reason', coalesce(v_reason, ''), true);
  perform set_config('catalog.price_source', 'admin_product_upsert', true);
  begin
    if v_new then
      execute format('insert into public.products (%1$s) select %1$s from jsonb_populate_record(null::public.products, $1)', v_cols) using s;
    elsif v_cols is not null then
      execute format('update public.products t set (%1$s) = (select %1$s from jsonb_populate_record(null::public.products, $1)) where t.id = $2', v_cols)
        using s, v_id;
    end if;
  exception
    when unique_violation then raise exception 'duplicate_value' using detail = sqlerrm;
    when not_null_violation or check_violation or foreign_key_violation or invalid_text_representation
         or numeric_value_out_of_range or string_data_right_truncation then
      raise exception 'invalid_value' using detail = sqlerrm;
  end;
  perform set_config('catalog.price_reason', '', true);
  perform set_config('catalog.price_source', '', true);

  select * into n from public.products where id = v_id;
  j_new := to_jsonb(n);
  perform private.cat_ensure_destination(n.plan_type, case when cardinality(n.countries) = 1 then upper((n.countries::text[])[1]) end,
                                         n.region_key, private.cat_label(n.destination, n.name));

  if v_new then
    perform private.admin_log('catalog_product_create',
      jsonb_build_object('product_id', v_id, 'name', n.name, 'sku', j_new -> v_sku_col, 'coverage', n.coverage::text,
                         'countries', j_new -> 'countries', 'retail_price_usd', n.retail_price_usd, 'is_active', n.is_active), v_reason);
  else
    select coalesce(array_agg(e.key order by e.key), '{}'),
           coalesce(jsonb_object_agg(e.key, case when e.key = 'description' then jsonb_build_object('changed', true)
                                                 else jsonb_build_object('from', j_old -> e.key, 'to', e.value) end), '{}'::jsonb)
      into v_changed, v_changes
      from jsonb_each(j_new) e
     where e.key not in ('updated_at', 'updated_by') and (j_old -> e.key) is distinct from e.value;
    if cardinality(v_changed) > 0 then
      perform private.admin_log('catalog_product_update',
        jsonb_build_object('product_id', v_id, 'name', n.name, 'changes', v_changes), v_reason);
    end if;
  end if;

  if v_can_price then
    if n.cost_usd > 0 and n.retail_price_usd < n.cost_usd then v_warn := v_warn || 'below_cost'::text;
    elsif private.cat_low_margin(n.retail_price_usd, n.cost_usd) then v_warn := v_warn || 'low_margin'::text; end if;
  end if;
  return jsonb_build_object('ok', true, 'id', v_id, 'created', v_new, 'changed', to_jsonb(coalesce(v_changed, '{}')),
                            'warnings', to_jsonb(v_warn), 'product', private.cat_product_json(n, v_can_price));
end $$;


-- 10.3 Activate / deactivate / archive. Shared core; skipped rows are reported with a reason code.
--      p_op: 'activate' | 'deactivate' | 'archive' | 'restore'.
create or replace function private.cat_set_state(p_ids uuid[], p_op text, p_reason text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare r public.products; v_done uuid[] := '{}'; v_skipped jsonb := '[]'::jsonb; v_why text; v_low integer := 0;
        v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  if p_ids is null or cardinality(p_ids) = 0 then raise exception 'no_products_selected'; end if;
  if cardinality(p_ids) > 5000 then raise exception 'too_many_products' using detail = 'Max. 5000 plans per call.'; end if;
  if p_op = 'archive' and char_length(coalesce(v_reason, '')) < 3 then
    raise exception 'reason_required' using detail = 'Give a reason for archiving (min. 3 characters).';
  end if;
  if char_length(coalesce(v_reason, '')) > 300 then raise exception 'text_too_long' using detail = 'reason: max. 300 characters.'; end if;
  for r in select * from public.products p where p.id = any (p_ids) order by p.id for update loop
    v_why := case
      when p_op = 'activate' and r.archived_at is not null then 'product_archived'
      when p_op = 'activate' and coalesce(r.retail_price_usd, 0) <= 0 then 'price_required'
      when p_op = 'activate' and r.is_active then 'unchanged'
      when p_op = 'deactivate' and not r.is_active then 'unchanged'
      when p_op = 'archive' and r.archived_at is not null then 'unchanged'
      when p_op = 'restore' and r.archived_at is null then 'unchanged'
      end;
    if v_why is not null then
      v_skipped := v_skipped || jsonb_build_object('id', r.id, 'name', r.name, 'reason', v_why);
      continue;
    end if;
    if p_op = 'activate' then
      update public.products set is_active = true where id = r.id;
      if private.cat_low_margin(r.retail_price_usd, r.cost_usd) then v_low := v_low + 1; end if;
    elsif p_op = 'deactivate' then update public.products set is_active = false where id = r.id;
    elsif p_op = 'archive' then update public.products set archived_at = now(), is_active = false where id = r.id;
    elsif p_op = 'restore' then update public.products set archived_at = null where id = r.id;
    else raise exception 'invalid_operation';
    end if;
    v_done := v_done || r.id;
  end loop;
  if cardinality(v_done) > 0 then
    perform private.admin_log('catalog_product_' || p_op,
      jsonb_build_object('count', cardinality(v_done), 'product_ids', to_jsonb(v_done), 'skipped', jsonb_array_length(v_skipped)), v_reason);
  end if;
  return jsonb_build_object('ok', true, 'operation', p_op, 'changed', cardinality(v_done), 'ids', to_jsonb(v_done),
                            'skipped', v_skipped, 'missing', cardinality(p_ids) - cardinality(v_done) - jsonb_array_length(v_skipped),
                            'low_margin', case when private.admin_has('pricing.edit') then v_low end);
end $$;

create or replace function public.admin_product_set_active(p_id uuid, p_active boolean, p_reason text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v jsonb; v_why text;
begin
  perform private.require_perm('catalog.edit');
  if p_id is null or p_active is null then raise exception 'invalid_payload'; end if;
  v := private.cat_set_state(array[p_id], case when p_active then 'activate' else 'deactivate' end, p_reason);
  v_why := v -> 'skipped' -> 0 ->> 'reason';
  if (v ->> 'changed')::integer = 0 and v_why is null then raise exception 'product_not_found'; end if;
  if v_why in ('product_archived', 'price_required') then
    raise exception '%', v_why using detail = case v_why when 'price_required' then 'An active plan needs a sale price.'
                                                         else 'Restore the plan from the archive before activating it.' end;
  end if;
  return v || jsonb_build_object('id', p_id, 'is_active', p_active);
end $$;

create or replace function public.admin_product_bulk_set_active(p_ids uuid[], p_active boolean, p_reason text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_perm('catalog.edit');
  if p_active is null then raise exception 'invalid_payload'; end if;
  return private.cat_set_state(p_ids, case when p_active then 'activate' else 'deactivate' end, p_reason);
end $$;

-- Removal = archive (never deleted). p_archive false = restore (the plan stays inactive until activated).
create or replace function public.admin_product_archive(p_ids uuid[], p_archive boolean default true, p_reason text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_perm('catalog.edit');
  return private.cat_set_state(p_ids, case when coalesce(p_archive, true) then 'archive' else 'restore' end, p_reason);
end $$;


-- 10.4 Bulk price. p_mode: 'set' (retail = value) | 'percent' (retail * (1 + value/100)) |
--      'margin' (target gross margin on the sale price: retail = cost / (1 - value/100)).
--      p_rounding: 'cent' (default) | '0.99' (…ends with .99) | '0.50' | '1.00' (nearest). p_dry_run = preview only.
--      Returns one row per plan with old / new price, margin and warnings; skipped rows carry a reason.
create or replace function public.admin_product_bulk_price(p_ids uuid[], p_mode text, p_value numeric, p_reason text default null,
                                                           p_dry_run boolean default false, p_rounding text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  r record; v_new numeric; v_why text; v_rows jsonb := '[]'::jsonb; v_changed integer := 0; v_skipped integer := 0;
  v_low integer := 0; v_below integer := 0; v_found integer := 0;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), ''); v_round text := coalesce(nullif(btrim(p_rounding), ''), 'cent');
  v_dry boolean := coalesce(p_dry_run, false);
begin
  perform private.require_perm('pricing.edit');
  if p_ids is null or cardinality(p_ids) = 0 then raise exception 'no_products_selected'; end if;
  if cardinality(p_ids) > 5000 then raise exception 'too_many_products' using detail = 'Max. 5000 plans per call.'; end if;
  if p_mode is null or p_mode not in ('set', 'percent', 'margin') then raise exception 'invalid_mode' using detail = 'mode: set, percent or margin.'; end if;
  if v_round not in ('cent', '0.99', '0.50', '1.00') then raise exception 'invalid_rounding' using detail = 'rounding: cent, 0.99, 0.50 or 1.00.'; end if;
  if p_value is null or p_value = 'NaN'::numeric
     or (p_mode = 'set' and (p_value <= 0 or p_value > 9999.99))
     or (p_mode = 'percent' and (p_value < -90 or p_value > 500 or p_value = 0))
     or (p_mode = 'margin' and (p_value < 0 or p_value > 95)) then
    raise exception 'invalid_value' using detail = case p_mode
      when 'set' then 'Fixed price: 0.01 to 9999.99 USD.'
      when 'percent' then 'Percent change: -90 to +500, not 0.'
      else 'Target gross margin: 0 to 95 (% of the sale price).' end;
  end if;
  if not v_dry and char_length(coalesce(v_reason, '')) < 3 then
    raise exception 'reason_required' using detail = 'Give a reason for the price change (min. 3 characters).';
  end if;
  if char_length(coalesce(v_reason, '')) > 300 then raise exception 'text_too_long' using detail = 'reason: max. 300 characters.'; end if;

  if not v_dry then
    perform set_config('catalog.price_reason', v_reason, true);
    perform set_config('catalog.price_source', 'admin_product_bulk_price', true);
  end if;
  for r in select p.id, p.name, p.retail_price_usd as retail, p.cost_usd as cost, p.archived_at, p.is_active
             from public.products p where p.id = any (p_ids) order by lower(p.name), p.id for update loop
    v_found := v_found + 1; v_why := null; v_new := null;
    if r.archived_at is not null then v_why := 'product_archived';
    elsif p_mode = 'set' then v_new := p_value;
    elsif p_mode = 'percent' then
      if r.retail is null then v_why := 'no_price'; else v_new := r.retail * (1 + p_value / 100); end if;
    else
      if coalesce(r.cost, 0) <= 0 then v_why := 'no_cost'; else v_new := r.cost / (1 - p_value / 100); end if;
    end if;
    if v_new is not null then
      v_new := case when p_mode = 'set' then round(v_new, 2)
                    when v_round = '0.99' then greatest(ceil(v_new) - 0.01, 0.99)
                    when v_round = '0.50' then round(v_new * 2) / 2
                    when v_round = '1.00' then round(v_new)
                    else round(v_new, 2) end;
      if v_new <= 0 or v_new > 9999.99 then v_why := 'invalid_price'; v_new := null;
      elsif v_new = r.retail then v_why := 'unchanged';
      end if;
    end if;
    if v_why is null then
      v_changed := v_changed + 1;
      if r.cost > 0 and v_new < r.cost then v_below := v_below + 1;
      elsif private.cat_low_margin(v_new, r.cost) then v_low := v_low + 1; end if;
      if not v_dry then update public.products set retail_price_usd = v_new where id = r.id; end if;
    else v_skipped := v_skipped + 1;
    end if;
    v_rows := v_rows || jsonb_build_object(
      'id', r.id, 'name', r.name, 'is_active', r.is_active, 'cost_usd', r.cost, 'old_price', r.retail,
      'new_price', case when v_why is null then v_new end, 'skipped', v_why,
      'change_pct', case when v_why is null and r.retail > 0 then round(100 * (v_new - r.retail) / r.retail, 1) end,
      'margin_pct', case when v_why is null and r.cost is not null then round(100 * (v_new - r.cost) / v_new, 1) end,
      'low_margin', v_why is null and private.cat_low_margin(v_new, r.cost),
      'below_cost', v_why is null and coalesce(r.cost > 0 and v_new < r.cost, false));
  end loop;
  if not v_dry then
    perform set_config('catalog.price_reason', '', true);
    perform set_config('catalog.price_source', '', true);
    if v_changed > 0 then
      perform private.admin_log('catalog_bulk_price',
        jsonb_build_object('mode', p_mode, 'value', p_value, 'rounding', v_round, 'requested', cardinality(p_ids),
                           'changed', v_changed, 'skipped', v_skipped, 'low_margin', v_low, 'below_cost', v_below,
                           'product_ids', (select coalesce(jsonb_agg(x -> 'id'), '[]'::jsonb) from jsonb_array_elements(v_rows) x
                                            where x ->> 'skipped' is null)), v_reason);
    end if;
  end if;
  return jsonb_build_object('ok', true, 'dry_run', v_dry, 'mode', p_mode, 'value', p_value, 'rounding', v_round,
                            'requested', cardinality(p_ids), 'missing', cardinality(p_ids) - v_found,
                            'changed', v_changed, 'skipped', v_skipped, 'low_margin', v_low, 'below_cost', v_below, 'rows', v_rows);
end $$;


-- 10.5 Duplicate: inactive copy "… (copy)" with a free SKU; the managed fields are copied, the rest gets defaults.
create or replace function public.admin_product_duplicate(p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare o public.products; n public.products; j jsonb; s jsonb; v_id uuid := gen_random_uuid();
        v_sku_col text := private.cat_sku_col(); v_base text; v_sku text; v_name text; v_dup boolean; i integer := 1; v_cols text;
begin
  perform private.require_perm('catalog.edit');
  select * into o from public.products where id = p_id;
  if not found then raise exception 'product_not_found'; end if;
  j := to_jsonb(o);
  select coalesce(jsonb_object_agg(k, j -> k), '{}'::jsonb) into s
    from unnest(array['supplier_id', 'destination', 'coverage', 'plan_type', 'region_key', 'countries', 'data_mb', 'validity_days',
                      'network_speed', 'network_types', 'speed_note', 'fair_use_gb', 'retail_price_usd', 'cost_usd',
                      'cost_is_estimate', 'image_url', 'description', 'tags', 'sort_order']) k
   where j ? k;
  v_name := left(o.name, 110) || ' (copy)';
  v_base := left(coalesce(j ->> v_sku_col, 'PS'), 70) || '-COPY'; v_sku := v_base;
  loop
    execute format('select exists (select 1 from public.products x where x.supplier_id is not distinct from $1 and x.%I = $2)', v_sku_col)
      into v_dup using o.supplier_id, v_sku;
    exit when not v_dup;
    i := i + 1; v_sku := v_base || i::text;
    if i > 200 then v_sku := v_base || '-' || upper(substr(replace(v_id::text, '-', ''), 1, 8)); exit; end if;
  end loop;
  s := s || jsonb_build_object('id', v_id, 'name', v_name, v_sku_col, v_sku, 'is_active', false, 'is_featured', false);
  if v_sku_col = 'sku' and private.cat_has_col('supplier_sku') then s := s || jsonb_build_object('supplier_sku', j -> 'supplier_sku'); end if;
  select string_agg(quote_ident(a.attname::text), ', ' order by a.attnum) into v_cols
    from pg_catalog.pg_attribute a
   where a.attrelid = 'public.products'::regclass and a.attnum > 0 and not a.attisdropped and a.attgenerated = '' and s ? a.attname::text;
  perform set_config('catalog.price_reason', 'copy of ' || o.name, true);
  perform set_config('catalog.price_source', 'admin_product_duplicate', true);
  begin
    execute format('insert into public.products (%1$s) select %1$s from jsonb_populate_record(null::public.products, $1)', v_cols) using s;
  exception when unique_violation then raise exception 'duplicate_value' using detail = sqlerrm;
  end;
  perform set_config('catalog.price_reason', '', true);
  perform set_config('catalog.price_source', '', true);
  select * into n from public.products where id = v_id;
  perform private.admin_log('catalog_product_duplicate', jsonb_build_object('source_id', p_id, 'product_id', v_id, 'name', n.name, 'sku', v_sku));
  return jsonb_build_object('ok', true, 'id', v_id, 'source_id', p_id,
                            'product', private.cat_product_json(n, private.admin_has('pricing.edit')));
end $$;


-- 10.6 Price history of one plan (newest first). Cost columns only with pricing.edit.
create or replace function public.admin_price_history(p_product_id uuid, p_limit integer default 200)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_price boolean; o public.products;
begin
  perform private.require_any_perm(array['catalog.view', 'catalog.edit', 'pricing.edit']);
  v_price := private.admin_has('pricing.edit');
  select * into o from public.products where id = p_product_id;
  if not found then raise exception 'product_not_found'; end if;
  return jsonb_build_object(
    'product', jsonb_build_object('id', o.id, 'name', o.name, 'retail_price_usd', o.retail_price_usd)
               || case when v_price then jsonb_build_object('cost_usd', o.cost_usd) else '{}'::jsonb end,
    'can_price', v_price,
    'rows', coalesce((
      select jsonb_agg(x.j order by x.changed_at desc, x.id desc) from (
        select h.changed_at, h.id,
               jsonb_build_object('id', h.id, 'changed_at', h.changed_at, 'old_retail_usd', h.old_retail_usd,
                                  'new_retail_usd', h.new_retail_usd, 'reason', h.reason, 'source', h.source,
                                  'changed_by_email', (select u.email from auth.users u where u.id = h.changed_by))
               || case when v_price then jsonb_build_object('old_cost_usd', h.old_cost_usd, 'new_cost_usd', h.new_cost_usd)
                       else '{}'::jsonb end as j
          from public.price_history h
         where h.product_id = p_product_id
           and (v_price or h.old_retail_usd is distinct from h.new_retail_usd)
         order by h.changed_at desc, h.id desc
         limit least(greatest(coalesce(p_limit, 200), 1), 1000)) x), '[]'::jsonb));
end $$;


-- 10.7 Numbers for the catalogue header + the lists the forms need (suppliers, regions with country presets).
create or replace function public.admin_catalog_stats()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_price boolean; v jsonb;
begin
  perform private.require_any_perm(array['catalog.view', 'catalog.edit', 'pricing.edit']);
  v_price := private.admin_has('pricing.edit');
  select jsonb_build_object(
      'total', count(*) filter (where p.archived_at is null),
      'active', count(*) filter (where p.is_active and p.archived_at is null),
      'inactive', count(*) filter (where not p.is_active and p.archived_at is null),
      'archived', count(*) filter (where p.archived_at is not null),
      'featured', count(*) filter (where p.is_featured and p.archived_at is null),
      'no_image', count(*) filter (where p.is_active and coalesce(p.image_url, '') = ''),
      'no_price', count(*) filter (where p.archived_at is null and p.retail_price_usd is null),
      'low_margin', case when v_price then count(*) filter (where p.is_active and private.cat_low_margin(p.retail_price_usd, p.cost_usd)) end,
      'by_type', jsonb_build_object('local', count(*) filter (where p.plan_type = 'local' and p.archived_at is null),
                                    'regional', count(*) filter (where p.plan_type = 'regional' and p.archived_at is null),
                                    'global', count(*) filter (where p.plan_type = 'global' and p.archived_at is null)))
    into v from public.products p;
  return v || jsonb_build_object(
    'countries', (select count(distinct c) from public.products p, unnest(p.countries::text[]) c where p.is_active),
    'can_edit', private.admin_has('catalog.edit'), 'can_price', v_price,
    'languages', jsonb_build_array('tr', 'en', 'ar', 'de', 'ru', 'es'),
    'suppliers', coalesce((select jsonb_agg(jsonb_build_object(
                      'id', s.id, 'code', to_jsonb(s) ->> 'code', 'name', to_jsonb(s) ->> 'name', 'status', to_jsonb(s) ->> 'status',
                      'products', (select count(*) from public.products p where p.supplier_id = s.id and p.archived_at is null))
                    order by to_jsonb(s) ->> 'name') from public.suppliers s), '[]'::jsonb),
    'regions', coalesce((select jsonb_agg(jsonb_build_object(
                      'key', r.key, 'names', r.names, 'sort', r.sort, 'icon', r.icon, 'is_active', r.is_active,
                      'products', (select count(*) from public.products p where p.region_key = r.key and p.archived_at is null),
                      'preset_countries', (select to_jsonb(p.countries::text[]) from public.products p
                                            where p.region_key = r.key and p.plan_type in ('regional', 'global') and p.archived_at is null
                                            order by cardinality(p.countries) desc, p.is_active desc, p.id limit 1))
                    order by r.sort, r.key) from public.regions r), '[]'::jsonb));
end $$;


-- 10.8 Destinations & regions for the console (inactive ones included) with plan counts.
create or replace function public.admin_destination_list()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_any_perm(array['catalog.view', 'catalog.edit', 'pricing.edit']);
  return jsonb_build_object(
    'can_edit', private.admin_has('catalog.edit'),
    'destinations', coalesce((
      with st as (
        select p.plan_type,
               case when p.plan_type = 'local' then upper((p.countries::text[])[1]) end as iso2,
               case when p.plan_type <> 'local' then p.region_key end as region_key,
               count(*) filter (where p.archived_at is null) as plans,
               count(*) filter (where p.is_active) as active_plans,
               min(p.retail_price_usd) filter (where p.is_active) as from_price_usd
          from public.products p
         where p.plan_type is not null and (p.plan_type <> 'local' or cardinality(p.countries) = 1)
         group by 1, 2, 3)
      select jsonb_agg(to_jsonb(d) || jsonb_build_object('plans', coalesce(st.plans, 0), 'active_plans', coalesce(st.active_plans, 0),
                                                         'from_price_usd', st.from_price_usd)
                       order by d.is_popular desc, d.sort_order, d.slug)
        from public.destinations d
        left join st on st.plan_type = d.plan_type
                    and ((d.plan_type = 'local' and st.iso2 = d.iso2) or (d.plan_type <> 'local' and st.region_key = d.region_key))), '[]'::jsonb),
    'regions', coalesce((
      select jsonb_agg(to_jsonb(r) || jsonb_build_object(
                 'products', (select count(*) from public.products p where p.region_key = r.key and p.archived_at is null),
                 'destinations', (select count(*) from public.destinations d where d.region_key = r.key))
               order by r.sort, r.key)
        from public.regions r), '[]'::jsonb));
end $$;


-- 10.9 Create / update a destination. p = {slug, iso2, plan_type, region_key, display_names{lang}, hero_image_url,
--      card_image_url, description{lang}, seo{title{lang}, description{lang}}, is_popular, sort_order, is_active}.
--      Unknown slug = create (slug may be omitted: it is built from the English / Turkish name). Present keys are applied.
create or replace function public.admin_destination_upsert(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare o public.destinations; d public.destinations; v_slug text; v_new boolean; v_changed text[]; v_changes jsonb; j_old jsonb; j_new jsonb;
begin
  perform private.require_perm('catalog.edit');
  if p is null or jsonb_typeof(p) <> 'object' then raise exception 'invalid_payload' using detail = 'Expected a JSON object.'; end if;
  v_slug := lower(nullif(btrim(p ->> 'slug'), ''));
  if v_slug is null then
    v_slug := left(private.cat_slug(coalesce(nullif(btrim(p -> 'display_names' ->> 'en'), ''), p -> 'display_names' ->> 'tr')), 64);
  end if;
  if v_slug is null or v_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or char_length(v_slug) > 64 then
    raise exception 'invalid_slug' using detail = 'slug: lower-case letters, digits and single hyphens, max. 64 characters.';
  end if;
  select * into o from public.destinations where slug = v_slug for update;
  v_new := not found;
  if v_new then
    d.slug := v_slug; d.plan_type := 'local'; d.display_names := '{}'::jsonb; d.description := '{}'::jsonb; d.seo := '{}'::jsonb;
    d.is_popular := false; d.sort_order := 100; d.is_active := true;
  else d := o;
  end if;

  if p ? 'plan_type' then
    d.plan_type := lower(nullif(btrim(p ->> 'plan_type'), ''));
    if d.plan_type is null or d.plan_type not in ('local', 'regional', 'global') then
      raise exception 'invalid_plan_type' using detail = 'plan_type: local, regional or global.';
    end if;
  end if;
  if p ? 'iso2' then
    d.iso2 := upper(nullif(btrim(p ->> 'iso2'), ''));
    if d.iso2 is not null and d.iso2 !~ '^[A-Z]{2}$' then raise exception 'invalid_countries' using detail = 'iso2 must be a 2-letter ISO country code.'; end if;
  end if;
  if p ? 'region_key' then
    d.region_key := private.cat_text(p, 'region_key', 40);
    if d.region_key is not null and not exists (select 1 from public.regions r where r.key = d.region_key) then raise exception 'region_not_found'; end if;
  end if;
  if p ? 'display_names'  then d.display_names := private.cat_i18n(p -> 'display_names', 'display_names', 80); end if;
  if p ? 'description'    then d.description := private.cat_i18n(p -> 'description', 'description', 6000); end if;
  if p ? 'seo'            then d.seo := private.cat_seo(p -> 'seo'); end if;
  if p ? 'hero_image_url' then d.hero_image_url := private.cat_url(p, 'hero_image_url'); end if;
  if p ? 'card_image_url' then d.card_image_url := private.cat_url(p, 'card_image_url'); end if;
  if p ? 'is_popular'     then d.is_popular := coalesce(private.cat_bool(p, 'is_popular'), false); end if;
  if p ? 'is_active'      then d.is_active := coalesce(private.cat_bool(p, 'is_active'), true); end if;
  if p ? 'sort_order'     then
    d.sort_order := coalesce(private.cat_int(p, 'sort_order'), 100);
    if abs(d.sort_order) > 100000 then raise exception 'invalid_number' using detail = 'sort_order: -100000 to 100000.'; end if;
  end if;

  if nullif(d.display_names ->> 'en', '') is null and nullif(d.display_names ->> 'tr', '') is null then
    raise exception 'name_required' using detail = 'Give at least a Turkish or an English name.';
  end if;
  if d.plan_type = 'local' then
    if d.iso2 is null then raise exception 'iso2_required' using detail = 'A local destination needs its ISO country code.'; end if;
    if exists (select 1 from public.destinations x where x.plan_type = 'local' and x.iso2 = d.iso2 and x.slug <> d.slug) then
      raise exception 'destination_exists' using detail = format('Country %s already has a destination.', d.iso2);
    end if;
  else
    d.iso2 := null;
    if d.region_key is null then raise exception 'region_required' using detail = 'A regional / global destination needs a region.'; end if;
    if exists (select 1 from public.destinations x where x.plan_type = d.plan_type and x.region_key = d.region_key and x.slug <> d.slug) then
      raise exception 'destination_exists' using detail = format('Region %s already has a %s destination.', d.region_key, d.plan_type);
    end if;
  end if;

  if v_new then
    insert into public.destinations (slug, iso2, display_names, region_key, plan_type, hero_image_url, card_image_url, description,
                                     is_popular, sort_order, seo, is_active, updated_by)
    values (d.slug, d.iso2, d.display_names, d.region_key, d.plan_type, d.hero_image_url, d.card_image_url, d.description,
            d.is_popular, d.sort_order, d.seo, d.is_active, auth.uid());
  else
    update public.destinations x
       set iso2 = d.iso2, display_names = d.display_names, region_key = d.region_key, plan_type = d.plan_type,
           hero_image_url = d.hero_image_url, card_image_url = d.card_image_url, description = d.description,
           is_popular = d.is_popular, sort_order = d.sort_order, seo = d.seo, is_active = d.is_active
     where x.slug = d.slug;
  end if;
  select * into d from public.destinations where slug = v_slug;
  j_new := to_jsonb(d); j_old := case when v_new then '{}'::jsonb else to_jsonb(o) end;
  select coalesce(array_agg(e.key order by e.key), '{}'),
         coalesce(jsonb_object_agg(e.key, case when e.key in ('description', 'seo') then jsonb_build_object('changed', true)
                                               else jsonb_build_object('from', j_old -> e.key, 'to', e.value) end), '{}'::jsonb)
    into v_changed, v_changes
    from jsonb_each(j_new) e
   where e.key not in ('updated_at', 'updated_by', 'created_at') and (j_old -> e.key) is distinct from e.value;
  if v_new then
    perform private.admin_log('catalog_destination_create', jsonb_build_object('slug', d.slug, 'iso2', d.iso2, 'plan_type', d.plan_type,
                              'region_key', d.region_key, 'display_names', d.display_names));
  elsif cardinality(v_changed) > 0 then
    perform private.admin_log('catalog_destination_update', jsonb_build_object('slug', d.slug, 'changes', v_changes));
  end if;
  return jsonb_build_object('ok', true, 'slug', d.slug, 'created', v_new, 'changed', to_jsonb(v_changed), 'destination', j_new);
end $$;


-- 10.10 Create / update a region. p = {key, names{lang}, sort, icon (icon name or https image URL), is_active}.
create or replace function public.admin_region_upsert(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare o public.regions; r public.regions; v_key text; v_new boolean; v_icon text; j_old jsonb; j_new jsonb; v_changed text[]; v_changes jsonb;
begin
  perform private.require_perm('catalog.edit');
  if p is null or jsonb_typeof(p) <> 'object' then raise exception 'invalid_payload' using detail = 'Expected a JSON object.'; end if;
  v_key := lower(nullif(btrim(p ->> 'key'), ''));
  if v_key is null or v_key !~ '^[a-z][a-z0-9_]{1,39}$' then
    raise exception 'invalid_region_key' using detail = 'key: lower-case letters, digits and _, 2 to 40 characters, starting with a letter.';
  end if;
  select * into o from public.regions where key = v_key for update;
  v_new := not found;
  if v_new then r.key := v_key; r.names := '{}'::jsonb; r.sort := 100; r.is_active := true; else r := o; end if;

  if p ? 'names' then r.names := private.cat_i18n(p -> 'names', 'names', 80); end if;
  if p ? 'sort' then
    r.sort := coalesce(private.cat_int(p, 'sort'), 100);
    if abs(r.sort) > 100000 then raise exception 'invalid_number' using detail = 'sort: -100000 to 100000.'; end if;
  end if;
  if p ? 'icon' then
    v_icon := nullif(btrim(p ->> 'icon'), '');
    if v_icon is not null and v_icon !~ '^[a-z0-9][a-z0-9-]{0,39}$' then v_icon := private.cat_url(p, 'icon'); end if;
    r.icon := v_icon;
  end if;
  if p ? 'is_active' then r.is_active := coalesce(private.cat_bool(p, 'is_active'), true); end if;
  if nullif(r.names ->> 'en', '') is null and nullif(r.names ->> 'tr', '') is null then
    raise exception 'name_required' using detail = 'Give at least a Turkish or an English name.';
  end if;

  if v_new then
    insert into public.regions (key, names, sort, icon, is_active, updated_by) values (r.key, r.names, r.sort, r.icon, r.is_active, auth.uid());
  else
    update public.regions x set names = r.names, sort = r.sort, icon = r.icon, is_active = r.is_active where x.key = r.key;
  end if;
  select * into r from public.regions where key = v_key;
  j_new := to_jsonb(r); j_old := case when v_new then '{}'::jsonb else to_jsonb(o) end;
  select coalesce(array_agg(e.key order by e.key), '{}'),
         coalesce(jsonb_object_agg(e.key, jsonb_build_object('from', j_old -> e.key, 'to', e.value)), '{}'::jsonb)
    into v_changed, v_changes
    from jsonb_each(j_new) e
   where e.key not in ('updated_at', 'updated_by', 'created_at') and (j_old -> e.key) is distinct from e.value;
  if v_new then
    perform private.admin_log('catalog_region_create', jsonb_build_object('key', r.key, 'names', r.names));
  elsif cardinality(v_changed) > 0 then
    perform private.admin_log('catalog_region_update', jsonb_build_object('key', r.key, 'changes', v_changes));
  end if;
  return jsonb_build_object('ok', true, 'key', r.key, 'created', v_new, 'changed', to_jsonb(v_changed), 'region', j_new);
end $$;


-- ─────────────────────────────────────────────────────────────────────────────────────
-- 11. GRANTS
-- ─────────────────────────────────────────────────────────────────────────────────────
do $grants$
declare f text;
begin
  -- private helpers: nobody through the API (catalog_image_write_ok keeps its grant from section 9)
  for f in select p.oid::regprocedure::text from pg_proc p
            where p.pronamespace = 'private'::regnamespace and p.proname like 'cat\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
  -- console RPCs: signed-in users only; each checks the permission in its first statement
  foreach f in array array[
    'public.admin_catalog_list(jsonb)', 'public.admin_product_upsert(jsonb)',
    'public.admin_product_set_active(uuid,boolean,text)', 'public.admin_product_bulk_set_active(uuid[],boolean,text)',
    'public.admin_product_archive(uuid[],boolean,text)',
    'public.admin_product_bulk_price(uuid[],text,numeric,text,boolean,text)', 'public.admin_product_duplicate(uuid)',
    'public.admin_price_history(uuid,integer)', 'public.admin_catalog_stats()', 'public.admin_destination_list()',
    'public.admin_destination_upsert(jsonb)', 'public.admin_region_upsert(jsonb)'] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
end
$grants$;

do $done$
begin
  raise notice '050 done: % products (% without region), % regions, % destinations (% regional/global), sku column = %',
    (select count(*) from public.products), (select count(*) from public.products where region_key is null),
    (select count(*) from public.regions), (select count(*) from public.destinations),
    (select count(*) from public.destinations where plan_type <> 'local'), private.cat_sku_col();
end
$done$;

-- =====================================================================================
-- After applying:
--  1. execute_sql supabase/tests/050_catalog_admin_test.sql  -> "CATALOG TESTS PASSED"
--  2. get_advisors(security). Expected INFO only: "RLS enabled, no policy" on price_history (RPC-only, intended).
--  3. Storage: bucket catalog-images is public; check Dashboard -> Storage that it exists with a 3 MB limit.
-- =====================================================================================
