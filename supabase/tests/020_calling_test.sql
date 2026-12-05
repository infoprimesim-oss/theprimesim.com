-- 020_calling_test.sql — run with execute_sql AFTER 020_calling.sql is applied.
-- Everything happens inside begin … rollback: no test data is left behind.
-- Identity is faked through request.jwt.claims. Any failed assertion raises "CALL TEST FAILED: …".
-- A clean run ends with the exception 'CALL TESTS PASSED' (raised on purpose so execute_sql shows it;
-- the transaction is rolled back either way).
begin;

create temp table ct (k text primary key, v text) on commit drop;
grant all on ct to public;

create function pg_temp.ok(c boolean, msg text) returns void language plpgsql as $$
begin if c is not true then raise exception 'CALL TEST FAILED: %', msg; end if; end $$;
create function pg_temp.put(k text, v anyelement) returns void language sql as $$
  insert into ct values (k, v::text) on conflict (k) do update set v = excluded.v $$;
create function pg_temp.get(k text) returns text language sql as $$ select v from ct where k = $1 $$;
create function pg_temp.uid(k text) returns uuid language sql as $$ select v::uuid from ct where k = 'uid:' || $1 $$;
create function pg_temp.cid(k text) returns uuid language sql as $$ select v::uuid from ct where k = 'cid:' || $1 $$;
create function pg_temp.as_user(p_name text) returns void language sql as $$
  select set_config('request.jwt.claims',
    jsonb_build_object('sub', (select v from ct where k = 'uid:' || p_name), 'role', 'authenticated')::text, true) $$;
create function pg_temp.as_anon() returns void language sql as $$
  select set_config('request.jwt.claims', '{"role":"anon"}', true) $$;
create function pg_temp.as_service() returns void language sql as $$
  select set_config('request.jwt.claims', '{"role":"service_role"}', true) $$;
create function pg_temp.mkuser(p_name text, p_country text default null) returns uuid language plpgsql as $$
declare a uuid := gen_random_uuid(); c uuid; v_email text := 'call-' || p_name || '@test.invalid';
begin
  insert into auth.users (id, email, aud, role, created_at) values (a, v_email, 'authenticated', 'authenticated', now());
  select id into c from public.customers where auth_user_id = a;
  if c is null then
    insert into public.customers (tenant_id, auth_user_id, email, full_name)
    values ((select tenant_id from public.customers where tenant_id is not null limit 1), a, v_email, initcap(p_name) || ' Test')
    returning id into c;
  end if;
  update public.customers set country_iso2 = p_country where id = c;
  perform pg_temp.put('uid:' || p_name, a); perform pg_temp.put('cid:' || p_name, c);
  return c;
end $$;
create function pg_temp.expect_error(p_sql text, p_code text) returns void language plpgsql as $$
begin
  execute p_sql;
  raise exception 'CALL TEST FAILED: expected error % from: %', p_code, p_sql;
exception when others then
  if sqlerrm like 'CALL TEST FAILED%' or sqlerrm not like '%' || p_code || '%' then
    raise exception 'CALL TEST FAILED: expected % got "%" from: %', p_code, sqlerrm, p_sql;
  end if;
end $$;
create function pg_temp.status(p_id uuid) returns text language sql as $$
  select status from public.call_sessions where id = p_id $$;
create function pg_temp.msgs(p_topic text, p_event text) returns int language sql as $$
  select count(*)::int from realtime.messages where topic = p_topic and event = p_event $$;

-- ───────── setup ─────────
do $$
begin
  perform private.call_setting_set('calling_enabled', 'true'::jsonb);
  perform private.call_setting_set('calling_blocked_countries', '["AE"]'::jsonb);
  perform private.call_setting_set('calling_max_starts_per_hour', '1000'::jsonb);
  perform private.call_setting_set('calling_ring_seconds', '45'::jsonb);
  perform pg_temp.mkuser('alice', 'TR');
  perform pg_temp.mkuser('bob', 'DE');
  perform pg_temp.mkuser('carol', null);
  perform pg_temp.mkuser('dave', 'AE');     -- home country UAE
  perform pg_temp.mkuser('eve', 'TR');      -- will be non-discoverable
  perform pg_temp.mkuser('frank', 'TR');    -- rate limit
  perform pg_temp.mkuser('nohandle', 'TR');
end $$;

