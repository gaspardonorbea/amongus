import type { EventRow } from "./types";

export type EventPhase = "open" | "waitlist" | "full" | "closed" | "live" | "finished";

export interface EventSummary {
  phase: EventPhase;
  confirmed: number;
  waiting: number;
  placesLeft: number | null;
  /** Can a new participant register right now (possibly onto the waiting list)? */
  canRegister: boolean;
  /** Would a new registration land on the waiting list? */
  joinsWaitlist: boolean;
}

export function summariseEvent(e: EventRow, confirmed: number, waiting: number): EventSummary {
  const capped = e.capacity_enabled && e.capacity != null;
  const placesLeft = capped ? Math.max(0, (e.capacity as number) - confirmed) : null;
  const isFull = capped && placesLeft === 0;
  // Newcomers queue behind anyone already waiting, even if a place came free.
  const queues = capped && (isFull || waiting > 0);
  const regOpen = e.registration_open && (e.status === "open" || e.status === "live");

  let phase: EventPhase;
  if (e.status === "finished") phase = "finished";
  else if (e.status === "live") phase = "live";
  else if (!regOpen) phase = isFull ? "full" : "closed";
  else phase = queues ? "waitlist" : "open";

  return {
    phase,
    confirmed,
    waiting,
    placesLeft,
    canRegister: regOpen,
    joinsWaitlist: regOpen && queues,
  };
}

export const PHASE_LABEL: Record<EventPhase, string> = {
  open: "Inschrijvingen open",
  waitlist: "Volzet · wachtlijst open",
  full: "Volzet",
  closed: "Inschrijvingen gesloten",
  live: "Nu live",
  finished: "Afgelopen",
};
