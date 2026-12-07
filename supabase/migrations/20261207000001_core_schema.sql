-- Among Us Event Hub: core schema, RLS, registration function, storage, realtime.
--
-- Security model
--   * Deny by default: every grant to anon / authenticated is explicit.
--   * anon can only SELECT public-safe data. It can never write anything.
--   * Private player data (tokens, codes, notes, IP hashes) lives in
--     player_private, which anon cannot read at all. Staff can read only
--     the note column (column-level grant + RLS).
--   * Registration, rejoin and token checks run in Edge Functions with the
--     service role, which calls the functions below.

set check_function_bodies = off;

-- ---------------------------------------------------------------------------
-- Lock down defaults for objects created by this and later migrations.
-- ---------------------------------------------------------------------------
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on functions from anon, authenticated, public;
alter default privileges in schema public revoke all on sequences from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table public.events (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 1 and 80),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status text not null default 'draft'
    check (status in ('draft', 'open', 'closed', 'live', 'finished')),
  registration_open boolean not null default false,
  capacity_enabled boolean not null default false,
  capacity integer check (capacity is null or capacity between 1 and 1000),
  created_at timestamptz not null default now(),
  constraint events_time_order check (ends_at > starts_at),
  constraint events_capacity_set check (not capacity_enabled or capacity is not null)
);
comment on table public.events is 'Event slots. Drafts are hidden from the public.';

-- A player is one person: one nickname, colour, photo and player code.
-- A player can sign up for several event slots (one registrations row each).
create table public.players (
  id uuid primary key default gen_random_uuid(),
  display_name text not null check (char_length(display_name) between 2 and 20),
  -- Case-insensitive, trimmed key; unique: nobody else can take your nickname.
  name_key text generated always as (lower(btrim(display_name))) stored,
  colour text check (colour in (
    'red', 'blue', 'green', 'pink', 'orange', 'yellow', 'black', 'white', 'purple',
    'brown', 'cyan', 'lime', 'maroon', 'rose', 'banana', 'gray', 'tan', 'coral')),
  avatar_path text check (avatar_path is null or avatar_path ~ '^[0-9a-f-]{36}\.(webp|png|jpg)$'),
  created_at timestamptz not null default now()
);
create unique index players_name_key_uidx on public.players (name_key);
comment on table public.players is 'Public-safe player data only. Never add private columns here.';

create table public.player_private (
  player_id uuid primary key references public.players (id) on delete cascade,
  token_hash text not null check (token_hash ~ '^[0-9a-f]{64}$'),
  code_hash text not null check (code_hash ~ '^[0-9a-f]{64}$'),
  note text check (note is null or char_length(note) <= 500),
  ip_hash text,
  created_at timestamptz not null default now()
);
create unique index player_private_token_hash_uidx on public.player_private (token_hash);

-- One row per player per event slot. The waiting list is status = 'waiting'.
create table public.registrations (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete cascade,
  player_id uuid not null references public.players (id) on delete cascade,
  status text not null check (status in ('confirmed', 'waiting')),
  -- clock_timestamp(): strict arrival order (waiting list), even within one transaction.
  created_at timestamptz not null default clock_timestamp(),
  promoted_at timestamptz,
  constraint registrations_once_per_event unique (event_id, player_id)
);
create index registrations_event_status_idx on public.registrations (event_id, status, created_at);
create index registrations_player_idx on public.registrations (player_id);