-- ───────── 1. handle rules ─────────
do $$
declare r jsonb;
begin
  perform pg_temp.as_anon();
  perform pg_temp.expect_error('select public.my_call_profile()', 'not_authenticated');
  perform pg_temp.expect_error($q$select public.set_my_handle('anon_x', 'X')$q$, 'not_authenticated');

  perform pg_temp.as_user('alice');
  perform pg_temp.ok((public.my_call_profile() ->> 'handle') is null, 'no handle before onboarding');
  perform pg_temp.expect_error($q$select public.set_my_handle('ab', 'A')$q$, 'invalid_handle');
  perform pg_temp.expect_error($q$select public.set_my_handle('this_handle_is_way_too_long', 'A')$q$, 'invalid_handle');
  perform pg_temp.expect_error($q$select public.set_my_handle('al ice', 'A')$q$, 'invalid_handle');
  perform pg_temp.expect_error($q$select public.set_my_handle('al-ice', 'A')$q$, 'invalid_handle');
  perform pg_temp.expect_error($q$select public.set_my_handle('.alice', 'A')$q$, 'invalid_handle');
  perform pg_temp.expect_error($q$select public.set_my_handle('al..ice', 'A')$q$, 'invalid_handle');
  perform pg_temp.expect_error($q$select public.set_my_handle('admin', 'A')$q$, 'handle_reserved');
  perform pg_temp.expect_error($q$select public.set_my_handle('primesim_help', 'A')$q$, 'handle_reserved');
  r := public.set_my_handle('@Alice.Test', '  Alice <b>T</b>  ');
  perform pg_temp.ok(r ->> 'handle' = 'alice.test', 'handle normalised to lowercase without @: ' || r::text);
  perform pg_temp.ok(r ->> 'display_name' = 'Alice bT/b', 'display name stripped of <>: ' || (r ->> 'display_name'));
  r := public.set_my_handle('alice', null);
  perform pg_temp.ok(r ->> 'handle' = 'alice' and r ->> 'display_name' = 'Alice bT/b', 'handle change keeps display name');
  perform pg_temp.ok((public.my_call_profile() ->> 'handle') = 'alice', 'profile shows handle');

  perform pg_temp.as_user('bob');   perform public.set_my_handle('bob', 'Bob');
  perform pg_temp.expect_error($q$select public.set_my_handle('ALICE', 'Fake')$q$, 'handle_taken');
  perform pg_temp.as_user('carol'); perform public.set_my_handle('carol', 'Carol');
  perform pg_temp.as_user('dave');  perform public.set_my_handle('dave', 'Dave');
  perform pg_temp.as_user('eve');   perform public.set_my_handle('eve', 'Eve', false);
  perform pg_temp.as_user('frank'); perform public.set_my_handle('frank', 'Frank');

  perform pg_temp.as_user('nohandle');
  perform pg_temp.expect_error($q$select public.start_call('bob', 'audio', 'TR')$q$, 'handle_required');
end $$;

-- ───────── 2. find_user privacy ─────────
do $$
declare r jsonb;
begin
  perform pg_temp.as_user('alice');
  r := public.find_user('@BOB');
  perform pg_temp.ok(r ->> 'handle' = 'bob' and r ->> 'display_name' = 'Bob', 'exact match found');
  perform pg_temp.ok((select array_agg(k order by k) from jsonb_object_keys(r) k) = array['display_name','handle'],
                     'find_user returns only handle + display_name: ' || r::text);
  perform pg_temp.ok(r::text not like '%@test.invalid%', 'no e-mail leaked');
  perform pg_temp.ok(public.find_user('bo') is null, 'no prefix match');
  perform pg_temp.ok(public.find_user('b%') is null, 'no wildcard match');
  perform pg_temp.ok(public.find_user('eve') is null, 'non-discoverable user not found');
  perform pg_temp.ok(public.find_user('alice') is null, 'self not returned');
  perform pg_temp.expect_error($q$select public.add_contact('eve')$q$, 'user_not_found');
  perform pg_temp.expect_error($q$select public.start_call('eve', 'audio', 'TR')$q$, 'user_not_found');
  -- eve adds alice → alice may now see / add / call eve
  perform pg_temp.as_user('eve');
  perform pg_temp.ok((public.add_contact('alice') ->> 'handle') = 'alice', 'eve adds alice');
  perform pg_temp.as_user('alice');
  perform pg_temp.ok((public.find_user('eve') ->> 'handle') = 'eve', 'non-discoverable visible to people they added');
  perform pg_temp.ok((public.add_contact('bob') ->> 'display_name') = 'Bob', 'alice adds bob');
  perform public.add_contact('bob');  -- idempotent
  perform pg_temp.ok(jsonb_array_length(public.my_contacts()) = 1, 'one contact for alice');
  perform pg_temp.expect_error($q$select public.add_contact('alice')$q$, 'cannot_add_self');
