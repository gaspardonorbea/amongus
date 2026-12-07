// Public live data: events, players, registrations and announcements, kept in sync
// with Supabase Realtime. Anon can only read public-safe rows (RLS).
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { supabase, supabaseConfigured } from "../lib/supabase";
import type { Announcement, EventRow, Player, Registration } from "../lib/types";
import { summariseEvent, type EventSummary } from "../lib/eventStatus";

type Table = "events" | "players" | "registrations" | "announcements";
const TABLES: Table[] = ["events", "players", "registrations", "announcements"];
export type RealtimeState = "connecting" | "live" | "offline";

interface LiveData {
  loading: boolean;
  error: string | null;
  events: EventRow[];
  registrations: Registration[];
  players: Map<string, Player>;
  announcements: Announcement[];
  realtime: RealtimeState;
  summaries: Map<string, EventSummary>;
  refresh: () => void;
}

const Ctx = createContext<LiveData | null>(null);

const REG_COLUMNS = "id,event_id,player_id,status,created_at,promoted_at";
const PLAYER_COLUMNS = "id,display_name,colour,avatar_path,created_at";

export function LiveDataProvider({ children }: { children: ReactNode }) {
  const [events, setEvents] = useState<EventRow[]>([]);
  const [registrations, setRegistrations] = useState<Registration[]>([]);
  const [playerRows, setPlayerRows] = useState<Player[]>([]);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(supabaseConfigured ? null : "Supabase is niet ingesteld (zie README).");
  const [realtime, setRealtime] = useState<RealtimeState>("connecting");
  const timers = useRef<Partial<Record<Table, ReturnType<typeof setTimeout>>>>({});

  const load = useCallback(async (table: Table) => {
    if (table === "events") {
      const { data, error } = await supabase.from("events").select("*").order("starts_at");
      if (error) throw error;
      setEvents(data as EventRow[]);
    } else if (table === "players") {
      const { data, error } = await supabase.from("players").select(PLAYER_COLUMNS);
      if (error) throw error;
      setPlayerRows(data as Player[]);
    } else if (table === "registrations") {
      const { data, error } = await supabase.from("registrations").select(REG_COLUMNS).order("created_at");
      if (error) throw error;
      setRegistrations(data as Registration[]);
    } else {
      const { data, error } = await supabase.from("announcements").select("*").order("created_at", { ascending: false });
      if (error) throw error;
      setAnnouncements(data as Announcement[]);
    }
  }, []);

  const loadAll = useCallback(async () => {
    if (!supabaseConfigured) return;
    try {
      await Promise.all(TABLES.map(load));
      setError(null);
    } catch (e) {
      console.error(e);
      setError("Kon de eventgegevens niet laden. Controleer je verbinding en herlaad de pagina.");
    } finally {
      setLoading(false);
    }
  }, [load]);

  // Debounced per-table reload on change notifications (bursts collapse).
  const schedule = useCallback((table: Table) => {
    clearTimeout(timers.current[table]);
    timers.current[table] = setTimeout(() => {
      load(table).catch((e) => console.error(e));
    }, 200);
  }, [load]);

  useEffect(() => {
    if (!supabaseConfigured) {
      setLoading(false);
      return;
    }
    loadAll();
    const channel = supabase.channel("public-live");
    TABLES.forEach((table) => {
      channel.on("postgres_changes", { event: "*", schema: "public", table }, () => schedule(table));
    });
    channel.subscribe((status) => {
      if (status === "SUBSCRIBED") {
        setRealtime("live");
        // Catch up on anything missed while disconnected.
        loadAll();
      } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
        setRealtime("offline");
      }
    });
    const onVisible = () => {
      if (document.visibilityState === "visible") loadAll();
    };
    document.addEventListener("visibilitychange", onVisible);
    const pending = timers.current;
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      Object.values(pending).forEach((t) => clearTimeout(t));
      supabase.removeChannel(channel);
    };
  }, [loadAll, schedule]);

  const summaries = useMemo(() => {
    const m = new Map<string, EventSummary>();
    for (const e of events) {
      let confirmed = 0;
      let waiting = 0;
      for (const r of registrations) {
        if (r.event_id !== e.id) continue;
        if (r.status === "confirmed") confirmed++;
        else waiting++;
      }
      m.set(e.id, summariseEvent(e, confirmed, waiting));
    }
    return m;
  }, [events, registrations]);

  const players = useMemo(() => new Map(playerRows.map((p) => [p.id, p])), [playerRows]);

  const value = useMemo<LiveData>(() => ({
    loading, error, events, registrations, players, announcements, realtime, summaries, refresh: loadAll,
  }), [loading, error, events, registrations, players, announcements, realtime, summaries, loadAll]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

// oxlint-disable-next-line react/only-export-components
export function useLiveData(): LiveData {
  const v = useContext(Ctx);
  if (!v) throw new Error("useLiveData outside LiveDataProvider");
  return v;
}
