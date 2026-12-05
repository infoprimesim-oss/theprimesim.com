-- 050_catalog_admin_test.sql — run with execute_sql AFTER 050 is applied. begin … rollback: no data left.
-- A failed assertion raises "CATALOG TEST FAILED: …". A clean run ends with the exception
-- "CATALOG TESTS PASSED" (raised on purpose, so the result is visible even when notices are not shown;
-- the transaction is rolled back either way).
begin;

create function pg_temp.ok(c boolean, msg text) returns void language plpgsql as $$
begin if c is not true then raise exception 'CATALOG TEST FAILED: %', msg; end if; end $$;
create function pg_temp.as_user(p_auth uuid, p_aal text) returns void language sql as $$
  select set_config('request.jwt.claims', jsonb_build_object('sub', p_auth, 'role', 'authenticated', 'aal', p_aal)::text, true) $$;
create function pg_temp.mk(p_email text) returns uuid language plpgsql as $$
declare a uuid := gen_random_uuid();
begin
  insert into auth.users (id, email, aud, role, created_at, email_confirmed_at) values (a, p_email, 'authenticated', 'authenticated', now(), now());
  return a;
end $$;
-- error message of a statement, null when it succeeds (runs in a sub-transaction: nothing is kept on error)
create function pg_temp.err(p_sql text) returns text language plpgsql as $$
begin execute p_sql; return null; exception when others then return sqlerrm; end $$;

do $$
declare
  cat uuid := pg_temp.mk('cat-catalog@test.invalid');     -- role catalog: catalog.view/edit + pricing.edit
  sup uuid := pg_temp.mk('cat-support@test.invalid');     -- role support: none of them
  con uuid := pg_temp.mk('cat-content@test.invalid');     -- role content: catalog.view only
  edi uuid := pg_temp.mk('cat-editor@test.invalid');      -- custom role: catalog.view + catalog.edit, NO pricing.edit
  cus uuid := pg_temp.mk('cat-customer@test.invalid');
  v_supplier uuid; v jsonb; r jsonb; e text; n integer; v_id uuid; v_id2 uuid; v_copy uuid; v_draft uuid;
  v_sku_col text := private.cat_sku_col(); v_cols text[]; v_tag text := 'zz-test-' || substr(md5(random()::text), 1, 8);
