-- Phase 2: admin operations on participants.
-- Every function checks the caller's role itself (security definer + is_admin()),
-- so the browser can call them with a staff login, and RLS stays deny-by-default.

-- Promote a waiting registration to confirmed (manual promotion).
-- Refuses when the slot has no free place: raise the capacity first.
create function public.admin_promote(p_registration_id uuid)
returns table (registration_id uuid, status text)
language plpgsql security definer set search_path = '' as $$
declare
  v_reg public.registrations%rowtype;
  v_event public.events%rowtype;
  v_confirmed integer;
begin
  if not public.is_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select * into v_reg from public.registrations r where r.id = p_registration_id;
  if not found then
    raise exception 'registration_not_found' using errcode = 'P0001';
  end if;
  select * into v_event from public.events e where e.id = v_reg.event_id for update;
  select * into v_reg from public.registrations r where r.id = p_registration_id for update;
  if v_reg.status = 'confirmed' then
    raise exception 'already_confirmed' using errcode = 'P0001';
  end if;
  if v_event.capacity_enabled then
    select count(*) into v_confirmed from public.registrations r
      where r.event_id = v_event.id and r.status = 'confirmed';
    if v_confirmed >= v_event.capacity then
      raise exception 'event_full' using errcode = 'P0001';
    end if;
  end if;
  update public.registrations r set status = 'confirmed', promoted_at = now() where r.id = p_registration_id;
  return query select p_registration_id, 'confirmed'::text;
end $$;

-- Move a registration to another slot. The player gets a place there if one is
-- free; otherwise they join the end of that slot's waiting list.
create function public.admin_move(p_registration_id uuid, p_to_event uuid)
returns table (registration_id uuid, status text)
language plpgsql security definer set search_path = '' as $$
declare
  v_reg public.registrations%rowtype;
  v_target public.events%rowtype;
  v_confirmed integer;
  v_status text := 'confirmed';
begin
  if not public.is_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select * into v_reg from public.registrations r where r.id = p_registration_id;
  if not found then
    raise exception 'registration_not_found' using errcode = 'P0001';
  end if;
  if v_reg.event_id = p_to_event then
    raise exception 'same_event' using errcode = 'P0001';
  end if;
  -- Lock both slots in a fixed order (no deadlocks with concurrent moves).
  perform 1 from public.events e where e.id in (v_reg.event_id, p_to_event) order by e.id for update;
  select * into v_target from public.events e where e.id = p_to_event;
  if not found then
    raise exception 'event_not_found' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.registrations r where r.event_id = p_to_event and r.player_id = v_reg.player_id) then
    raise exception 'already_registered' using errcode = 'P0001';
  end if;
  if v_target.capacity_enabled then
    select count(*) into v_confirmed from public.registrations r
      where r.event_id = p_to_event and r.status = 'confirmed';
    if v_confirmed >= v_target.capacity then
      v_status := 'waiting';
    end if;
  end if;
  update public.registrations r
    set event_id = p_to_event, status = v_status,
        created_at = clock_timestamp(),
        promoted_at = case when v_status = 'confirmed' then r.promoted_at end
    where r.id = p_registration_id;
  return query select p_registration_id, v_status;
end $$;

revoke all on function public.admin_promote(uuid) from public, anon;
revoke all on function public.admin_move(uuid, uuid) from public, anon;
grant execute on function public.admin_promote(uuid) to authenticated, service_role;
grant execute on function public.admin_move(uuid, uuid) to authenticated, service_role;

-- Staff need to read waiting positions too.
grant execute on function public.waiting_position(uuid) to authenticated;

-- Record who posted an announcement.
alter table public.announcements alter column created_by set default auth.uid();