create table public.announcements (
  id uuid primary key default gen_random_uuid(),
  event_id uuid references public.events (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 120),
  body text not null default '' check (char_length(body) <= 2000),
  is_important boolean not null default false,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index announcements_created_idx on public.announcements (created_at desc);

create table public.admin_users (
  user_id uuid primary key references auth.users (id) on delete cascade,
  role text not null check (role in ('admin', 'host')),
  display_name text not null check (char_length(btrim(display_name)) between 1 and 40)
);

create table public.room_state (
  event_id uuid primary key references public.events (id) on delete cascade,
  mode text not null default 'normal' check (mode in ('normal', 'stage', 'emergency', 'paused')),
  cameras_disabled boolean not null default false,
  updated_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now()
);

-- Internal: fixed-window rate limit counters (service role only).
create table public.rate_limits (
  bucket text not null,
  window_start timestamptz not null,
  hits integer not null default 0,
  primary key (bucket, window_start)
);

-- Every event gets a room_state row.
create function public.tg_events_room_state() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.room_state (event_id) values (new.id) on conflict do nothing;
  return new;
end $$;
create trigger events_room_state after insert on public.events
  for each row execute function public.tg_events_room_state();

-- ---------------------------------------------------------------------------
-- Role helpers (security definer so policies can call them without recursion)
-- ---------------------------------------------------------------------------
create function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.admin_users where user_id = auth.uid() and role = 'admin'
  );
$$;

-- Hosts and admins (an admin can always act as host).
create function public.is_host() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.admin_users where user_id = auth.uid() and role in ('admin', 'host')
  );
$$;

-- ---------------------------------------------------------------------------
-- Grants (explicit, minimal)
-- ---------------------------------------------------------------------------
revoke all on all tables in schema public from anon, authenticated;
revoke all on all functions in schema public from anon, authenticated, public;

grant usage on schema public to anon, authenticated, service_role;

grant select on public.events, public.players, public.registrations, public.announcements, public.room_state
  to anon, authenticated;

-- Staff writes (row access is further restricted by RLS below).
grant insert, update, delete on public.events, public.players, public.registrations, public.announcements
  to authenticated;
grant select on public.admin_users to authenticated;
grant insert, update, delete on public.admin_users to authenticated;
-- Staff may read only these columns of the private table: never the hashes.
grant select (player_id, note, created_at) on public.player_private to authenticated;

grant all on all tables in schema public to service_role;

grant execute on function public.is_admin(), public.is_host() to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
alter table public.events enable row level security;
alter table public.players enable row level security;
alter table public.player_private enable row level security;
alter table public.registrations enable row level security;
alter table public.announcements enable row level security;
alter table public.admin_users enable row level security;
alter table public.room_state enable row level security;
alter table public.rate_limits enable row level security;

-- events
create policy events_public_read on public.events for select to anon, authenticated
  using (status <> 'draft' or public.is_host());
create policy events_admin_insert on public.events for insert to authenticated
  with check (public.is_admin());
create policy events_admin_update on public.events for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy events_admin_delete on public.events for delete to authenticated
  using (public.is_admin());

-- registrations (public-safe columns only, so the whole row is readable)
create policy registrations_public_read on public.registrations for select to anon, authenticated
  using (
    exists (select 1 from public.events e where e.id = event_id and e.status <> 'draft')
    or public.is_host()
  );
create policy registrations_admin_insert on public.registrations for insert to authenticated
  with check (public.is_admin());
create policy registrations_admin_update on public.registrations for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy registrations_admin_delete on public.registrations for delete to authenticated
  using (public.is_admin());

-- players: visible once signed up for a public (non-draft) slot.
create policy players_public_read on public.players for select to anon, authenticated
  using (
    exists (
      select 1 from public.registrations r join public.events e on e.id = r.event_id
      where r.player_id = players.id and e.status <> 'draft'
    )
    or public.is_host()
  );
create policy players_admin_insert on public.players for insert to authenticated
  with check (public.is_admin());
create policy players_admin_update on public.players for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy players_admin_delete on public.players for delete to authenticated
  using (public.is_admin());

-- player_private: staff read (note column only, via grant). Writes: service role only.
create policy player_private_staff_read on public.player_private for select
  to authenticated using (public.is_host());

-- announcements: public read, hosts and admins manage.
create policy announcements_public_read on public.announcements for select to anon, authenticated
  using (
    event_id is null
    or exists (select 1 from public.events e where e.id = event_id and e.status <> 'draft')
    or public.is_host()
  );
create policy announcements_staff_insert on public.announcements for insert to authenticated
  with check (public.is_host());