begin
  insert into public.admin_roles (key, name, permissions, is_system)
  values ('zz_cat_editor', 'Test: katalog (fiyatsız)', array['catalog.view', 'catalog.edit'], false);
  insert into public.admin_users (user_id, role_key) values (cat, 'catalog'), (sup, 'support'), (con, 'content'), (edi, 'zz_cat_editor');
  select id into v_supplier from public.suppliers order by 1 limit 1;
  perform pg_temp.ok(v_supplier is not null, 'a supplier exists');

  -- ── schema ───────────────────────────────────────────────────────────────────────
  select array_agg(a.attname::text order by a.attnum) into v_cols from pg_attribute a
   where a.attrelid = 'public.catalogue'::regclass and a.attnum > 0 and not a.attisdropped;
  perform pg_temp.ok(v_cols[1:8] = array['id','name','coverage','countries','data_mb','validity_days','network_speed','retail_price_usd'],
                     'catalogue: the 8 old columns come first, in order: ' || v_cols::text);
  perform pg_temp.ok(v_cols @> array['plan_type','region_key','image_url','is_featured','sort_order','description','network_types'],
                     'catalogue: new columns appended');
  perform pg_temp.ok(not (v_cols && array['cost_usd','cost_is_estimate','archived_at','updated_by']), 'catalogue: no internal columns');
  perform pg_temp.ok(not exists (select 1 from public.products where plan_type is distinct from private.cat_plan_type(coverage::text)),
                     'every product has plan_type matching coverage');
  perform pg_temp.ok((select count(*) from public.regions where key in ('europe','asia','mena','balkans','africa','latin_america','north_america',
                     'south_america','caribbean','oceania','gcc','central_asia','global')) = 13, '13 regions seeded');
  perform pg_temp.ok((select count(*) from public.destinations where plan_type = 'local') >= 249, 'ISO countries seeded as destinations');
  perform pg_temp.ok((select display_names ->> 'tr' from public.destinations where iso2 = 'DE' and plan_type = 'local') is not null, 'destination names per language');
  perform pg_temp.ok(not exists (select 1 from public.products p where p.plan_type = 'local' and cardinality(p.countries) = 1 and not exists
                     (select 1 from public.destinations d where d.plan_type = 'local' and d.iso2 = upper((p.countries::text[])[1]))),
                     'every local plan has its destination');
  perform pg_temp.ok(exists (select 1 from storage.buckets where id = 'catalog-images' and public), 'bucket catalog-images is public');
  perform pg_temp.ok((select count(*) from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname like 'catalog_images_admin_%') = 3,
                     'storage policies exist');
  perform pg_temp.ok(not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects'
                                  and policyname like 'catalog_images%' and cmd = 'DELETE'), 'no delete policy on catalogue images');

  -- ── grants ───────────────────────────────────────────────────────────────────────
  perform pg_temp.ok(not has_function_privilege('anon', 'public.admin_catalog_list(jsonb)', 'execute')
                     and not has_function_privilege('anon', 'public.admin_product_upsert(jsonb)', 'execute')
                     and not has_function_privilege('anon', 'public.admin_product_bulk_price(uuid[],text,numeric,text,boolean,text)', 'execute'),
                     'anon cannot execute admin RPCs');
  perform pg_temp.ok(not has_function_privilege('authenticated', 'private.cat_set_state(uuid[],text,text)', 'execute'), 'private core not executable');
  perform pg_temp.ok(not has_table_privilege('anon', 'public.price_history', 'select')
                     and not has_table_privilege('authenticated', 'public.price_history', 'select'), 'price_history is RPC only');
  perform pg_temp.ok(not has_column_privilege('anon', 'public.products', 'cost_usd', 'select')
                     and not has_column_privilege('authenticated', 'public.products', 'cost_usd', 'select'), 'cost_usd still hidden from API roles');
  perform pg_temp.ok(has_table_privilege('anon', 'public.destinations_public', 'select') and has_table_privilege('anon', 'public.catalogue', 'select'),
                     'anon reads catalogue and destinations_public');
  perform pg_temp.ok(not has_table_privilege('anon', 'public.destinations', 'insert') and not has_table_privilege('authenticated', 'public.regions', 'update'),
                     'no direct writes on destinations / regions');

  -- ── permissions ──────────────────────────────────────────────────────────────────
  perform pg_temp.as_user(cus, 'aal1');
  e := pg_temp.err('select public.admin_catalog_list(''{}'')');
  perform pg_temp.ok(e = 'forbidden', 'customer cannot list: ' || coalesce(e, 'no error'));
  perform pg_temp.as_user(cat, 'aal1');
  e := pg_temp.err('select public.admin_catalog_stats()');
  perform pg_temp.ok(e = 'mfa_required', 'catalog admin at aal1 needs MFA: ' || coalesce(e, 'no error'));
  perform pg_temp.ok(not private.catalog_image_write_ok(), 'no image upload at aal1');

  perform pg_temp.as_user(sup, 'aal2');
  e := pg_temp.err('select public.admin_catalog_list(''{}'')');
  perform pg_temp.ok(e = 'forbidden', 'support cannot list the catalogue: ' || coalesce(e, 'no error'));
  e := pg_temp.err(format('select public.admin_product_upsert(%L)', jsonb_build_object('name', 'x y z', 'supplier_id', v_supplier)));
  perform pg_temp.ok(e = 'forbidden', 'support cannot create a plan');
  e := pg_temp.err(format('select public.admin_product_set_active(%L, false, null)', gen_random_uuid()));
  perform pg_temp.ok(e = 'forbidden', 'support cannot deactivate');
  e := pg_temp.err(format('select public.admin_product_bulk_price(array[%L]::uuid[], ''set'', 5, ''test'')', gen_random_uuid()));
  perform pg_temp.ok(e = 'forbidden', 'support cannot change prices');
  e := pg_temp.err('select public.admin_destination_upsert(''{"slug":"zz-test"}'')');
  perform pg_temp.ok(e = 'forbidden', 'support cannot edit destinations');
  e := pg_temp.err('select public.admin_region_upsert(''{"key":"zz_test"}'')');
  perform pg_temp.ok(e = 'forbidden', 'support cannot edit regions');
  perform pg_temp.ok(not private.catalog_image_write_ok(), 'support cannot upload images');

  -- content role: view only, cost masked
  perform pg_temp.as_user(con, 'aal2');
  v := public.admin_catalog_list('{"page_size": 5, "sort": "cost"}');
  perform pg_temp.ok(jsonb_array_length(v -> 'rows') >= 1 and (v ->> 'can_price')::boolean = false, 'viewer lists');
  perform pg_temp.ok(not (v -> 'rows' -> 0 ? 'cost_usd') and not (v -> 'rows' -> 0 ? 'margin_pct') and not (v -> 'rows' -> 0 ? 'low_margin'),
                     'cost / margin masked without pricing.edit');
  perform pg_temp.ok(v ->> 'sort' = 'name', 'cost sort refused without pricing.edit');
  perform pg_temp.ok(public.admin_catalog_stats() -> 'low_margin' = 'null'::jsonb, 'stats: low_margin masked');
  e := pg_temp.err(format('select public.admin_product_upsert(%L)', jsonb_build_object('name', 'x y z', 'supplier_id', v_supplier)));
  perform pg_temp.ok(e = 'forbidden', 'viewer cannot create');
  perform pg_temp.ok(not private.catalog_image_write_ok(), 'viewer cannot upload images');

  -- ── catalog role: create ─────────────────────────────────────────────────────────
  perform pg_temp.as_user(cat, 'aal2');
  perform pg_temp.ok(private.catalog_image_write_ok(), 'catalog role may upload images');
  v := public.admin_catalog_stats();
  perform pg_temp.ok((v ->> 'can_edit')::boolean and (v ->> 'can_price')::boolean and jsonb_array_length(v -> 'suppliers') >= 1
                     and jsonb_array_length(v -> 'regions') >= 13 and v -> 'low_margin' <> 'null'::jsonb, 'stats for the catalog role');

  -- validation
  e := pg_temp.err(format('select public.admin_product_upsert(%L)', jsonb_build_object('name', 'ab', 'supplier_id', v_supplier, 'coverage', 'country',
        'countries', array['TR'], 'data_mb', 1024, 'validity_days', 7)));
  perform pg_temp.ok(e = 'invalid_name', 'short name rejected: ' || coalesce(e, 'no error'));
  e := pg_temp.err(format('select public.admin_product_upsert(%L)', jsonb_build_object('name', 'ZZ Test plan', 'coverage', 'country',
        'countries', array['TR'], 'data_mb', 1024, 'validity_days', 7)));
  perform pg_temp.ok(e = 'supplier_required', 'supplier required: ' || coalesce(e, 'no error'));
  e := pg_temp.err(format('select public.admin_product_upsert(%L)', jsonb_build_object('name', 'ZZ Test plan', 'supplier_id', v_supplier, 'coverage', 'planet',
        'countries', array['TR'], 'data_mb', 1024, 'validity_days', 7)));
  perform pg_temp.ok(e = 'invalid_coverage', 'coverage validated: ' || coalesce(e, 'no error'));
  e := pg_temp.err(format('select public.admin_product_upsert(%L)', jsonb_build_object('name', 'ZZ Test plan', 'supplier_id', v_supplier, 'coverage', 'country',
        'countries', array['TR', 'GR'], 'data_mb', 1024, 'validity_days', 7)));
  perform pg_temp.ok(e = 'invalid_countries', 'local plan = one country: ' || coalesce(e, 'no error'));
  e := pg_temp.err(format('select public.admin_product_upsert(%L)', jsonb_build_object('name', 'ZZ Test plan', 'supplier_id', v_supplier, 'coverage', 'country',
        'countries', array['TUR'], 'data_mb', 1024, 'validity_days', 7)));
  perform pg_temp.ok(e = 'invalid_countries', 'ISO2 validated: ' || coalesce(e, 'no error'));
  e := pg_temp.err(format('select public.admin_product_upsert(%L)', jsonb_build_object('name', 'ZZ Test plan', 'supplier_id', v_supplier, 'coverage', 'region',
        'countries', array['TR', 'GR'], 'data_mb', 1024, 'validity_days', 7)));
  perform pg_temp.ok(e = 'region_required', 'regional plan needs a region: ' || coalesce(e, 'no error'));
  e := pg_temp.err(format('select public.admin_product_upsert(%L)', jsonb_build_object('name', 'ZZ Test plan', 'supplier_id', v_supplier, 'coverage', 'country',
        'countries', array['TR'], 'data_mb', 0, 'validity_days', 7)));
  perform pg_temp.ok(e = 'invalid_data', 'data_mb validated: ' || coalesce(e, 'no error'));
  e := pg_temp.err(format('select public.admin_product_upsert(%L)', jsonb_build_object('name', 'ZZ Test plan', 'supplier_id', v_supplier, 'coverage', 'country',
        'countries', array['TR'], 'data_mb', 1024, 'validity_days', 0)));
  perform pg_temp.ok(e = 'invalid_validity', 'validity validated: ' || coalesce(e, 'no error'));
  e := pg_temp.err(format('select public.admin_product_upsert(%L)', jsonb_build_object('name', 'ZZ Test plan', 'supplier_id', v_supplier, 'coverage', 'country',
        'countries', array['TR'], 'data_mb', 1024, 'validity_days', 7, 'retail_price_usd', -1)));
  perform pg_temp.ok(e = 'invalid_price', 'price validated: ' || coalesce(e, 'no error'));
  e := pg_temp.err(format('select public.admin_product_upsert(%L)', jsonb_build_object('name', 'ZZ Test plan', 'supplier_id', v_supplier, 'coverage', 'country',
        'countries', array['TR'], 'data_mb', 1024, 'validity_days', 7, 'image_url', 'javascript:alert(1)')));
  perform pg_temp.ok(e = 'invalid_url', 'image url validated: ' || coalesce(e, 'no error'));
  e := pg_temp.err(format('select public.admin_product_upsert(%L)', jsonb_build_object('name', 'ZZ Test plan', 'supplier_id', v_supplier, 'coverage', 'country',
        'countries', array['TR'], 'data_mb', 1024, 'validity_days', 7, 'description', jsonb_build_object('turkish', 'x'))));
  perform pg_temp.ok(e = 'invalid_language', 'description language validated: ' || coalesce(e, 'no error'));
  e := pg_temp.err(format('select public.admin_product_upsert(%L)', jsonb_build_object('name', 'ZZ Test plan', 'supplier_id', v_supplier, 'coverage', 'country',
        'countries', array['TR'], 'data_mb', 1024, 'validity_days', 7, 'network_types', array['6G'])));
  perform pg_temp.ok(e = 'invalid_network_types', 'network types validated: ' || coalesce(e, 'no error'));
  e := pg_temp.err(format('select public.admin_product_upsert(%L)', jsonb_build_object('name', 'ZZ Test plan', 'supplier_id', v_supplier, 'coverage', 'country',
        'countries', array['TR'], 'data_mb', 1024, 'validity_days', 7, 'is_active', true)));
  perform pg_temp.ok(e = 'price_required', 'active plan needs a price: ' || coalesce(e, 'no error'));

  -- create (unlimited local plan, all fields)
  v := public.admin_product_upsert(jsonb_build_object(
    'name', 'ZZ Testland · Unlimited · 7 days', 'supplier_id', v_supplier, 'destination', 'ZZ Testland', 'coverage', 'country',
    'countries', array['tr'], 'data_mb', null, 'validity_days', '7', 'fair_use_gb', 50, 'network_types', array['5G', '4G'],
    'network_speed', '4G/5G', 'speed_note', 'FUP sonrası 1 Mbps', 'retail_price_usd', '12,50', 'cost_usd', 5, 'cost_is_estimate', true,
    'image_url', 'https://example.supabase.co/storage/v1/object/public/catalog-images/products/x/a.webp',
    'description', jsonb_build_object('tr', ' Türkçe açıklama ', 'en', 'English text', 'de', ''),
    'tags', array['Popular', v_tag, 'popular'], 'is_featured', true, 'sort_order', 5, 'is_active', true, 'reason', 'test create'));
  v_id := (v ->> 'id')::uuid; r := v -> 'product';
  perform pg_temp.ok((v ->> 'created')::boolean and r ->> 'plan_type' = 'local' and r ->> 'coverage' = 'country', 'created local plan');
  perform pg_temp.ok(r -> 'countries' = '["TR"]'::jsonb and r -> 'data_mb' = 'null'::jsonb and (r ->> 'retail_price_usd')::numeric = 12.5, 'values normalised');
  perform pg_temp.ok(r -> 'network_types' = '["4G","5G"]'::jsonb and r -> 'description' = '{"tr":"Türkçe açıklama","en":"English text"}'::jsonb, 'arrays / translations cleaned');
  perform pg_temp.ok(r -> 'tags' = to_jsonb(array['popular', v_tag]) and (r ->> 'is_featured')::boolean and (r ->> 'is_active')::boolean, 'tags deduped, flags set');
  perform pg_temp.ok(r ->> 'sku' = 'PS-TR-UNL-7D' or r ->> 'sku' like 'PS-TR-UNL-7D-%', 'sku generated: ' || coalesce(r ->> 'sku', 'null'));
  perform pg_temp.ok((r ->> 'cost_usd')::numeric = 5 and (r ->> 'margin_pct')::numeric = 60.0 and not (r ->> 'low_margin')::boolean, 'cost + margin for pricing.edit');
  perform pg_temp.ok(r ->> 'region_key' = (select region_key from public.destinations where iso2 = 'TR' and plan_type = 'local'), 'home region filled');
  perform pg_temp.ok((select updated_by from public.products where id = v_id) = cat, 'updated_by recorded');
  perform pg_temp.ok(exists (select 1 from public.price_history h where h.product_id = v_id and h.old_retail_usd is null and h.new_retail_usd = 12.5
                             and h.changed_by = cat and h.reason = 'test create'), 'price history: creation row');
  perform pg_temp.ok(exists (select 1 from public.agent_actions a where a.action = 'catalog_product_create' and a.approved_by = cat
                             and a.input ->> 'product_id' = v_id::text), 'create audited');
  perform pg_temp.ok(exists (select 1 from public.catalogue c where c.id = v_id and c.plan_type = 'local' and c.is_featured), 'new plan visible in catalogue');

  -- duplicate SKU
  e := pg_temp.err(format('select public.admin_product_upsert(%L)', jsonb_build_object('name', 'ZZ Other plan', 'supplier_id', v_supplier, 'coverage', 'country',
        'countries', array['TR'], 'data_mb', 1024, 'validity_days', 7, 'sku', r ->> 'sku')));
  perform pg_temp.ok(e = 'sku_exists', 'duplicate sku rejected: ' || coalesce(e, 'no error'));

  -- list: search, filters, sort, paging
  v := public.admin_catalog_list(jsonb_build_object('q', v_tag));
  perform pg_temp.ok((v ->> 'total')::integer = 1 and v -> 'rows' -> 0 ->> 'id' = v_id::text, 'search by tag');
  v := public.admin_catalog_list(jsonb_build_object('q', 'zz testland', 'coverage', 'local', 'active', true, 'featured', true, 'country', 'tr',
                                                    'supplier', v_supplier, 'region', r ->> 'region_key', 'sort', '-price', 'page', 1, 'page_size', 10));
  perform pg_temp.ok((v ->> 'total')::integer = 1 and v ->> 'dir' = 'desc' and v -> 'rows' -> 0 ? 'cost_usd', 'combined filters');
  perform pg_temp.ok((public.admin_catalog_list(jsonb_build_object('q', v_tag, 'active', 'archived')) ->> 'total')::integer = 0, 'status filter');
  perform pg_temp.ok((public.admin_catalog_list(jsonb_build_object('ids', array[v_id], 'ids_only', true)) -> 'ids') = jsonb_build_array(v_id), 'ids_only');
  v := public.admin_catalog_list('{"page_size": 2, "page": 2, "sort": "margin"}');
  perform pg_temp.ok((v ->> 'page')::integer = 2 and jsonb_array_length(v -> 'rows') <= 2 and v ->> 'sort' = 'margin', 'paging + margin sort');
  e := pg_temp.err('select public.admin_catalog_list(''{"q": "x%_\\\\ '''' ; drop"}'')');
  perform pg_temp.ok(e is null, 'search text is data: ' || coalesce(e, ''));

  -- update: partial, price change with history, low-margin warning
  v := public.admin_product_upsert(jsonb_build_object('id', v_id, 'retail_price_usd', 5.5, 'reason', 'test low margin'));
  perform pg_temp.ok(v -> 'warnings' = '["low_margin"]'::jsonb and v -> 'changed' = '["retail_price_usd"]'::jsonb,
                     'low margin warned (retail < cost * 1.2): ' || (v -> 'warnings')::text || (v -> 'changed')::text);
  perform pg_temp.ok((v -> 'product' ->> 'name') = 'ZZ Testland · Unlimited · 7 days' and (v -> 'product' ->> 'low_margin')::boolean, 'other fields untouched');
  perform pg_temp.ok(exists (select 1 from public.price_history h where h.product_id = v_id and h.old_retail_usd = 12.5 and h.new_retail_usd = 5.5
                             and h.reason = 'test low margin' and h.source = 'admin_product_upsert'), 'price history: update row');
  v := public.admin_product_upsert(jsonb_build_object('id', v_id, 'retail_price_usd', 4));
  perform pg_temp.ok(v -> 'warnings' = '["below_cost"]'::jsonb, 'below cost warned');
  v := public.admin_product_upsert(jsonb_build_object('id', v_id, 'retail_price_usd', 12.5, 'if_updated_at', v -> 'product' -> 'updated_at'));
  perform pg_temp.ok(v -> 'warnings' = '[]'::jsonb, 'no warning at a healthy margin');
  e := pg_temp.err(format('select public.admin_product_upsert(%L)', jsonb_build_object('id', v_id, 'name', 'ZZ changed', 'if_updated_at', '2000-01-01T00:00:00Z')));
  perform pg_temp.ok(e = 'stale_product', 'optimistic lock: ' || coalesce(e, 'no error'));
  e := pg_temp.err(format('select public.admin_product_upsert(%L)', jsonb_build_object('id', gen_random_uuid(), 'name', 'ZZ changed')));
  perform pg_temp.ok(e = 'product_not_found', 'unknown id');

  -- regional plan + destination auto-created for a new region
  v := public.admin_region_upsert('{"key": "zz_testregion", "names": {"tr": "Test bölgesi", "en": "Test region"}, "sort": 999, "icon": "globe"}');
  perform pg_temp.ok((v ->> 'created')::boolean, 'region created');
  e := pg_temp.err('select public.admin_region_upsert(''{"key": "Bad Key", "names": {"en": "x"}}'')');
  perform pg_temp.ok(e = 'invalid_region_key', 'region key validated');
  e := pg_temp.err('select public.admin_region_upsert(''{"key": "zz_noname"}'')');
  perform pg_temp.ok(e = 'name_required', 'region needs a name');
  v := public.admin_product_upsert(jsonb_build_object(
    'name', 'ZZ Test region · 5 GB · 30 days', 'supplier_id', v_supplier, 'plan_type', 'regional', 'region_key', 'zz_testregion',
    'countries', array['GR', 'TR', 'BG'], 'data_mb', 5120, 'validity_days', 30, 'retail_price_usd', 20, 'cost_usd', 10, 'is_active', true));
  v_id2 := (v ->> 'id')::uuid;
  perform pg_temp.ok(v -> 'product' ->> 'coverage' = 'region' and v -> 'product' -> 'countries' = '["BG","GR","TR"]'::jsonb, 'regional plan created');
  perform pg_temp.ok(exists (select 1 from public.destinations d where d.plan_type = 'regional' and d.region_key = 'zz_testregion'
                             and d.slug = 'zz-testregion'), 'regional destination auto-created');
  perform pg_temp.ok(exists (select 1 from public.destinations_public d where d.slug = 'zz-testregion' and d.plan_count = 1 and d.from_price_usd = 20),
                     'destinations_public shows it with count and from-price');

  -- ── bulk price ───────────────────────────────────────────────────────────────────
  e := pg_temp.err(format('select public.admin_product_bulk_price(array[%L]::uuid[], ''double'', 5, ''test'')', v_id));
  perform pg_temp.ok(e = 'invalid_mode', 'bulk: mode validated');
  e := pg_temp.err(format('select public.admin_product_bulk_price(array[%L]::uuid[], ''percent'', -95, ''test'')', v_id));
  perform pg_temp.ok(e = 'invalid_value', 'bulk: value range');
  e := pg_temp.err(format('select public.admin_product_bulk_price(array[%L]::uuid[], ''percent'', 10, null)', v_id));
  perform pg_temp.ok(e = 'reason_required', 'bulk: reason required to apply');
  e := pg_temp.err('select public.admin_product_bulk_price(''{}''::uuid[], ''percent'', 10, ''test'')');
  perform pg_temp.ok(e = 'no_products_selected', 'bulk: selection required');

  select count(*) into n from public.price_history where product_id in (v_id, v_id2);
  v := public.admin_product_bulk_price(array[v_id, v_id2], 'percent', 10, null, true);            -- preview
  perform pg_temp.ok((v ->> 'dry_run')::boolean and (v ->> 'changed')::integer = 2, 'bulk preview');
  perform pg_temp.ok((select retail_price_usd from public.products where id = v_id) = 12.5
                     and (select count(*) from public.price_history where product_id in (v_id, v_id2)) = n, 'preview changes nothing');
  v := public.admin_product_bulk_price(array[v_id, v_id2], 'percent', 10, 'test +10%');
  perform pg_temp.ok((v ->> 'changed')::integer = 2 and (select retail_price_usd from public.products where id = v_id) = 13.75
                     and (select retail_price_usd from public.products where id = v_id2) = 22, 'bulk percent applied');
  perform pg_temp.ok((select count(*) from public.price_history h where h.product_id in (v_id, v_id2) and h.reason = 'test +10%'
                       and h.source = 'admin_product_bulk_price' and h.changed_by = cat) = 2, 'bulk: one history row per plan');
  perform pg_temp.ok(exists (select 1 from public.agent_actions a where a.action = 'catalog_bulk_price' and a.approved_by = cat
                             and a.rationale = 'test +10%' and (a.input ->> 'changed')::integer = 2), 'bulk audited');
  v := public.admin_product_bulk_price(array[v_id, v_id2], 'margin', 50, 'test margin 50');
  perform pg_temp.ok((select retail_price_usd from public.products where id = v_id) = 10 and (select retail_price_usd from public.products where id = v_id2) = 20,
                     'bulk margin: retail = cost / (1 - 0.5)');
  v := public.admin_product_bulk_price(array[v_id, v_id2], 'margin', 10, 'test low', true);
  perform pg_temp.ok((v ->> 'low_margin')::integer = 2 and (v -> 'rows' -> 0 ->> 'low_margin')::boolean, 'bulk preview flags low margin');
  v := public.admin_product_bulk_price(array[v_id], 'percent', 7, 'test round', false, '0.99');
  perform pg_temp.ok((select retail_price_usd from public.products where id = v_id) = 10.99, 'rounding to .99');
  v := public.admin_product_bulk_price(array[v_id, gen_random_uuid()], 'set', 9.9, 'test set');
  perform pg_temp.ok((v ->> 'changed')::integer = 1 and (v ->> 'missing')::integer = 1
                     and (select retail_price_usd from public.products where id = v_id) = 9.9, 'bulk set, unknown id counted');
  v := public.admin_product_bulk_price(array[v_id], 'set', 9.9, 'test same');
  perform pg_temp.ok((v ->> 'changed')::integer = 0 and v -> 'rows' -> 0 ->> 'skipped' = 'unchanged', 'same price = unchanged');

  -- price history RPC
  v := public.admin_price_history(v_id);
  perform pg_temp.ok(jsonb_array_length(v -> 'rows') >= 6 and v -> 'rows' -> 0 ? 'new_cost_usd' and (v -> 'rows' -> 0 ->> 'new_retail_usd')::numeric = 9.9
                     and v -> 'rows' -> 0 ->> 'changed_by_email' = 'cat-catalog@test.invalid', 'price history newest first, with cost');

  -- ── editor without pricing.edit ──────────────────────────────────────────────────
  perform pg_temp.as_user(edi, 'aal2');
  e := pg_temp.err(format('select public.admin_product_upsert(%L)', jsonb_build_object('id', v_id, 'retail_price_usd', 1)));
  perform pg_temp.ok(e = 'forbidden', 'price change needs pricing.edit: ' || coalesce(e, 'no error'));
  e := pg_temp.err(format('select public.admin_product_upsert(%L)', jsonb_build_object('id', v_id, 'cost_usd', 1)));
  perform pg_temp.ok(e = 'forbidden', 'cost change needs pricing.edit');
  e := pg_temp.err(format('select public.admin_product_bulk_price(array[%L]::uuid[], ''set'', 5, ''test'')', v_id));
  perform pg_temp.ok(e = 'forbidden', 'bulk price needs pricing.edit');
  v := public.admin_product_upsert(jsonb_build_object('id', v_id, 'name', 'ZZ Testland · Unlimited · 7 days v2', 'retail_price_usd', 9.9, 'speed_note', null));
  perform pg_temp.ok(v -> 'product' ->> 'name' like '%v2' and not (v -> 'product' ? 'cost_usd') and v -> 'warnings' = '[]'::jsonb,
                     'editor edits content (same price accepted), cost masked');
  v := public.admin_product_upsert(jsonb_build_object('name', 'ZZ Draft plan', 'supplier_id', v_supplier, 'coverage', 'country',
                                                      'countries', array['DE'], 'data_mb', 2048, 'validity_days', 15));
  v_draft := (v ->> 'id')::uuid;
  perform pg_temp.ok(not (v -> 'product' ->> 'is_active')::boolean and v -> 'product' -> 'retail_price_usd' = 'null'::jsonb, 'editor creates an unpriced draft');
  e := pg_temp.err(format('select public.admin_product_set_active(%L, true, null)', v_draft));
  perform pg_temp.ok(e = 'price_required', 'draft without price cannot be activated: ' || coalesce(e, 'no error'));
  v := public.admin_price_history(v_id);
  perform pg_temp.ok(not (v -> 'rows' -> 0 ? 'new_cost_usd') and not (v -> 'product' ? 'cost_usd'), 'price history: cost masked');

  -- activate / deactivate / duplicate / archive
  v := public.admin_product_set_active(v_id, false, 'test off');
  perform pg_temp.ok((v ->> 'changed')::integer = 1 and not (select is_active from public.products where id = v_id), 'deactivated');
  perform pg_temp.ok(not exists (select 1 from public.catalogue c where c.id = v_id), 'inactive plan left the catalogue');
  v := public.admin_product_bulk_set_active(array[v_id, v_id2, v_draft], true, 'test on');
  perform pg_temp.ok((v ->> 'changed')::integer = 1 and jsonb_array_length(v -> 'skipped') = 2, 'bulk activate: 1 changed, 1 unchanged, 1 without price');
  perform pg_temp.ok(exists (select 1 from jsonb_array_elements(v -> 'skipped') x where x ->> 'id' = v_draft::text and x ->> 'reason' = 'price_required'),
                     'bulk activate reports why a row was skipped');

  v := public.admin_product_duplicate(v_id);
  v_copy := (v ->> 'id')::uuid;
  perform pg_temp.ok(v -> 'product' ->> 'name' like '% (copy)' and not (v -> 'product' ->> 'is_active')::boolean
                     and v -> 'product' ->> 'sku' like '%-COPY' and (v -> 'product' ->> 'retail_price_usd')::numeric = 9.9
                     and not (v -> 'product' ->> 'is_featured')::boolean, 'duplicate: inactive copy with a free sku');
  perform pg_temp.ok((select cost_usd from public.products where id = v_copy) = 5, 'duplicate keeps the cost');
  v := public.admin_product_duplicate(v_id);
  perform pg_temp.ok(v -> 'product' ->> 'sku' like '%-COPY2', 'second copy gets the next sku');

  e := pg_temp.err(format('select public.admin_product_archive(array[%L]::uuid[], true, null)', v_id));
  perform pg_temp.ok(e = 'reason_required', 'archive needs a reason');
  v := public.admin_product_archive(array[v_id], true, 'test archive');
  perform pg_temp.ok((v ->> 'changed')::integer = 1 and (select archived_at is not null and not is_active from public.products where id = v_id),
                     'archived = hidden, row kept');
  perform pg_temp.ok(not exists (select 1 from public.catalogue c where c.id = v_id), 'archived plan not in catalogue');
  perform pg_temp.ok((public.admin_catalog_list(jsonb_build_object('q', v_tag)) ->> 'total')::integer = 2
                     and (public.admin_catalog_list(jsonb_build_object('q', v_tag, 'active', 'archived')) ->> 'total')::integer = 1
                     and (public.admin_catalog_list(jsonb_build_object('q', v_tag, 'active', 'all')) ->> 'total')::integer = 3,
                     'archived plans only listed on request');
  e := pg_temp.err(format('select public.admin_product_set_active(%L, true, null)', v_id));
  perform pg_temp.ok(e = 'product_archived', 'archived plan cannot be activated: ' || coalesce(e, 'no error'));
  update public.products set is_active = true where id = v_id;                                   -- e.g. a later import
  perform pg_temp.ok(not (select is_active from public.products where id = v_id), 'archive wins against any writer');
  v := public.admin_product_archive(array[v_id], false, null);
  perform pg_temp.ok((select archived_at is null and not is_active from public.products where id = v_id), 'restore: back as inactive');
  perform pg_temp.ok(exists (select 1 from public.agent_actions a where a.action = 'catalog_product_archive' and a.approved_by = edi and a.rationale = 'test archive'),
                     'archive audited');

  -- ── destinations ─────────────────────────────────────────────────────────────────
  e := pg_temp.err('select public.admin_destination_upsert(''{"slug": "Bad Slug", "display_names": {"en": "x"}}'')');
  perform pg_temp.ok(e = 'invalid_slug', 'slug validated');
  e := pg_temp.err('select public.admin_destination_upsert(''{"slug": "zz-nowhere", "plan_type": "local", "display_names": {"en": "Nowhere"}}'')');
  perform pg_temp.ok(e = 'iso2_required', 'local destination needs iso2');
  e := pg_temp.err('select public.admin_destination_upsert(''{"slug": "zz-turkey-2", "plan_type": "local", "iso2": "TR", "display_names": {"en": "Turkey 2"}}'')');
  perform pg_temp.ok(e = 'destination_exists', 'one destination per country: ' || coalesce(e, 'no error'));
  e := pg_temp.err('select public.admin_destination_upsert(''{"slug": "zz-test-2", "plan_type": "regional", "region_key": "zz_testregion", "display_names": {"en": "x"}}'')');
  perform pg_temp.ok(e = 'destination_exists', 'one regional destination per region');
  v := public.admin_destination_upsert(jsonb_build_object('slug', 'zz-testregion', 'is_popular', true, 'sort_order', 3,
        'display_names', jsonb_build_object('tr', 'Test bölgesi', 'en', 'Test region', 'ar', 'منطقة'),
        'card_image_url', 'https://example.supabase.co/storage/v1/object/public/catalog-images/destinations/zz-testregion/card.webp',
        'description', jsonb_build_object('tr', 'Açıklama'), 'seo', jsonb_build_object('title', jsonb_build_object('tr', 'Başlık'))));
  perform pg_temp.ok(not (v ->> 'created')::boolean and (v -> 'destination' ->> 'is_popular')::boolean
                     and v -> 'destination' -> 'seo' -> 'title' ->> 'tr' = 'Başlık', 'destination updated');
  e := pg_temp.err('select public.admin_destination_upsert(''{"slug": "zz-testregion", "seo": {"keywords": {"tr": "x"}}}'')');
  perform pg_temp.ok(e = 'invalid_seo', 'seo fields validated');
  v := public.admin_destination_list();
  perform pg_temp.ok(exists (select 1 from jsonb_array_elements(v -> 'destinations') x where x ->> 'slug' = 'zz-testregion' and (x ->> 'active_plans')::integer = 1)
                     and exists (select 1 from jsonb_array_elements(v -> 'regions') x where x ->> 'key' = 'zz_testregion' and (x ->> 'products')::integer = 1),
                     'destination list with plan counts');
  v := public.admin_destination_upsert('{"slug": "zz-testregion", "is_active": false}');
  perform pg_temp.ok(not exists (select 1 from public.destinations_public d where d.slug = 'zz-testregion'), 'inactive destination hidden from the public view');

  -- ── what the storefront roles see ────────────────────────────────────────────────
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  set local role anon;
  select count(*) into n from public.catalogue;
  perform pg_temp.ok(n >= 1, 'anon reads catalogue');
  perform pg_temp.ok(exists (select 1 from public.catalogue c where c.id = v_id2 and c.region_key = 'zz_testregion' and c.plan_type = 'regional'),
                     'anon sees the new columns of an active plan');
  perform pg_temp.ok(not exists (select 1 from public.catalogue c where c.id in (v_id, v_draft, v_copy)), 'anon never sees inactive plans');
  select count(*) into n from public.destinations_public;
  perform pg_temp.ok(n >= 1 and (select count(*) from public.regions_public) >= 13, 'anon reads destinations_public / regions_public');
  e := pg_temp.err('select cost_usd from public.products limit 1');
  perform pg_temp.ok(e is not null, 'anon cannot read cost_usd');
  e := pg_temp.err('select * from public.price_history limit 1');
  perform pg_temp.ok(e is not null, 'anon cannot read price_history');
  e := pg_temp.err('update public.destinations set is_popular = true');
  perform pg_temp.ok(e is not null, 'anon cannot write destinations');
  e := pg_temp.err('insert into storage.objects (bucket_id, name) values (''catalog-images'', ''products/x/a.webp'')');
  perform pg_temp.ok(e is not null, 'anon cannot upload');
  reset role;

  -- storage policies as signed-in users
  perform pg_temp.as_user(sup, 'aal2');
  set local role authenticated;
  e := pg_temp.err('insert into storage.objects (bucket_id, name) values (''catalog-images'', ''products/x/support.webp'')');
  perform pg_temp.ok(e is not null, 'support admin cannot upload');
  reset role;
  perform pg_temp.as_user(cat, 'aal2');
  set local role authenticated;
  e := pg_temp.err('insert into storage.objects (bucket_id, name) values (''catalog-images'', ''products/x/ok-1.webp'')');
  perform pg_temp.ok(e is null, 'catalog admin uploads: ' || coalesce(e, ''));
  e := pg_temp.err('insert into storage.objects (bucket_id, name) values (''catalog-images'', ''products/x/evil.svg'')');
  perform pg_temp.ok(e is not null, 'only image extensions');
  e := pg_temp.err('insert into storage.objects (bucket_id, name) values (''catalog-images'', ''../other/a.webp'')');
  perform pg_temp.ok(e is not null, 'only the expected folders');
  delete from storage.objects where bucket_id = 'catalog-images' and name = 'products/x/ok-1.webp';
  perform pg_temp.ok(exists (select 1 from storage.objects where bucket_id = 'catalog-images' and name = 'products/x/ok-1.webp'), 'no delete through the API role');
  reset role;

  raise exception 'CATALOG TESTS PASSED';
end $$;

rollback;