end $$;

-- ───────── 3. state transitions ─────────
do $$
declare r jsonb; s1 uuid; s2 uuid; s3 uuid; n int;
begin
  perform pg_temp.as_user('alice');
  perform pg_temp.expect_error($q$select public.start_call('bob', 'fax', 'TR')$q$, 'invalid_kind');
  perform pg_temp.expect_error($q$select public.start_call('alice', 'audio', 'TR')$q$, 'cannot_call_self');
  perform pg_temp.expect_error($q$select public.start_call('nobody_here', 'audio', 'TR')$q$, 'user_not_found');

  -- ring → accept → hang up
  r := public.start_call('bob', 'video', 'TR');
  perform pg_temp.ok((r ->> 'ok')::boolean and r ->> 'status' = 'ringing', 'call rings: ' || r::text);
  s1 := (r ->> 'session_id')::uuid; perform pg_temp.put('s1', s1);
  perform pg_temp.ok(r ->> 'topic' = 'call:' || s1 and r ->> 'kind' = 'video', 'topic + kind returned');
  perform pg_temp.ok(pg_temp.msgs('user:' || pg_temp.uid('bob'), 'incoming_call') = 1, 'ring pushed to callee inbox');
  perform pg_temp.ok((select payload -> 'from' ->> 'handle' from realtime.messages
                       where topic = 'user:' || pg_temp.uid('bob') and event = 'incoming_call') = 'alice', 'ring payload has caller handle');
  perform pg_temp.ok((select caller_country from public.call_sessions where id = s1) = 'TR', 'caller country recorded');
  perform pg_temp.expect_error(format('select public.answer_call(%L, true)', s1), 'call_not_found');  -- caller cannot answer

  perform pg_temp.as_user('carol');
  perform pg_temp.expect_error(format('select public.answer_call(%L, true)', s1), 'call_not_found');
  perform pg_temp.expect_error(format('select public.end_call(%L)', s1), 'call_not_found');
  perform pg_temp.expect_error(format('select public.call_status(%L)', s1), 'call_not_found');
  -- busy: bob is being rung by alice
  r := public.start_call('bob', 'audio', 'TR');
  perform pg_temp.ok(not (r ->> 'ok')::boolean and r ->> 'error' = 'busy', 'busy while callee rings: ' || r::text);

  perform pg_temp.as_user('bob');
  r := public.answer_call(s1, true, 'DE');
  perform pg_temp.ok((r ->> 'ok')::boolean and r ->> 'status' = 'accepted' and r -> 'peer' ->> 'handle' = 'alice', 'accepted: ' || r::text);
  perform pg_temp.ok(pg_temp.msgs('call:' || s1, 'call_state') = 1, 'accept pushed to call topic');
  r := public.answer_call(s1, true);
  perform pg_temp.ok(not (r ->> 'ok')::boolean and r ->> 'status' = 'accepted', 'second answer is a no-op');
  perform pg_temp.ok(public.call_status(s1) ->> 'role' = 'callee', 'call_status for callee');

  perform pg_temp.as_user('alice');
  r := public.end_call(s1, 'hangup');
  perform pg_temp.ok(r ->> 'status' = 'ended' and r ->> 'reason' = 'hangup', 'ended: ' || r::text);
  r := public.end_call(s1, 'hangup');
  perform pg_temp.ok(r ->> 'status' = 'ended', 'end is idempotent');

  -- ring → decline
  r := public.start_call('bob', 'audio', 'TR'); s2 := (r ->> 'session_id')::uuid;
  perform pg_temp.as_user('bob');
  r := public.answer_call(s2, false);
  perform pg_temp.ok(pg_temp.status(s2) = 'declined', 'declined');
  perform pg_temp.ok(pg_temp.msgs('user:' || pg_temp.uid('bob'), 'call_cancelled') >= 1, 'decline also clears callee inbox');

  -- ring → caller cancels → missed/cancelled
  perform pg_temp.as_user('alice');
  r := public.start_call('bob', 'audio', 'TR'); s3 := (r ->> 'session_id')::uuid;
  r := public.end_call(s3);
  perform pg_temp.ok(pg_temp.status(s3) = 'missed' and r ->> 'reason' = 'cancelled', 'caller cancel = missed/cancelled');

  -- ring → callee hangs up → declined
  r := public.start_call('bob', 'audio', 'TR'); s3 := (r ->> 'session_id')::uuid;
  perform pg_temp.as_user('bob'); perform public.end_call(s3, 'hangup');
  perform pg_temp.ok(pg_temp.status(s3) = 'declined', 'callee hang-up while ringing = declined');

  -- ring expires → answer returns missed
  perform pg_temp.as_user('alice');
  r := public.start_call('bob', 'audio', 'TR'); s3 := (r ->> 'session_id')::uuid;
  update public.call_sessions set created_at = now() - interval '60 seconds' where id = s3;
  perform pg_temp.as_user('bob');
  r := public.answer_call(s3, true);
  perform pg_temp.ok(not (r ->> 'ok')::boolean and r ->> 'status' = 'missed', 'late answer → missed: ' || r::text);

  -- sweep
  perform pg_temp.as_user('alice');
  r := public.start_call('bob', 'audio', 'TR'); s3 := (r ->> 'session_id')::uuid;
  update public.call_sessions set created_at = now() - interval '46 seconds' where id = s3;
  n := private.sweep_calls();
  perform pg_temp.ok(n >= 1 and pg_temp.status(s3) = 'missed'
                     and (select end_reason from public.call_sessions where id = s3) = 'no_answer', 'sweep marks missed');

  -- accepted call left open > 4 h is closed by the sweep
  r := public.start_call('bob', 'audio', 'TR'); s3 := (r ->> 'session_id')::uuid;
  perform pg_temp.as_user('bob'); perform public.answer_call(s3, true);
  update public.call_sessions set answered_at = now() - interval '5 hours' where id = s3;
  perform private.sweep_calls();
  perform pg_temp.ok(pg_temp.status(s3) = 'ended', 'stale accepted call ended by sweep');

  -- one call at a time: a new call supersedes the caller's ringing one
  perform pg_temp.as_user('alice');
  r := public.start_call('bob', 'audio', 'TR'); s2 := (r ->> 'session_id')::uuid;
  r := public.start_call('carol', 'audio', 'TR'); s3 := (r ->> 'session_id')::uuid;
  perform pg_temp.ok(pg_temp.status(s2) = 'missed' and pg_temp.status(s3) = 'ringing', 'previous ringing call superseded');
  perform public.end_call(s3);
  perform pg_temp.ok(jsonb_array_length(public.my_recent_calls(100)) >= 8, 'recent calls listed');
  perform pg_temp.ok((public.my_recent_calls(1) -> 0 -> 'peer' ->> 'handle') = 'carol', 'newest first with peer handle');
  perform pg_temp.ok((public.my_recent_calls(100))::text not like '%@test.invalid%', 'no e-mail in recent calls');