create policy announcements_staff_update on public.announcements for update to authenticated
  using (public.is_host()) with check (public.is_host());
create policy announcements_staff_delete on public.announcements for delete to authenticated
  using (public.is_host());

-- admin_users: you can see your own row, admins see and manage all.
create policy admin_users_self_read on public.admin_users for select to authenticated
  using (user_id = auth.uid() or public.is_admin());
create policy admin_users_admin_insert on public.admin_users for insert to authenticated
  with check (public.is_admin());
create policy admin_users_admin_update on public.admin_users for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy admin_users_admin_delete on public.admin_users for delete to authenticated
  using (public.is_admin() and user_id <> auth.uid());

-- room_state: public read; writes service role only (voice-mode Edge Function).
create policy room_state_public_read on public.room_state for select to anon, authenticated
  using (exists (select 1 from public.events e where e.id = event_id and e.status <> 'draft')
         or public.is_host());

-- rate_limits: no policies -> no access except service role (bypasses RLS).

-- ---------------------------------------------------------------------------
-- Joining event slots. join_event_locked() holds the rules; it is internal and
-- only called by the functions below. Errors are raised with a stable message
-- code that the Edge Functions map to friendly text.
--
-- Fairness rule: a new sign-up is confirmed only while there are free places
-- AND nobody is waiting. Otherwise it joins the end of the waiting list, so a
-- freed place never lets a newcomer jump the queue (promotion is manual).
-- ---------------------------------------------------------------------------
create function public.join_event_locked(p_player_id uuid, p_event_id uuid)
returns table (registration_id uuid, event_id uuid, status text, waiting_position integer)
language plpgsql security definer set search_path = '' as $$
declare
  v_event public.events%rowtype;
  v_confirmed integer;
  v_waiting integer := 0;
  v_status text := 'confirmed';
  v_id uuid := gen_random_uuid();
begin
  -- Row lock: concurrent sign-ups for the same slot serialise here.
  select * into v_event from public.events e where e.id = p_event_id for update;
  if not found or v_event.status = 'draft' then
    raise exception 'event_not_found' using errcode = 'P0001';
  end if;
  if not v_event.registration_open or v_event.status not in ('open', 'live') then
    raise exception 'registration_closed' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.registrations r where r.event_id = p_event_id and r.player_id = p_player_id) then
    raise exception 'already_registered' using errcode = 'P0001';
  end if;

  if v_event.capacity_enabled then
    select count(*) filter (where r.status = 'confirmed'), count(*) filter (where r.status = 'waiting')
      into v_confirmed, v_waiting
      from public.registrations r where r.event_id = p_event_id;
    if v_confirmed >= v_event.capacity or v_waiting > 0 then
      v_status := 'waiting';
    end if;
  end if;

  insert into public.registrations (id, event_id, player_id, status)
    values (v_id, p_event_id, p_player_id, v_status);

  return query select v_id, p_event_id, v_status,
    case when v_status = 'waiting' then v_waiting + 1 end;
end $$;

-- First sign-up: creates the player and joins one or more slots, all or nothing.
create function public.register_player(
  p_player_id uuid,
  p_display_name text,
  p_colour text,
  p_avatar_path text,
  p_note text,
  p_token_hash text,
  p_code_hash text,
  p_ip_hash text,
  p_event_ids uuid[]
) returns table (registration_id uuid, event_id uuid, status text, waiting_position integer)
language plpgsql security definer set search_path = '' as $$
declare
  v_event uuid;
begin
  if p_event_ids is null or cardinality(p_event_ids) = 0 then
    raise exception 'event_required' using errcode = 'P0001';
  end if;
  begin
    insert into public.players (id, display_name, colour, avatar_path)
      values (p_player_id, btrim(p_display_name), p_colour, p_avatar_path);
  exception when unique_violation then
    raise exception 'nickname_taken' using errcode = 'P0001';
  end;
  insert into public.player_private (player_id, token_hash, code_hash, note, ip_hash)
    values (p_player_id, p_token_hash, p_code_hash, nullif(btrim(p_note), ''), p_ip_hash);

  -- Lock events in a fixed order so two multi-slot sign-ups cannot deadlock.
  for v_event in select distinct x from unnest(p_event_ids) as x order by x loop
    return query select * from public.join_event_locked(p_player_id, v_event);
  end loop;
