import { useState, type FormEvent } from "react";
import { Pencil, Plus, Siren, Trash2 } from "lucide-react";
import { useAdminData } from "../../hooks/AdminData";
import { staffSupabase as sb } from "../../lib/supabase";
import type { Announcement } from "../../lib/types";
import { formatDateTime } from "../../lib/time";

export function AdminAnnouncements() {
  const { loading, announcements, events } = useAdminData();
  const [editing, setEditing] = useState<string | "new" | null>(null);
  const title = (id: string | null) => (id ? events.find((e) => e.id === id)?.title ?? "?" : "Alle speelmomenten");

  if (loading) return <div className="card h-64 animate-pulse" aria-busy="true" aria-label="Laden" />;

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-ink">Aankondigingen</h1>
        {editing !== "new" && (
          <button type="button" className="btn btn-cyan" onClick={() => setEditing("new")}><Plus size={18} aria-hidden /> Nieuwe aankondiging</button>
        )}
      </div>
      {editing === "new" && <AnnouncementForm onClose={() => setEditing(null)} />}
      {announcements.length === 0 && editing !== "new" ? (
        <p className="card p-6 text-ink-soft">Nog geen aankondigingen. Ze verschijnen meteen op de site en in de game rooms.</p>
      ) : (
        <ul className="grid gap-3">
          {announcements.map((a) =>
            editing === a.id ? (
              <li key={a.id}><AnnouncementForm a={a} onClose={() => setEditing(null)} /></li>
            ) : (
              <li key={a.id} className={`card flex flex-wrap items-start justify-between gap-4 p-4 sm:p-5 ${a.is_important ? "!border-red-hot" : ""}`}>
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-2 font-bold text-ink">
                    {a.is_important && <Siren size={18} className="text-red-hot" aria-label="Belangrijk" />}
                    {a.title}
                  </p>
                  {a.body && <p className="mt-1 whitespace-pre-line text-ink-soft">{a.body}</p>}
                  <p className="mt-2 text-xs text-ink-mute">{formatDateTime(a.created_at)} · {title(a.event_id)}</p>
                </div>
                <div className="flex gap-2">
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditing(a.id)}><Pencil size={16} aria-hidden /> Aanpassen</button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    aria-label={`${a.title} verwijderen`}
                    onClick={async () => {
                      if (!confirm(`"${a.title}" verwijderen?`)) return;
                      const { error } = await sb.from("announcements").delete().eq("id", a.id);
                      if (error) alert("Verwijderen lukte niet.");
                    }}
                  >
                    <Trash2 size={16} aria-hidden />
                  </button>
                </div>
              </li>
            ),
          )}
        </ul>
      )}
    </div>
  );
}

function AnnouncementForm({ a, onClose }: { a?: Announcement; onClose: () => void }) {
  const { events } = useAdminData();
  const [title, setTitle] = useState(a?.title ?? "");
  const [body, setBody] = useState(a?.body ?? "");
  const [eventId, setEventId] = useState(a?.event_id ?? "");
  const [important, setImportant] = useState(a?.is_important ?? false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) return setError("Geef een titel.");
    setBusy(true);
    const row = { title: title.trim(), body: body.trim(), event_id: eventId || null, is_important: important };
    const { error } = a ? await sb.from("announcements").update(row).eq("id", a.id) : await sb.from("announcements").insert(row);
    setBusy(false);
    if (error) return setError("Opslaan lukte niet.");
    onClose();
  }

  const id = a?.id ?? "new";
  return (
    <form onSubmit={save} className="card grid gap-5 p-5 sm:p-6" aria-label={a ? "Aankondiging aanpassen" : "Nieuwe aankondiging"}>
      <div>
        <label htmlFor={`at-${id}`} className="field-label">Titel</label>
        <input id={`at-${id}`} className="field" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} />
      </div>
      <div>
        <label htmlFor={`ab-${id}`} className="field-label">Tekst (optioneel)</label>
        <textarea id={`ab-${id}`} className="field" value={body} onChange={(e) => setBody(e.target.value)} maxLength={2000} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor={`ae-${id}`} className="field-label">Voor</label>
          <select id={`ae-${id}`} className="field" value={eventId} onChange={(e) => setEventId(e.target.value)}>
            <option value="">Alle speelmomenten</option>
            {events.map((ev) => <option key={ev.id} value={ev.id}>{ev.title}</option>)}
          </select>
        </div>
        <label className="flex min-h-11 items-center gap-3 self-end font-medium text-ink">
          <input type="checkbox" className="h-5 w-5 accent-[var(--color-red-hot)]" checked={important} onChange={(e) => setImportant(e.target.checked)} />
          Belangrijk (valt extra op)
        </label>
      </div>
      {error && <p role="alert" className="rounded-xl border-2 border-red-hot bg-red/15 p-3 font-medium text-ink">{error}</p>}
      <div className="flex flex-wrap gap-3">
        <button type="submit" className="btn btn-cyan" disabled={busy}>{busy ? "Opslaan…" : a ? "Opslaan" : "Publiceren"}</button>
        <button type="button" className="btn btn-ghost" onClick={onClose}>Annuleren</button>
      </div>
    </form>
  );
}
