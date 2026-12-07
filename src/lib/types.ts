import type { Colour } from "./colours";

export type EventStatus = "draft" | "open" | "closed" | "live" | "finished";

export interface EventRow {
  id: string;
  title: string;
  starts_at: string;
  ends_at: string;
  status: EventStatus;
  registration_open: boolean;
  capacity_enabled: boolean;
  capacity: number | null;
  created_at: string;
}

/** One person: nickname, colour and photo are public. */
export interface Player {
  id: string;
  display_name: string;
  colour: Colour | null;
  avatar_path: string | null;
  created_at: string;
}

export type RegistrationStatus = "confirmed" | "waiting";

/** A player's sign-up for one event slot. */
export interface Registration {
  id: string;
  event_id: string;
  player_id: string;
  status: RegistrationStatus;
  created_at: string;
  promoted_at: string | null;
}

export interface Announcement {
  id: string;
  event_id: string | null;
  title: string;
  body: string;
  is_important: boolean;
  created_at: string;
}
