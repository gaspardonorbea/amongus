-- RLS / privilege tests. Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
-- Unique fake hashes, so tests never collide with existing rows.
create function pg_temp.h() returns text language sql volatile as
  $f$ select encode(sha256(gen_random_uuid()::text::bytea), 'hex') $f$;
select plan(44);

-- Fixtures ------------------------------------------------------------------
insert into auth.users (id, email, aud, role) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'admin@test.local', 'authenticated', 'authenticated'),
  ('aaaaaaaa-0000-4000-8000-000000000002', 'host@test.local', 'authenticated', 'authenticated'),
  ('aaaaaaaa-0000-4000-8000-000000000003', 'nobody@test.local', 'authenticated', 'authenticated');
insert into public.admin_users (user_id, role, display_name) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'admin', 'Admin'),
  ('aaaaaaaa-0000-4000-8000-000000000002', 'host', 'Host');

insert into public.events (id, title, starts_at, ends_at, status, registration_open)
values ('eeeeeeee-0000-4000-8000-000000000001', 'Public', now() + interval '1 day', now() + interval '1 day 3 hours', 'open', true),
       ('eeeeeeee-0000-4000-8000-000000000002', 'Draft', now() + interval '2 day', now() + interval '2 day 3 hours', 'draft', false);

select public.register_player('cccccccc-0000-4000-8000-000000000001',
  'Alice', 'red', null, 'secret note', pg_temp.h(), pg_temp.h(), 'iphash', array['eeeeeeee-0000-4000-8000-000000000001'::uuid]);
-- A player signed up only for a draft slot (made by an admin) stays hidden.
insert into public.players (id, display_name) values ('cccccccc-0000-4000-8000-000000000002', 'Hidden');
insert into public.registrations (event_id, player_id, status)
  values ('eeeeeeee-0000-4000-8000-000000000002', 'cccccccc-0000-4000-8000-000000000002', 'confirmed');
insert into public.announcements (title, body) values ('Hello', 'World');

-- room_state row is created automatically for each event.
select is((select count(*)::int from public.room_state), (select count(*)::int from public.events),
  'every event has a room_state row');

-- anon ----------------------------------------------------------------------
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);

select is((select count(*)::int from public.events where id = 'eeeeeeee-0000-4000-8000-000000000001'), 1, 'anon reads public events');
select is((select count(*)::int from public.events where status = 'draft'), 0, 'anon cannot see draft events');
select is((select count(*)::int from public.registrations where player_id = 'cccccccc-0000-4000-8000-000000000001'), 1, 'anon reads registrations');
select is((select count(*)::int from public.players where display_name = 'Alice'), 1, 'anon reads public players');
select is((select count(*)::int from public.players where display_name = 'Hidden'), 0, 'anon cannot see players of draft slots only');
select is((select count(*)::int from public.registrations where event_id = 'eeeeeeee-0000-4000-8000-000000000002'), 0, 'anon cannot see registrations of drafts');
select is((select count(*)::int from public.announcements), 1, 'anon reads announcements');
select is((select count(*)::int from public.room_state where event_id = 'eeeeeeee-0000-4000-8000-000000000001'), 1, 'anon reads room_state of public events');
select is((select count(*)::int from public.room_state where event_id = 'eeeeeeee-0000-4000-8000-000000000002'), 0, 'anon cannot see room_state of drafts');

select throws_ok($$ select * from public.player_private $$, '42501', null, 'anon cannot read player_private');
select throws_ok($$ select note from public.player_private $$, '42501', null, 'anon cannot read private notes');
select throws_ok($$ select * from public.rate_limits $$, '42501', null, 'anon cannot read rate_limits');
select throws_ok($$ select * from public.admin_users $$, '42501', null, 'anon cannot read admin_users');
select throws_ok($$ insert into public.registrations (event_id, player_id, status) values ('eeeeeeee-0000-4000-8000-000000000001', 'cccccccc-0000-4000-8000-000000000001', 'confirmed') $$,
  '42501', null, 'anon cannot insert registrations');