end $$;

-- Later: an existing player adds a slot.
create function public.join_event(p_player_id uuid, p_event_id uuid)
returns table (registration_id uuid, event_id uuid, status text, waiting_position integer)
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.players p where p.id = p_player_id) then
    raise exception 'player_not_found' using errcode = 'P0001';
  end if;
  return query select * from public.join_event_locked(p_player_id, p_event_id);
end $$;

-- A player signs out of one slot. Not allowed once the slot is finished.
-- At least one slot must remain: leaving completely goes through an admin.
create function public.leave_event(p_player_id uuid, p_event_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_status text;
begin
  select e.status into v_status from public.events e where e.id = p_event_id for update;
  if not found then
    raise exception 'event_not_found' using errcode = 'P0001';
  end if;
  if v_status = 'finished' then
    raise exception 'event_finished' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.registrations r where r.event_id = p_event_id and r.player_id = p_player_id) then
    raise exception 'not_registered' using errcode = 'P0001';
  end if;
  if (select count(*) from public.registrations r where r.player_id = p_player_id) <= 1 then
    raise exception 'last_registration' using errcode = 'P0001';
  end if;
  delete from public.registrations r where r.event_id = p_event_id and r.player_id = p_player_id;
end $$;

-- Waiting list position (1-based) for a registration, null when confirmed.
create function public.waiting_position(p_registration_id uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select case when r.status = 'waiting' then (
    select count(*)::int from public.registrations w
    where w.event_id = r.event_id and w.status = 'waiting'
      and (w.created_at, w.id) <= (r.created_at, r.id)
  ) end
  from public.registrations r where r.id = p_registration_id;
$$;

-- Fixed-window rate limiter. Returns true when the call is allowed.
create function public.hit_rate_limit(p_bucket text, p_limit integer, p_window_seconds integer)
returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_window timestamptz := to_timestamp(
    floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  v_hits integer;
begin
  insert into public.rate_limits (bucket, window_start, hits) values (p_bucket, v_window, 1)
  on conflict (bucket, window_start) do update set hits = public.rate_limits.hits + 1
  returning hits into v_hits;
  -- Opportunistic cleanup of old windows.
  if random() < 0.02 then
    delete from public.rate_limits where window_start < now() - interval '1 day';
  end if;
  return v_hits <= p_limit;
end $$;

revoke all on function public.join_event_locked(uuid, uuid) from public, anon, authenticated, service_role;
revoke all on function public.register_player(uuid, text, text, text, text, text, text, text, uuid[]) from public, anon, authenticated;
revoke all on function public.join_event(uuid, uuid) from public, anon, authenticated;
revoke all on function public.leave_event(uuid, uuid) from public, anon, authenticated;
revoke all on function public.waiting_position(uuid) from public, anon, authenticated;
revoke all on function public.hit_rate_limit(text, integer, integer) from public, anon, authenticated;
revoke all on function public.tg_events_room_state() from public, anon, authenticated;
grant execute on function public.register_player(uuid, text, text, text, text, text, text, text, uuid[]) to service_role;
grant execute on function public.join_event(uuid, uuid) to service_role;
grant execute on function public.leave_event(uuid, uuid) to service_role;
grant execute on function public.waiting_position(uuid) to service_role;
grant execute on function public.hit_rate_limit(text, integer, integer) to service_role;

-- ---------------------------------------------------------------------------
-- Storage: avatars bucket, public read, no client writes (no insert/update policies).
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 524288, array['image/webp', 'image/png', 'image/jpeg'])
on conflict (id) do update set public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- ---------------------------------------------------------------------------
-- Realtime
-- ---------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table
      public.players, public.registrations, public.announcements, public.events, public.room_state;
  end if;
end $$;
