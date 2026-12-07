-- register_player(), join_event(), leave_event(). Run with: supabase test db
-- (The concurrent "last spot" race is tested over HTTP in tests/integration.)
begin;
create extension if not exists pgtap with schema extensions;
-- Unique fake hashes, so tests never collide with existing rows.
create function pg_temp.h() returns text language sql volatile as
  $f$ select encode(sha256(gen_random_uuid()::text::bytea), 'hex') $f$;
-- Sign up a new player for the given slots.
create function pg_temp.reg(p_id uuid, p_name text, p_events uuid[])
returns table (registration_id uuid, event_id uuid, status text, waiting_position integer)
language sql as $f$
  select * from public.register_player(p_id, p_name, null, null, null, pg_temp.h(), pg_temp.h(), null, p_events)
$f$;
select plan(27);

insert into public.events (id, title, starts_at, ends_at, status, registration_open, capacity_enabled, capacity) values
  ('eeeeeeee-1000-4000-8000-000000000001', 'Capped', now() + interval '1 day', now() + interval '1 day 3h', 'open', true, true, 2),
  ('eeeeeeee-1000-4000-8000-000000000002', 'Uncapped', now() + interval '1 day', now() + interval '1 day 3h', 'open', true, false, null),
  ('eeeeeeee-1000-4000-8000-000000000003', 'Closed', now() + interval '1 day', now() + interval '1 day 3h', 'closed', false, false, null),
  ('eeeeeeee-1000-4000-8000-000000000004', 'Draft', now() + interval '1 day', now() + interval '1 day 3h', 'draft', true, false, null),
  ('eeeeeeee-1000-4000-8000-000000000005', 'Open flag off', now() + interval '1 day', now() + interval '1 day 3h', 'open', false, false, null),
  ('eeeeeeee-1000-4000-8000-000000000006', 'Live', now(), now() + interval '3h', 'live', true, false, null),
  ('eeeeeeee-1000-4000-8000-000000000007', 'Finished', now() - interval '1 day', now() - interval '21h', 'finished', false, false, null);

create temp table r as
select * from public.register_player('cccccccc-1000-4000-8000-000000000001', '  Red Leader ', 'red', null, '  hi  ',
  pg_temp.h(), pg_temp.h(), 'ip', array['eeeeeeee-1000-4000-8000-000000000001', 'eeeeeeee-1000-4000-8000-000000000002']::uuid[]);

select is((select count(*)::int from r), 2, 'one sign-up can cover several slots');
select is((select count(*)::int from r where status = 'confirmed'), 2, 'both slots confirmed');
select is((select display_name from public.players where id = 'cccccccc-1000-4000-8000-000000000001'), 'Red Leader', 'display name is trimmed');
select is((select name_key from public.players where id = 'cccccccc-1000-4000-8000-000000000001'), 'red leader', 'name_key is lowercase');
select is((select note from public.player_private where player_id = 'cccccccc-1000-4000-8000-000000000001'), 'hi', 'note stored privately and trimmed');

select throws_ok($$ select * from pg_temp.reg(gen_random_uuid(), 'RED LEADER', array['eeeeeeee-1000-4000-8000-000000000006'::uuid]) $$,
  'P0001', 'nickname_taken', 'duplicate nickname rejected case-insensitively, across slots');
select throws_ok($$ select * from pg_temp.reg(gen_random_uuid(), 'Nobody', array[]::uuid[]) $$,
  'P0001', 'event_required', 'at least one slot is required');

select is((select status from pg_temp.reg('cccccccc-1000-4000-8000-000000000002', 'Blue', array['eeeeeeee-1000-4000-8000-000000000001'::uuid])),
  'confirmed', 'second player fills the last spot');
select results_eq($$ select status, waiting_position from pg_temp.reg('cccccccc-1000-4000-8000-000000000003', 'Green', array['eeeeeeee-1000-4000-8000-000000000001'::uuid]) $$,
  $$ values ('waiting'::text, 1) $$, 'a full slot puts the player on the waiting list at position 1');
select is((select status from pg_temp.reg('cccccccc-1000-4000-8000-000000000004', 'Pink', array['eeeeeeee-1000-4000-8000-000000000001'::uuid])),
  'waiting', 'next one is waiting too');
select is(public.waiting_position((select id from public.registrations where player_id = 'cccccccc-1000-4000-8000-000000000004')), 2,
  'waiting_position reports position 2');
