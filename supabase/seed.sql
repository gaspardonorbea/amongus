-- Local development only: three event slots (times are stored in UTC and
-- shown in Europe/Brussels). Production slots are created by an admin.
insert into public.events (id, title, starts_at, ends_at, status, registration_open, capacity_enabled, capacity)
values
  ('11111111-1111-4111-8111-111111111111', 'Moment 1: vrijdagavond',
   '2026-12-18 19:00:00+00', '2026-12-18 22:00:00+00', 'open', true, true, 10),
  ('22222222-2222-4222-8222-222222222222', 'Moment 2: zaterdagnamiddag',
   '2026-12-19 14:00:00+00', '2026-12-19 17:00:00+00', 'open', true, false, null),
  ('33333333-3333-4333-8333-333333333333', 'Moment 3: zaterdagavond',
   '2026-12-19 19:30:00+00', '2026-12-19 22:30:00+00', 'closed', false, true, 10);