select throws_ok($$ insert into public.players (display_name) values ('Mallory') $$, '42501', null, 'anon cannot insert players');
select throws_ok($$ update public.players set display_name = 'Hacked' $$, '42501', null, 'anon cannot update players');
select throws_ok($$ update public.registrations set status = 'waiting' $$, '42501', null, 'anon cannot update registrations');
select throws_ok($$ delete from public.registrations $$, '42501', null, 'anon cannot delete registrations');
select throws_ok($$ insert into public.events (title, starts_at, ends_at) values ('x', now(), now() + interval '1h') $$, '42501', null, 'anon cannot insert events');
select throws_ok($$ insert into public.announcements (title) values ('spam') $$, '42501', null, 'anon cannot insert announcements');
select throws_ok($$ update public.room_state set mode = 'stage' $$, '42501', null, 'anon cannot change room_state');
select throws_ok($$ insert into public.player_private (player_id, token_hash, code_hash) values ('cccccccc-0000-4000-8000-000000000001', pg_temp.h(), pg_temp.h()) $$,
  '42501', null, 'anon cannot write player_private');
select throws_ok($$ select public.register_player(gen_random_uuid(), 'Bob', null, null, null, pg_temp.h(), pg_temp.h(), null, array['eeeeeeee-0000-4000-8000-000000000001'::uuid]) $$,
  '42501', null, 'anon cannot call register_player directly');
select throws_ok($$ select public.join_event('cccccccc-0000-4000-8000-000000000001', 'eeeeeeee-0000-4000-8000-000000000001') $$,
  '42501', null, 'anon cannot call join_event directly');
select throws_ok($$ select public.hit_rate_limit('x', 1, 60) $$, '42501', null, 'anon cannot call hit_rate_limit');
select throws_ok($$ insert into storage.objects (bucket_id, name) values ('avatars', 'evil.webp') $$, '42501', null, 'anon cannot write to the avatars bucket');

-- authenticated, but not staff --------------------------------------------------
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"aaaaaaaa-0000-4000-8000-000000000003"}', true);

select is((select count(*)::int from public.player_private), 0, 'non-staff user sees no private rows');
select throws_ok($$ select token_hash from public.player_private $$, '42501', null, 'non-staff cannot select token_hash column');
select throws_ok($$ insert into public.events (title, starts_at, ends_at) values ('x', now(), now() + interval '1h') $$, '42501', null, 'non-staff cannot create events');
select throws_ok($$ insert into public.announcements (title) values ('spam') $$, '42501', null, 'non-staff cannot create announcements');

-- host ------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"aaaaaaaa-0000-4000-8000-000000000002"}', true);

select is((select note from public.player_private where player_id = 'cccccccc-0000-4000-8000-000000000001'), 'secret note', 'host reads private notes');
select throws_ok($$ select token_hash from public.player_private $$, '42501', null, 'host cannot read token hashes');
select throws_ok($$ select code_hash from public.player_private $$, '42501', null, 'host cannot read code hashes');
select lives_ok($$ insert into public.announcements (title, body, is_important) values ('From host', '', true) $$, 'host can create announcements');
select throws_ok($$ insert into public.events (title, starts_at, ends_at) values ('x', now(), now() + interval '1h') $$, '42501', null, 'host cannot create events');
select is((select count(*)::int from public.events where status = 'draft'), 1, 'host can see draft events');
delete from public.registrations where player_id = 'cccccccc-0000-4000-8000-000000000001';
select throws_ok($$ update public.room_state set mode = 'stage' $$, '42501', null, 'host cannot write room_state directly (Edge Function only)');

-- admin -----------------------------------------------------------------------
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"aaaaaaaa-0000-4000-8000-000000000001"}', true);
select is((select count(*)::int from public.registrations where player_id = 'cccccccc-0000-4000-8000-000000000001'), 1, 'host delete above affected nothing');
select lives_ok($$ insert into public.events (title, starts_at, ends_at) values ('Admin made', now(), now() + interval '1h') $$, 'admin can create events');
select lives_ok($$ update public.registrations set status = 'waiting' where player_id = 'cccccccc-0000-4000-8000-000000000001' $$, 'admin can update registrations');
select lives_ok($$ update public.players set colour = 'blue' where id = 'cccccccc-0000-4000-8000-000000000001' $$, 'admin can update players');
select throws_ok($$ select token_hash from public.player_private $$, '42501', null, 'even admins cannot read token hashes');
select is((select count(*)::int from public.admin_users where user_id in ('aaaaaaaa-0000-4000-8000-000000000001','aaaaaaaa-0000-4000-8000-000000000002')), 2, 'admin sees all admin_users');

select * from finish();
rollback;