end $$;

-- ───────── 4. blocking ─────────
do $$
declare r jsonb; s uuid; s_live uuid; n_before int;
begin
  -- live call is ended when the callee blocks
  perform pg_temp.as_user('alice');
  r := public.start_call('bob', 'audio', 'TR'); s_live := (r ->> 'session_id')::uuid;
  perform pg_temp.as_user('bob');
  select jsonb_array_length(public.my_recent_calls(100)) into n_before;
  r := public.block_contact('alice');
  perform pg_temp.ok((r ->> 'blocked')::boolean, 'bob blocks alice');
  perform pg_temp.ok(pg_temp.status(s_live) = 'declined', 'block ends the ringing call');

  perform pg_temp.as_user('alice');
  perform pg_temp.ok(public.find_user('bob') is null, 'blocked user cannot find blocker');
  r := public.start_call('bob', 'audio', 'TR');
  perform pg_temp.ok(not (r ->> 'ok')::boolean and r ->> 'error' = 'unavailable', 'call to blocker refused silently: ' || r::text);
  s := (r ->> 'session_id')::uuid;
  perform pg_temp.ok(pg_temp.status(s) = 'blocked', 'session recorded as blocked');
  perform pg_temp.ok(pg_temp.msgs('user:' || pg_temp.uid('bob'), 'incoming_call')
                     = (select count(*) from public.call_sessions where callee_id = pg_temp.cid('bob') and status <> 'blocked' and end_reason is distinct from 'busy'),
                     'no ring for blocked attempt');

  perform pg_temp.as_user('bob');
  perform pg_temp.ok(jsonb_array_length(public.my_recent_calls(100)) = n_before, 'blocked attempt hidden from callee history');
  perform pg_temp.ok((select (c ->> 'blocked')::boolean from jsonb_array_elements(public.my_contacts()) c where c ->> 'handle' = 'alice'),
                     'blocked contact listed as blocked');
  r := public.start_call('alice', 'audio', 'DE');
  perform pg_temp.ok(r ->> 'error' = 'unavailable', 'blocker cannot call the blocked user either');
  perform pg_temp.ok(not public.remove_contact('alice'), 'remove_contact keeps the block');
  perform public.block_contact('alice', false);
  perform pg_temp.as_user('alice');
  r := public.start_call('bob', 'audio', 'TR');
  perform pg_temp.ok((r ->> 'ok')::boolean, 'unblocked → call rings');
  perform public.end_call((r ->> 'session_id')::uuid);
  perform pg_temp.expect_error($q$select public.block_contact('alice')$q$, 'cannot_block_self');
  perform pg_temp.expect_error($q$select public.block_contact('nobody_here')$q$, 'user_not_found');
