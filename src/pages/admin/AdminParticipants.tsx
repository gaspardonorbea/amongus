import { useMemo, useState, type FormEvent } from "react";
import { useOutletContext, useSearchParams } from "react-router";
import { ArrowUpCircle, Download, KeyRound, Plus, Search, Trash2, X } from "lucide-react";
import { useAdminData } from "../../hooks/AdminData";
import { staffSupabase as sb } from "../../lib/supabase";
import { adminCall, adminErrorMessage, type StaffRole } from "../../lib/staff";
import { ApiError } from "../../lib/api";
import { COLOURS, colourInfo } from "../../lib/colours";
import { formatDateTime, formatShortDay, formatRange } from "../../lib/time";
import { downloadCsv } from "../../lib/csv";
import type { EventRow, Registration } from "../../lib/types";
import { Avatar } from "../../components/Avatar";
import { ColourTag } from "../../components/ColourTag";

type StatusFilter = "all" | "confirmed" | "waiting";

export function AdminParticipants() {
  const { role } = useOutletContext<{ role: StaffRole }>();
  const isAdmin = role === "admin";
  const data = useAdminData();
  const { loading, events, players, registrations, notes, positions } = data;
  const [params, setParams] = useSearchParams();
  const moment = params.get("moment") ?? "all";
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<StatusFilter>("all");
  const [adding, setAdding] = useState(false);
  const [notice, setNotice] = useState<{ tone: "ok" | "error"; text: string; code?: string } | null>(null);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return registrations.filter((r) => {
      if (moment !== "all" && r.event_id !== moment) return false;
      if (status !== "all" && r.status !== status) return false;
      if (q && !(players.get(r.player_id)?.display_name.toLowerCase().includes(q))) return false;
      return true;
    });
  }, [registrations, players, moment, status, query]);

  const shownEvents = events.filter((e) => moment === "all" || e.id === moment);
  const slotsOf = (playerId: string) => registrations.filter((r) => r.player_id === playerId).length;

  function exportCsv() {
    const header = ["Moment", "Datum", "Bijnaam", "Kleur", "Status", "Wachtlijstplaats", "Ingeschreven op", "Notitie"];
    const body = shownEvents.flatMap((e) =>
      sortRows(rows.filter((r) => r.event_id === e.id), positions).map((r) => {
        const p = players.get(r.player_id);
        return [
          e.title, `${formatShortDay(e.starts_at)} ${formatRange(e.starts_at, e.ends_at)}`, p?.display_name ?? "",
          colourInfo(p?.colour)?.label ?? "", r.status === "confirmed" ? "Plaats" : "Wachtlijst",
          r.status === "waiting" ? positions.get(r.id) ?? "" : "", formatDateTime(r.created_at), notes.get(r.player_id) ?? "",
        ];
      }));
    downloadCsv(`deelnemers-${new Date().toISOString().slice(0, 10)}.csv`, [header, ...body]);
  }

  if (loading) return <div className="card h-64 animate-pulse" aria-busy="true" aria-label="Laden" />;

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-ink">Deelnemers</h1>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn btn-ghost" onClick={exportCsv} disabled={rows.length === 0}>
            <Download size={18} aria-hidden /> CSV
          </button>
          {isAdmin && !adding && (
            <button type="button" className="btn btn-cyan" onClick={() => setAdding(true)}><Plus size={18} aria-hidden /> Speler toevoegen</button>
          )}
        </div>
      </div>

      {adding && (
        <AddPlayer
          events={events}
          defaultEvent={moment !== "all" ? moment : undefined}
          onClose={() => setAdding(false)}
          onDone={(name, code) => {
            setAdding(false);
            setNotice({ tone: "ok", text: `${name} is toegevoegd. Geef deze spelerscode door, ze wordt maar één keer getoond:`, code });
          }}
        />
      )}

      {notice && (
        <div role="status" className={`flex items-start gap-3 rounded-2xl border-2 p-4 ${notice.tone === "ok" ? "border-lime bg-lime/10" : "border-red-hot bg-red/15"}`}>
          <div className="min-w-0 flex-1">
            <p className="font-medium text-ink">{notice.text}</p>
            {notice.code && <p className="mt-2 font-mono text-2xl font-bold tracking-[0.12em] text-yellow" data-testid="admin-player-code">{notice.code}</p>}
          </div>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setNotice(null)} aria-label="Melding sluiten"><X size={16} aria-hidden /></button>
        </div>
      )}

      <div className="card grid gap-3 p-4 sm:grid-cols-[1fr_auto_auto] sm:items-end">
        <div>
          <label htmlFor="p-search" className="field-label">Zoek op bijnaam</label>
          <div className="relative">
            <Search size={18} className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-ink-mute" aria-hidden />
            <input id="p-search" className="field !pl-10" value={query} onChange={(e) => setQuery(e.target.value)} type="search" />
          </div>
        </div>
        <div>
          <label htmlFor="p-moment" className="field-label">Moment</label>
          <select
            id="p-moment"
            className="field"
            value={moment}
            onChange={(e) => setParams(e.target.value === "all" ? {} : { moment: e.target.value }, { replace: true })}
          >
            <option value="all">Alle momenten</option>
            {events.map((e) => <option key={e.id} value={e.id}>{e.title}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="p-status" className="field-label">Status</label>
          <select id="p-status" className="field" value={status} onChange={(e) => setStatus(e.target.value as StatusFilter)}>
            <option value="all">Iedereen</option>
            <option value="confirmed">Met een plaats</option>
            <option value="waiting">Wachtlijst</option>
          </select>
        </div>
      </div>

      {shownEvents.map((e) => {
        const list = sortRows(rows.filter((r) => r.event_id === e.id), positions);
        const confirmed = registrations.filter((r) => r.event_id === e.id && r.status === "confirmed").length;
        if (list.length === 0 && (query || status !== "all")) return null;
        return (
          <section key={e.id} aria-labelledby={`h-${e.id}`} data-testid={`moment-${e.id}`}>
            <h2 id={`h-${e.id}`} className="mb-3 flex flex-wrap items-baseline gap-x-3 text-lg font-bold text-ink">
              {e.title}
              <span className="text-sm font-normal text-ink-mute">
                {formatShortDay(e.starts_at)} · {confirmed}{e.capacity_enabled ? ` / ${e.capacity}` : ""} met een plaats
              </span>
            </h2>
            {list.length === 0 ? (
              <p className="card p-4 text-ink-soft">Nog niemand.</p>
            ) : (
              <ul className="card divide-y divide-line/60">
                {list.map((r) => (
                  <Row
                    key={r.id}
                    r={r}
                    isAdmin={isAdmin}
                    lastSlot={slotsOf(r.player_id) <= 1}
                    otherEvents={events.filter((x) => x.id !== r.event_id)}
                    onNotice={setNotice}
                  />
                ))}
              </ul>
            )}
          </section>
        );
      })}
      {rows.length === 0 && (query || status !== "all") && <p className="card p-6 text-ink-soft">Niemand gevonden.</p>}
    </div>
  );

  function Row({ r, isAdmin, lastSlot, otherEvents, onNotice }: {
    r: Registration; isAdmin: boolean; lastSlot: boolean; otherEvents: EventRow[];
    onNotice: (n: { tone: "ok" | "error"; text: string; code?: string }) => void;
  }) {
    const p = players.get(r.player_id);
    const note = notes.get(r.player_id);
    const waiting = r.status === "waiting";
    const name = p?.display_name ?? "?";

    async function run(fn: () => PromiseLike<{ error: { message?: string; code?: string } | null }>, ok: string) {
      const { error } = await fn();
      if (error) onNotice({ tone: "error", text: adminErrorMessage(error) });
      else onNotice({ tone: "ok", text: ok });
      void data.reload();
    }

    async function remove() {
      if (lastSlot) {
        if (!confirm(`${name} uit dit moment halen? Dit is het enige moment van ${name}: de speler wordt volledig verwijderd, met foto.`)) return;
        try {
          await adminCall({ action: "remove_player", player_id: r.player_id });
          onNotice({ tone: "ok", text: `${name} is verwijderd.` });
        } catch (e) {
          onNotice({ tone: "error", text: e instanceof ApiError ? e.message : "Verwijderen lukte niet." });
        }
        void data.reload();
        return;
      }
      if (!confirm(`${name} uit dit moment halen?`)) return;
      await run(() => sb.from("registrations").delete().eq("id", r.id), `${name} is uit het moment gehaald.`);
    }

    async function resetCode() {
      if (!confirm(`Nieuwe spelerscode voor ${name}? De oude werkt dan niet meer. Toestellen waar ${name} al ingelogd is, blijven werken.`)) return;
      try {
        const res = await adminCall<{ player_code: string }>({ action: "reset_code", player_id: r.player_id });
        onNotice({ tone: "ok", text: `Nieuwe spelerscode voor ${name}. Geef ze door, ze wordt maar één keer getoond:`, code: res.player_code });
      } catch (e) {
        onNotice({ tone: "error", text: e instanceof ApiError ? e.message : "Dat lukte niet." });
      }
    }

    return (
      <li className="flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-3" data-testid={`row-${r.id}`} data-status={r.status}>
        <Avatar name={name} colour={p?.colour} path={p?.avatar_path} size={40} />
        <div className="min-w-0 flex-1 basis-48">
          <p className="flex items-center gap-2 font-semibold text-ink">
            <ColourTag colour={p?.colour} /> <span className="truncate">{name}</span>
            {waiting ? (
              <span className="pill text-yellow">Wachtlijst {positions.get(r.id)}</span>
            ) : (
              <span className="pill text-lime">Plaats</span>
            )}
          </p>
          <p className="text-xs text-ink-mute">
            Ingeschreven {formatDateTime(r.created_at)}
            {r.promoted_at && ` · doorgeschoven ${formatDateTime(r.promoted_at)}`}
          </p>
          {note && <p className="mt-1 text-sm whitespace-pre-line text-ink-soft"><span className="text-ink-mute">Notitie:</span> {note}</p>}
        </div>
        {isAdmin && (
          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:flex-nowrap">
            {waiting && (
              <button type="button" className="btn btn-yellow btn-sm" onClick={() => run(() => sb.rpc("admin_promote", { p_registration_id: r.id }), `${name} heeft nu een plaats.`)}>
                <ArrowUpCircle size={16} aria-hidden /> Doorschuiven
              </button>
            )}
            {otherEvents.length > 0 && (
              <select
                className="field !min-h-11 min-w-0 flex-1 !py-1.5 text-sm sm:w-44 sm:flex-none"
                aria-label={`${name} verplaatsen naar`}
                value=""
                onChange={(e) => {
                  const to = otherEvents.find((x) => x.id === e.target.value);
                  if (!to || !confirm(`${name} verplaatsen naar ${to.title}?`)) return;
                  void run(() => sb.rpc("admin_move", { p_registration_id: r.id, p_to_event: to.id }), `${name} is verplaatst naar ${to.title}.`);
                }}
              >
                <option value="">Verplaatsen…</option>
                {otherEvents.map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}
              </select>
            )}
            <button type="button" className="btn btn-ghost btn-sm" onClick={resetCode} aria-label={`Nieuwe spelerscode voor ${name}`} title="Nieuwe spelerscode">
              <KeyRound size={16} aria-hidden />
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={remove} aria-label={`${name} uit dit moment halen`} title="Uit dit moment halen">
              <Trash2 size={16} aria-hidden />
            </button>
          </div>
        )}
      </li>
    );
  }
}

