import { useState, type FormEvent } from "react";
import { Link, useOutletContext } from "react-router";
import { Headphones, Pencil, Plus, Trash2 } from "lucide-react";
import { useAdminData } from "../../hooks/AdminData";
import { staffSupabase as sb } from "../../lib/supabase";
import type { EventRow, EventStatus } from "../../lib/types";
import type { StaffRole } from "../../lib/staff";
import { formatDay, formatRange, fromBrusselsInput, toBrusselsInput } from "../../lib/time";
import { StatusPill } from "../../components/StatusPill";

const STATUS_LABEL: Record<EventStatus, string> = {
  draft: "Concept (verborgen)",
  open: "Open",
  closed: "Gesloten",
  live: "Live",
  finished: "Afgelopen",
};

interface Draft {
  title: string;
  date: string;
  start: string;
  end: string;
  status: EventStatus;
  registration_open: boolean;
  capacity_enabled: boolean;
  capacity: string;
}

function toDraft(e?: EventRow): Draft {
  if (!e) return { title: "", date: "", start: "20:00", end: "23:00", status: "draft", registration_open: false, capacity_enabled: false, capacity: "10" };
  const s = toBrusselsInput(e.starts_at);
  return {
    title: e.title, date: s.date, start: s.time, end: toBrusselsInput(e.ends_at).time, status: e.status,
    registration_open: e.registration_open, capacity_enabled: e.capacity_enabled, capacity: String(e.capacity ?? 10),
  };
}

export function AdminEvents() {
  const { role } = useOutletContext<{ role: StaffRole }>();
  const isAdmin = role === "admin";
  const { loading, events, summaries, registrations } = useAdminData();
  const [editing, setEditing] = useState<string | "new" | null>(null);

  if (loading) return <div className="card h-64 animate-pulse" aria-busy="true" aria-label="Laden" />;

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-ink">Speelmomenten</h1>
        {isAdmin && editing !== "new" && (
          <button type="button" className="btn btn-cyan" onClick={() => setEditing("new")}><Plus size={18} aria-hidden /> Nieuw moment</button>
        )}
      </div>
      {!isAdmin && <p className="text-sm text-ink-mute">Alleen admins kunnen momenten aanpassen.</p>}

      {editing === "new" && <EventForm onClose={() => setEditing(null)} />}

      {events.length === 0 && editing !== "new" ? (
        <p className="card p-6 text-ink-soft">Nog geen momenten.</p>
      ) : (
        <ul className="grid gap-3">
          {events.map((e) =>
            editing === e.id ? (
              <li key={e.id}><EventForm event={e} onClose={() => setEditing(null)} /></li>
            ) : (
              <li key={e.id} className="card flex flex-wrap items-center justify-between gap-4 p-4 sm:p-5" data-testid={`event-${e.id}`}>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-bold text-ink">{e.title}</h2>
                    {e.status === "draft" ? <span className="pill text-ink-mute">Concept</span> : <StatusPill phase={summaries.get(e.id)!.phase} />}
                  </div>
                  <p className="text-sm text-ink-soft">{formatDay(e.starts_at)} · {formatRange(e.starts_at, e.ends_at)}</p>
                  <p className="text-sm text-ink-mute">
                    Inschrijvingen {e.registration_open ? "open" : "dicht"} · {e.capacity_enabled ? `max ${e.capacity} plaatsen` : "geen maximum"}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Link to={`/room/${e.id}`} className="btn btn-cyan btn-sm" data-testid={`open-room-${e.id}`}><Headphones size={16} aria-hidden /> Game room</Link>
                {isAdmin && (
                  <>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditing(e.id)}><Pencil size={16} aria-hidden /> Aanpassen</button>
                    <DeleteEvent e={e} count={registrations.filter((r) => r.event_id === e.id).length} />
                  </>
                )}
                </div>
              </li>
            ),
          )}
        </ul>
      )}
    </div>
  );
}

function DeleteEvent({ e, count }: { e: EventRow; count: number }) {
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      className="btn btn-ghost btn-sm"
      disabled={busy}
      aria-label={`${e.title} verwijderen`}
      onClick={async () => {
        const warn = count ? ` Er ${count === 1 ? "is 1 inschrijving" : `zijn ${count} inschrijvingen`} voor dit moment; die verdwijnen mee.` : "";
        if (!confirm(`"${e.title}" verwijderen?${warn}`)) return;
        setBusy(true);
        const { error } = await sb.from("events").delete().eq("id", e.id);
        setBusy(false);
        if (error) alert("Verwijderen lukte niet.");
      }}
    >
      <Trash2 size={16} aria-hidden />
    </button>
  );
}

