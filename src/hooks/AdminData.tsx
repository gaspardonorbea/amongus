// Staff live data: every event (drafts included), players, registrations,
// private notes and announcements, read with the staff login under RLS and
// kept fresh with Realtime.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { staffSupabase as sb } from "../lib/supabase";
import type { Announcement, EventRow, Player, Registration } from "../lib/types";
import { summariseEvent, type EventSummary } from "../lib/eventStatus";

type Table = "events" | "players" | "registrations" | "announcements" | "notes";
const TABLES: Table[] = ["events", "players", "registrations", "announcements", "notes"];

interface AdminData {
  loading: boolean;
  error: string | null;
  events: EventRow[];
  players: Map<string, Player>;
  registrations: Registration[];
  notes: Map<string, string>;
  announcements: Announcement[];
  summaries: Map<string, EventSummary>;
  /** Waiting list position per registration id. */
  positions: Map<string, number>;
  reload: () => Promise<void>;
}

const Ctx = createContext<AdminData | null>(null);

export function AdminDataProvider({ children }: { children: ReactNode }) {
  const [events, setEvents] = useState<EventRow[]>([]);
  const [playerRows, setPlayerRows] = useState<Player[]>([]);
  const [registrations, setRegistrations] = useState<Registration[]>([]);
  const [noteRows, setNoteRows] = useState<{ player_id: string; note: string | null }[]>([]);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const timers = useRef<Partial<Record<Table, ReturnType<typeof setTimeout>>>>({});

  const load = useCallback(async (t: Table) => {
    if (t === "events") {
      const { data, error } = await sb.from("events").select("*").order("starts_at");
      if (error) throw error;
      setEvents(data as EventRow[]);
    } else if (t === "players") {
      const { data, error } = await sb.from("players").select("id,display_name,colour,avatar_path,created_at");
      if (error) throw error;
      setPlayerRows(data as Player[]);
    } else if (t === "registrations") {
      const { data, error } = await sb.from("registrations").select("id,event_id,player_id,status,created_at,promoted_at").order("created_at");
      if (error) throw error;
      setRegistrations(data as Registration[]);
    } else if (t === "notes") {
      const { data, error } = await sb.from("player_private").select("player_id,note");
      if (error) throw error;
      setNoteRows(data as { player_id: string; note: string | null }[]);
    } else {
      const { data, error } = await sb.from("announcements").select("*").order("created_at", { ascending: false });
      if (error) throw error;
      setAnnouncements(data as Announcement[]);
    }
  }, []);

  const reload = useCallback(async () => {
    try {
      await Promise.all(TABLES.map(load));
      setError(null);
    } catch (e) {
      console.error(e);
      setError("Kon de gegevens niet laden. Herlaad de pagina.");
    } finally {
      setLoading(false);
    }
  }, [load]);

  const schedule = useCallback((t: Table) => {
    clearTimeout(timers.current[t]);
    timers.current[t] = setTimeout(() => load(t).catch(console.error), 200);
  }, [load]);

  useEffect(() => {
    void reload();
    const ch = sb.channel("admin-live");
    (["events", "players", "registrations", "announcements"] as const).forEach((table) => {
      ch.on("postgres_changes", { event: "*", schema: "public", table }, () => {
        schedule(table);
        if (table === "players") schedule("notes");
      });
    });
    ch.subscribe((s) => {
      if (s === "SUBSCRIBED") void reload();
    });
    const pending = timers.current;
    return () => {
      Object.values(pending).forEach(clearTimeout);
      void sb.removeChannel(ch);
    };
  }, [reload, schedule]);

  const value = useMemo<AdminData>(() => {
    const players = new Map(playerRows.map((p) => [p.id, p]));
    const notes = new Map(noteRows.filter((n) => n.note).map((n) => [n.player_id, n.note as string]));
    const summaries = new Map<string, EventSummary>();
    const positions = new Map<string, number>();
    for (const e of events) {
      let confirmed = 0;
      let waiting = 0;
      for (const r of registrations) {
        if (r.event_id !== e.id) continue;
        if (r.status === "confirmed") confirmed++;
        else positions.set(r.id, ++waiting);
      }
      summaries.set(e.id, summariseEvent(e, confirmed, waiting));
    }
    return { loading, error, events, players, registrations, notes, announcements, summaries, positions, reload };
  }, [loading, error, events, playerRows, registrations, noteRows, announcements, reload]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

// oxlint-disable-next-line react/only-export-components
export function useAdminData(): AdminData {
  const v = useContext(Ctx);
  if (!v) throw new Error("useAdminData outside AdminDataProvider");
  return v;
}