end $$;

-- ───────── 5. UAE block ─────────
do $$
declare r jsonb;
begin
  perform pg_temp.as_user('alice');
  r := public.start_call('carol', 'audio', 'ae');
  perform pg_temp.ok(not (r ->> 'ok')::boolean and r ->> 'error' = 'calling_unavailable_region', 'client country AE blocked: ' || r::text);
  perform pg_temp.ok(pg_temp.status((r ->> 'session_id')::uuid) = 'blocked'
                     and (select caller_country from public.call_sessions where id = (r ->> 'session_id')::uuid) = 'AE', 'logged as region block');
  perform pg_temp.ok(pg_temp.msgs('user:' || pg_temp.uid('carol'), 'incoming_call')
                     = (select count(*) from public.call_sessions where callee_id = pg_temp.cid('carol') and status <> 'blocked' and end_reason is distinct from 'busy'),
                     'no ring for region-blocked call');

  perform pg_temp.as_user('dave');   -- home country AE, no other signal
  perform pg_temp.ok((public.my_call_profile() ->> 'region_blocked')::boolean, 'profile shows region block for AE home');
  r := public.start_call('carol', 'audio', null);
  perform pg_temp.ok(r ->> 'error' = 'calling_unavailable_region', 'home country AE blocked without other signal');

  -- server-observed IP country wins over a forged client country
  perform pg_temp.as_service();
  r := public.svc_calling_check(pg_temp.uid('alice'), 'AE');
  perform pg_temp.ok((r ->> 'blocked')::boolean and r ->> 'ip_country' = 'AE', 'svc check reports block: ' || r::text);
  perform pg_temp.as_user('alice');
  r := public.start_call('carol', 'audio', 'TR');
  perform pg_temp.ok(r ->> 'error' = 'calling_unavailable_region', 'IP country AE blocks even with client TR');
  perform pg_temp.expect_error(format('select public.svc_calling_check(%L, %L)', pg_temp.uid('alice'), 'TR'), 'forbidden');
  perform pg_temp.as_service();
  r := public.svc_calling_check(pg_temp.uid('alice'), 'TR');
  perform pg_temp.ok(not (r ->> 'blocked')::boolean and (r ->> 'enabled')::boolean, 'TR not blocked');

  -- callee in AE cannot accept
  perform pg_temp.as_user('alice');
  r := public.start_call('carol', 'audio', 'TR');
  perform pg_temp.as_user('carol');
  r := public.answer_call((r ->> 'session_id')::uuid, true, 'AE');
  perform pg_temp.ok(r ->> 'error' = 'calling_unavailable_region', 'callee in AE cannot accept: ' || r::text);

  -- block list is a setting
  perform private.call_setting_set('calling_blocked_countries', '["AE","XK"]'::jsonb);
  perform pg_temp.as_user('alice');
  perform pg_temp.ok(public.start_call('carol', 'audio', 'XK') ->> 'error' = 'calling_unavailable_region', 'setting-driven block list');
  perform private.call_setting_set('calling_blocked_countries', '["AE"]'::jsonb);

  -- kill switch
  perform private.call_setting_set('calling_enabled', 'false'::jsonb);
  perform pg_temp.ok(public.start_call('carol', 'audio', 'TR') ->> 'error' = 'calling_disabled', 'calling_enabled=false');
  perform private.call_setting_set('calling_enabled', 'true'::jsonb);