function EventForm({ event, onClose }: { event?: EventRow; onClose: () => void }) {
  const [d, setD] = useState<Draft>(() => toDraft(event));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((cur) => ({ ...cur, [k]: v }));

  async function save(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const title = d.title.trim();
    if (!title) return setError("Geef een naam.");
    if (title.length > 80) return setError("De naam mag maximaal 80 tekens hebben.");
    if (!d.date || !d.start || !d.end) return setError("Vul datum, beginuur en einduur in.");
    const cap = Number.parseInt(d.capacity, 10);
    if (d.capacity_enabled && !(cap >= 1 && cap <= 1000)) return setError("Het maximum moet tussen 1 en 1000 liggen.");
    const starts = fromBrusselsInput(d.date, d.start);
    let ends = fromBrusselsInput(d.date, d.end);
    // An end time at or before the start means the slot runs past midnight.
    if (ends <= starts) ends = new Date(new Date(ends).getTime() + 86_400_000).toISOString();

    const row = {
      title, starts_at: starts, ends_at: ends, status: d.status, registration_open: d.registration_open,
      capacity_enabled: d.capacity_enabled, capacity: d.capacity_enabled ? cap : null,
    };
    setBusy(true);
    const { error } = event ? await sb.from("events").update(row).eq("id", event.id) : await sb.from("events").insert(row);
    setBusy(false);
    if (error) {
      console.error(error);
      return setError(error.code === "42501" ? "Alleen een admin mag dit." : "Opslaan lukte niet. Controleer de velden.");
    }
    onClose();
  }

  const id = event?.id ?? "new";
  return (
    <form onSubmit={save} className="card grid gap-5 p-5 sm:p-6" aria-label={event ? `${event.title} aanpassen` : "Nieuw moment"}>
      <div>
        <label htmlFor={`t-${id}`} className="field-label">Naam</label>
        <input id={`t-${id}`} className="field" value={d.title} onChange={(e) => set("title", e.target.value)} maxLength={80} placeholder="Moment 1: vrijdagavond" />
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <div>
          <label htmlFor={`d-${id}`} className="field-label">Datum</label>
          <input id={`d-${id}`} type="date" className="field" value={d.date} onChange={(e) => set("date", e.target.value)} />
        </div>
        <div>
          <label htmlFor={`s-${id}`} className="field-label">Beginuur</label>
          <input id={`s-${id}`} type="time" className="field" value={d.start} onChange={(e) => set("start", e.target.value)} />
        </div>
        <div>
          <label htmlFor={`e-${id}`} className="field-label">Einduur</label>
          <input id={`e-${id}`} type="time" className="field" value={d.end} onChange={(e) => set("end", e.target.value)} />
        </div>
      </div>
      <p className="-mt-2 text-sm text-ink-mute">Belgische tijd. Ligt het einduur voor het beginuur, dan loopt het moment over middernacht.</p>
      <div className="grid gap-4 sm:grid-cols-3">
        <div>
          <label htmlFor={`st-${id}`} className="field-label">Status</label>
          <select id={`st-${id}`} className="field" value={d.status} onChange={(e) => set("status", e.target.value as EventStatus)}>
            {(Object.keys(STATUS_LABEL) as EventStatus[]).map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
          </select>
        </div>
        <label className="flex min-h-11 items-center gap-3 self-end font-medium text-ink">
          <input type="checkbox" className="h-5 w-5 accent-[var(--color-cyan)]" checked={d.registration_open} onChange={(e) => set("registration_open", e.target.checked)} />
          Inschrijvingen open
        </label>
        <div className="flex items-end gap-3">
          <label className="flex min-h-11 items-center gap-3 font-medium text-ink">
            <input type="checkbox" className="h-5 w-5 accent-[var(--color-cyan)]" checked={d.capacity_enabled} onChange={(e) => set("capacity_enabled", e.target.checked)} />
            Maximum
          </label>
          {d.capacity_enabled && (
            <input
              type="number"
              min={1}
              max={1000}
              className="field w-24"
              value={d.capacity}
              onChange={(e) => set("capacity", e.target.value)}
              aria-label="Maximum aantal plaatsen"
            />
          )}
        </div>
      </div>
      {d.status === "open" && !d.registration_open && (
        <p className="text-sm text-yellow">Status is open, maar de inschrijvingen staan dicht: niemand kan zich inschrijven.</p>
      )}
      {error && <p role="alert" className="rounded-xl border-2 border-red-hot bg-red/15 p-3 font-medium text-ink">{error}</p>}
      <div className="flex flex-wrap gap-3">
        <button type="submit" className="btn btn-cyan" disabled={busy}>{busy ? "Opslaan…" : "Opslaan"}</button>
        <button type="button" className="btn btn-ghost" onClick={onClose}>Annuleren</button>
      </div>
    </form>
  );
}