/** Confirmed first (by sign-up time), then the waiting list in order. */
function sortRows(list: Registration[], positions: Map<string, number>): Registration[] {
  return [...list].sort((a, b) => {
    if (a.status !== b.status) return a.status === "confirmed" ? -1 : 1;
    if (a.status === "waiting") return (positions.get(a.id) ?? 0) - (positions.get(b.id) ?? 0);
    return a.created_at.localeCompare(b.created_at);
  });
}

function AddPlayer({ events, defaultEvent, onClose, onDone }: {
  events: EventRow[]; defaultEvent?: string; onClose: () => void; onDone: (name: string, code: string) => void;
}) {
  const [nickname, setNickname] = useState("");
  const [colour, setColour] = useState("");
  const [note, setNote] = useState("");
  const [picked, setPicked] = useState<string[]>(defaultEvent ? [defaultEvent] : []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (picked.length === 0) return setError("Kies minstens één moment.");
    setBusy(true);
    try {
      const res = await adminCall<{ display_name: string; player_code: string }>({
        action: "add_player", nickname, colour: colour || null, note, event_ids: picked,
      });
      onDone(res.display_name, res.player_code);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Toevoegen lukte niet.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="card grid gap-5 p-5 sm:p-6" aria-label="Speler toevoegen">
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="add-nick" className="field-label">Bijnaam</label>
          <input id="add-nick" className="field" value={nickname} onChange={(e) => setNickname(e.target.value)} maxLength={24} required />
        </div>
        <div>
          <label htmlFor="add-colour" className="field-label">Kleur</label>
          <select id="add-colour" className="field" value={colour} onChange={(e) => setColour(e.target.value)}>
            <option value="">Geen kleur</option>
            {COLOURS.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
          </select>
        </div>
      </div>
      <fieldset>
        <legend className="field-label">Momenten</legend>
        <div className="flex flex-wrap gap-x-6 gap-y-2">
          {events.map((ev) => (
            <label key={ev.id} className="flex min-h-11 items-center gap-2.5 text-ink">
              <input
                type="checkbox"
                className="h-5 w-5 accent-[var(--color-cyan)]"
                checked={picked.includes(ev.id)}
                onChange={() => setPicked((cur) => (cur.includes(ev.id) ? cur.filter((x) => x !== ev.id) : [...cur, ev.id]))}
              />
              {ev.title}
            </label>
          ))}
        </div>
        <p className="mt-1 text-sm text-ink-mute">Is een moment volzet, dan komt de speler op de wachtlijst.</p>
      </fieldset>
      <div>
        <label htmlFor="add-note" className="field-label">Notitie (optioneel)</label>
        <input id="add-note" className="field" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} />
      </div>
      {error && <p role="alert" className="rounded-xl border-2 border-red-hot bg-red/15 p-3 font-medium text-ink">{error}</p>}
      <div className="flex flex-wrap gap-3">
        <button type="submit" className="btn btn-cyan" disabled={busy}>{busy ? "Toevoegen…" : "Toevoegen"}</button>
        <button type="button" className="btn btn-ghost" onClick={onClose}>Annuleren</button>
      </div>
    </form>
  );
}