select is((select count(*)::int from public.registrations where event_id = 'eeeeeeee-1000-4000-8000-000000000001' and status = 'confirmed'), 2,
  'confirmed count never exceeds capacity');

-- Mixed: a full slot and an open slot in one sign-up.
select results_eq($$ select status from pg_temp.reg(gen_random_uuid(), 'Mixed',
  array['eeeeeeee-1000-4000-8000-000000000001', 'eeeeeeee-1000-4000-8000-000000000002']::uuid[]) order by event_id $$,
  $$ values ('waiting'::text), ('confirmed'::text) $$, 'each slot gets its own status');

-- All or nothing: one closed slot rejects the whole sign-up.
select throws_ok($$ select * from pg_temp.reg(gen_random_uuid(), 'Partial',
  array['eeeeeeee-1000-4000-8000-000000000002', 'eeeeeeee-1000-4000-8000-000000000003']::uuid[]) $$,
  'P0001', 'registration_closed', 'a closed slot in the list rejects the sign-up');
select is((select count(*)::int from public.players where display_name = 'Partial'), 0, 'rejected sign-up left no player row');

select throws_ok($$ select * from pg_temp.reg(gen_random_uuid(), 'Late2', array['eeeeeeee-1000-4000-8000-000000000005'::uuid]) $$,
  'P0001', 'registration_closed', 'registration_open=false rejects');
select throws_ok($$ select * from pg_temp.reg(gen_random_uuid(), 'Sneaky', array['eeeeeeee-1000-4000-8000-000000000004'::uuid]) $$,
  'P0001', 'event_not_found', 'draft slot is not found');
select is((select status from pg_temp.reg(gen_random_uuid(), 'Joiner', array['eeeeeeee-1000-4000-8000-000000000006'::uuid])),
  'confirmed', 'live slots with open registration accept');
select throws_ok($$ select public.register_player(gen_random_uuid(), 'Bad', 'not-a-colour', null, null, pg_temp.h(), pg_temp.h(), null,
  array['eeeeeeee-1000-4000-8000-000000000002'::uuid]) $$, '23514', null, 'invalid colour rejected by constraint');

-- join_event / leave_event
select is((select status from public.join_event('cccccccc-1000-4000-8000-000000000002', 'eeeeeeee-1000-4000-8000-000000000006')),
  'confirmed', 'an existing player can add a slot');
select throws_ok($$ select * from public.join_event('cccccccc-1000-4000-8000-000000000002', 'eeeeeeee-1000-4000-8000-000000000006') $$,
  'P0001', 'already_registered', 'the same slot cannot be joined twice');

-- Blue leaves the capped slot: a place frees up, but Green and Pink are waiting.
select lives_ok($$ select public.leave_event('cccccccc-1000-4000-8000-000000000002', 'eeeeeeee-1000-4000-8000-000000000001') $$,
  'a player can leave one of their slots');
select is((select status from public.join_event('cccccccc-1000-4000-8000-000000000001', 'eeeeeeee-1000-4000-8000-000000000006')),
  'confirmed', 'joining an uncapped slot is confirmed');
select is((select status from pg_temp.reg(gen_random_uuid(), 'Newcomer', array['eeeeeeee-1000-4000-8000-000000000001'::uuid])),
  'waiting', 'a newcomer never jumps the waiting list when a place frees up');

select throws_ok($$ select public.leave_event('cccccccc-1000-4000-8000-000000000003', 'eeeeeeee-1000-4000-8000-000000000001') $$,
  'P0001', 'last_registration', 'a player cannot leave their only slot');
select throws_ok($$ select public.leave_event('cccccccc-1000-4000-8000-000000000003', 'eeeeeeee-1000-4000-8000-000000000002') $$,
  'P0001', 'not_registered', 'leaving a slot you are not in is rejected');
insert into public.registrations (event_id, player_id, status)
  values ('eeeeeeee-1000-4000-8000-000000000007', 'cccccccc-1000-4000-8000-000000000001', 'confirmed');
select throws_ok($$ select public.leave_event('cccccccc-1000-4000-8000-000000000001', 'eeeeeeee-1000-4000-8000-000000000007') $$,
  'P0001', 'event_finished', 'a finished slot cannot be left');

select * from finish();
rollback;
