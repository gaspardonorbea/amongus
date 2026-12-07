-- Phase 2 admin functions and staff roles. Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
create function pg_temp.h() returns text language sql volatile as
  $f$ select encode(sha256(gen_random_uuid()::text::bytea), 'hex') $f$;
create function pg_temp.reg(p_id uuid, p_name text, p_events uuid[])
returns table (registration_id uuid, event_id uuid, status text, waiting_position integer)
language sql as $f$
  select * from public.register_player(p_id, p_name, null, null, null, pg_temp.h(), pg_temp.h(), null, p_events)
$f$;
create function pg_temp.reg_id(p_player uuid, p_event uuid) returns uuid language sql as
  $f$ select id from public.registrations where player_id = p_player and event_id = p_event $f$;
select plan(20);

insert into auth.users (id, email, aud, role) values
  ('aaaaaaaa-2000-4000-8000-000000000001', 'admin2@test.local', 'authenticated', 'authenticated'),
  ('aaaaaaaa-2000-4000-8000-000000000002', 'host2@test.local', 'authenticated', 'authenticated');
insert into public.admin_users (user_id, role, display_name) values
  ('aaaaaaaa-2000-4000-8000-000000000001', 'admin', 'Admin'),
  ('aaaaaaaa-2000-4000-8000-000000000002', 'host', 'Host');

insert into public.events (id, title, starts_at, ends_at, status, registration_open, capacity_enabled, capacity) values
  ('eeeeeeee-2000-4000-8000-000000000001', 'A (cap 1)', now() + interval '1 day', now() + interval '1 day 3h', 'open', true, true, 1),
  ('eeeeeeee-2000-4000-8000-000000000002', 'B (cap 1)', now() + interval '2 day', now() + interval '2 day 3h', 'open', true, true, 1),
  ('eeeeeeee-2000-4000-8000-000000000003', 'C (open)', now() + interval '3 day', now() + interval '3 day 3h', 'open', true, false, null);

select pg_temp.reg('cccccccc-2000-4000-8000-000000000001', 'Ann', array['eeeeeeee-2000-4000-8000-000000000001'::uuid]);
select pg_temp.reg('cccccccc-2000-4000-8000-000000000002', 'Bert', array['eeeeeeee-2000-4000-8000-000000000001'::uuid]);
select pg_temp.reg('cccccccc-2000-4000-8000-000000000003', 'Cas', array['eeeeeeee-2000-4000-8000-000000000001', 'eeeeeeee-2000-4000-8000-000000000003']::uuid[]);
select pg_temp.reg('cccccccc-2000-4000-8000-000000000004', 'Dirk', array['eeeeeeee-2000-4000-8000-000000000002'::uuid]);
create temp table ids as select
  pg_temp.reg_id('cccccccc-2000-4000-8000-000000000001', 'eeeeeeee-2000-4000-8000-000000000001') as ann,
  pg_temp.reg_id('cccccccc-2000-4000-8000-000000000002', 'eeeeeeee-2000-4000-8000-000000000001') as bert,
  pg_temp.reg_id('cccccccc-2000-4000-8000-000000000003', 'eeeeeeee-2000-4000-8000-000000000001') as cas;
grant select on ids to anon, authenticated;

-- anon and host are refused --------------------------------------------------
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select throws_ok($$ select public.admin_promote((select bert from ids)) $$, '42501', null, 'anon cannot promote');
select throws_ok($$ select public.admin_move((select bert from ids), 'eeeeeeee-2000-4000-8000-000000000003') $$, '42501', null, 'anon cannot move');

reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"aaaaaaaa-2000-4000-8000-000000000002"}', true);
select throws_ok($$ select public.admin_promote((select bert from ids)) $$, '42501', 'forbidden', 'host cannot promote');
select throws_ok($$ select public.admin_move((select bert from ids), 'eeeeeeee-2000-4000-8000-000000000003') $$, '42501', 'forbidden', 'host cannot move');
select is((select count(*)::int from public.players where id::text like 'cccccccc-2000%'), 4, 'host sees players');
select is((select count(*)::int from public.player_private where player_id::text like 'cccccccc-2000%'), 4, 'host sees private rows (note only)');
delete from public.registrations where id = (select ann from ids);
select is((select count(*)::int from public.registrations where id = (select ann from ids)), 1, 'host cannot remove participants');
select lives_ok($$ insert into public.announcements (title) values ('Host news') $$, 'host can post announcements');

-- admin -----------------------------------------------------------------------
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"aaaaaaaa-2000-4000-8000-000000000001"}', true);
select throws_ok($$ select public.admin_promote((select bert from ids)) $$, 'P0001', 'event_full', 'promotion refused while the slot is full');
select throws_ok($$ select public.admin_promote((select ann from ids)) $$, 'P0001', 'already_confirmed', 'a confirmed registration cannot be promoted');

-- Move Ann to C: her place in A frees up.
select is((select status from public.admin_move((select ann from ids), 'eeeeeeee-2000-4000-8000-000000000003')), 'confirmed',
  'move to a slot with room gives a place');
select is((select event_id from public.registrations where id = (select ann from ids)), 'eeeeeeee-2000-4000-8000-000000000003'::uuid, 'registration now in the new slot');
select throws_ok($$ select public.admin_move((select cas from ids), 'eeeeeeee-2000-4000-8000-000000000003') $$,
  'P0001', 'already_registered', 'cannot move into a slot the player already has');
select throws_ok($$ select public.admin_move((select ann from ids), 'eeeeeeee-2000-4000-8000-000000000003') $$,
  'P0001', 'same_event', 'moving to the same slot is refused');

-- Promote Bert into the freed place.
select is((select status from public.admin_promote((select bert from ids))), 'confirmed', 'admin promotes from the waiting list');
select isnt((select promoted_at from public.registrations where id = (select bert from ids)), null, 'promoted_at is set');
select is(public.waiting_position((select cas from ids)), 1, 'the next in line moves up to position 1');

-- B is full (Dirk), so Cas lands on its waiting list.
select is((select status from public.admin_move((select cas from ids), 'eeeeeeee-2000-4000-8000-000000000002')), 'waiting',
  'move into a full slot lands on its waiting list');

select lives_ok($$ delete from public.registrations where id = (select bert from ids) $$, 'admin removes a participant from a slot');
select is((select count(*)::int from public.registrations where id = (select bert from ids)), 0, 'registration is gone');

select * from finish();
rollback;