end $$;

-- ───────── 6. rate limit ─────────
do $$
declare r jsonb; i int;
begin
  perform private.call_setting_set('calling_max_starts_per_hour', '3'::jsonb);
  perform pg_temp.as_user('frank');
  for i in 1..3 loop
    r := public.start_call('carol', 'audio', 'TR');
    perform pg_temp.ok((r ->> 'ok')::boolean, 'start ' || i || ' within limit: ' || r::text);
    perform public.end_call((r ->> 'session_id')::uuid);
  end loop;
  r := public.start_call('carol', 'audio', 'TR');
  perform pg_temp.ok(not (r ->> 'ok')::boolean and r ->> 'error' = 'rate_limited', '4th start refused: ' || r::text);
  r := public.start_call('carol', 'audio', 'TR');
  perform pg_temp.ok(r ->> 'error' = 'rate_limited', '5th start refused');
  perform pg_temp.ok((select count(*) from public.agent_actions where action = 'call_rate_limited'
                       and input ->> 'customer_id' = pg_temp.cid('frank')::text) = 1, 'breach logged once to agent_actions');
  perform pg_temp.ok((select count(*) from public.call_sessions where caller_id = pg_temp.cid('frank')) = 3, 'refused starts create no session');
  perform private.call_setting_set('calling_max_starts_per_hour', '1000'::jsonb);
end $$;

-- ───────── 7. RLS isolation (tables + Realtime channels) ─────────
do $$
declare
  s uuid; s_old uuid := pg_temp.get('s1')::uuid; r jsonb; n int; ok boolean;
  a uuid := pg_temp.uid('alice'); b uuid := pg_temp.uid('bob'); c uuid := pg_temp.uid('carol');
  ca uuid := pg_temp.cid('alice');
begin
  perform pg_temp.as_user('alice');
  r := public.start_call('bob', 'audio', 'TR'); s := (r ->> 'session_id')::uuid;
  perform pg_temp.ok(s is not null, 'live session for RLS test');

  -- tables: carol sees nothing of alice/bob
  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', jsonb_build_object('sub', c, 'role', 'authenticated')::text, true);
  select count(*) into n from public.call_sessions where id = s;
  if n <> 0 then raise exception 'CALL TEST FAILED: carol can read alice/bob session'; end if;
  select count(*) into n from public.user_handles;
  if n <> 1 then raise exception 'CALL TEST FAILED: carol sees % handle rows (expected own 1)', n; end if;
  select count(*) into n from public.contacts where owner_id = ca;
  if n <> 0 then raise exception 'CALL TEST FAILED: carol can read alice contacts'; end if;
  begin
    insert into public.call_sessions (caller_id, callee_id, caller_uid, callee_uid) values (ca, ca, c, c);
    raise exception 'CALL TEST FAILED: direct insert into call_sessions allowed';
  exception when insufficient_privilege then null;
  end;
  -- carol cannot read alice's handle row directly either
  select count(*) into n from public.user_handles where customer_id = ca;
  if n <> 0 then raise exception 'CALL TEST FAILED: carol reads alice handle row'; end if;

  -- realtime: carol cannot join / send on call:<s>
  perform set_config('realtime.topic', 'call:' || s, true);
  select count(*) into n from realtime.messages where topic = 'call:' || s;
  if n <> 0 then raise exception 'CALL TEST FAILED: outsider receives call topic'; end if;
  ok := true;
  begin
    insert into realtime.messages (topic, extension, payload, event, private) values ('call:' || s, 'broadcast', '{}', 'sig', true);
  exception when insufficient_privilege then ok := false;
  end;
  if ok then raise exception 'CALL TEST FAILED: outsider can send on call topic'; end if;
  -- carol cannot read bob's inbox
  perform set_config('realtime.topic', 'user:' || b, true);
  select count(*) into n from realtime.messages where topic = 'user:' || b;
  if n <> 0 then raise exception 'CALL TEST FAILED: outsider reads another inbox'; end if;
  -- carol can read her own inbox
  perform set_config('realtime.topic', 'user:' || c, true);
  select count(*) into n from realtime.messages where topic = 'user:' || c;
  if n = 0 then raise exception 'CALL TEST FAILED: carol cannot read own inbox'; end if;
  -- nobody can send into an inbox from a client (not even the owner)
  ok := true;
  begin
    insert into realtime.messages (topic, extension, payload, event, private) values ('user:' || c, 'broadcast', '{}', 'incoming_call', true);
  exception when insufficient_privilege then ok := false;
  end;
  if ok then raise exception 'CALL TEST FAILED: client can send into an inbox'; end if;

  -- alice (caller) and bob (callee) can send + receive on call:<s>
  perform set_config('request.jwt.claims', jsonb_build_object('sub', a, 'role', 'authenticated')::text, true);
  perform set_config('realtime.topic', 'call:' || s, true);
  insert into realtime.messages (topic, extension, payload, event, private) values ('call:' || s, 'broadcast', '{"t":1}', 'sig', true);
  select count(*) into n from realtime.messages where topic = 'call:' || s;
  if n = 0 then raise exception 'CALL TEST FAILED: caller cannot receive own call topic'; end if;
  -- presence on call topic is not granted
  ok := true;
  begin
    insert into realtime.messages (topic, extension, payload, event, private) values ('call:' || s, 'presence', '{}', 'x', true);
  exception when insufficient_privilege then ok := false;
  end;
  if ok then raise exception 'CALL TEST FAILED: presence allowed on call topic'; end if;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', b, 'role', 'authenticated')::text, true);
  insert into realtime.messages (topic, extension, payload, event, private) values ('call:' || s, 'broadcast', '{"t":2}', 'sig', true);
  select count(*) into n from realtime.messages where topic = 'call:' || s;
  if n < 2 then raise exception 'CALL TEST FAILED: callee cannot receive call topic'; end if;
  -- ended session: topic closed even for the parties
  perform set_config('realtime.topic', 'call:' || s_old, true);
  ok := true;
  begin
    insert into realtime.messages (topic, extension, payload, event, private) values ('call:' || s_old, 'broadcast', '{}', 'sig', true);
  exception when insufficient_privilege then ok := false;
  end;
  if ok then raise exception 'CALL TEST FAILED: send allowed on ended call topic'; end if;
  -- malformed topic does not error
  perform set_config('realtime.topic', 'call:not-a-uuid', true);
  select count(*) into n from realtime.messages;
  execute 'reset role';
end $$;

-- ───────── 8. privileges ─────────
do $$
begin
  perform pg_temp.ok(not has_function_privilege('anon', 'public.start_call(text,text,text)', 'execute'), 'anon cannot start_call');
  perform pg_temp.ok(not has_function_privilege('anon', 'public.find_user(text)', 'execute'), 'anon cannot find_user');
  perform pg_temp.ok(has_function_privilege('authenticated', 'public.start_call(text,text,text)', 'execute'), 'authenticated can start_call');
  perform pg_temp.ok(not has_function_privilege('authenticated', 'public.svc_calling_check(uuid,text)', 'execute'), 'authenticated cannot svc_calling_check');
  perform pg_temp.ok(has_function_privilege('service_role', 'public.svc_calling_check(uuid,text)', 'execute'), 'service_role can svc_calling_check');
  perform pg_temp.ok(not has_function_privilege('authenticated', 'private.sweep_calls()', 'execute'), 'authenticated cannot sweep');
  perform pg_temp.ok(not has_function_privilege('authenticated', 'private.call_notify(text,text,jsonb)', 'execute'), 'authenticated cannot call_notify');
  perform pg_temp.ok(not has_table_privilege('authenticated', 'public.call_sessions', 'insert'), 'call_sessions not writable');
  perform pg_temp.ok(not has_table_privilege('authenticated', 'public.user_handles', 'update'), 'user_handles not writable');
  perform pg_temp.ok(not has_table_privilege('anon', 'public.call_sessions', 'select'), 'anon cannot read call_sessions');
  perform pg_temp.ok(not has_table_privilege('authenticated', 'private.call_geo', 'select'), 'call_geo hidden');
  raise exception 'CALL TESTS PASSED';
end $$;

rollback;
