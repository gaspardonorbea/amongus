import { useCallback, useEffect, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router";
import { CalendarDays, KeyRound, Link2, RefreshCw, ShieldAlert, Smartphone } from "lucide-react";
import { changeMoment, whoami, ApiError, type MySlot, type WhoAmI } from "../lib/api";
import { clearIdentity, consumeLinkFragment, personalLink, saveIdentity, useIdentity } from "../lib/identity";
import { useLiveData } from "../hooks/LiveData";
import { formatDay, formatRange } from "../lib/time";
import { Avatar } from "../components/Avatar";
import { ColourTag } from "../components/ColourTag";
import { CopyButton } from "../components/CopyButton";
import { Announcements } from "../components/Announcements";

type LoadState =
  | { kind: "loading" }
  | { kind: "ok"; data: WhoAmI }
  | { kind: "invalid"; message: string }
  | { kind: "network"; message: string };

export function MePage() {
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  // "Just registered" is shown once: the browser keeps history state across a
  // reload, so read it into local state and clear it from history.
  const [justRegistered] = useState(() => Boolean((location.state as { justRegistered?: boolean } | null)?.justRegistered));
  useEffect(() => {
    if (location.state) navigate(location.pathname + location.search, { replace: true, state: null });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const me = useIdentity();
  const { events, registrations, summaries } = useLiveData();
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [busy, setBusy] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  // A personal link (#p=...&t=...) restores access on this device. Consumed
  // synchronously on first render so the token leaves the address bar at once.
  const [linkConsumed] = useState(() => {
    const fromLink = consumeLinkFragment();
    if (fromLink) saveIdentity(fromLink);
    return true;
  });

  const check = useCallback(async () => {
    if (!me) return;
    try {
      const data = await whoami(me.player_id, me.access_token);
      setState({ kind: "ok", data });
      if (me.display_name !== data.player.display_name) saveIdentity({ ...me, display_name: data.player.display_name });
    } catch (e) {
      const err = e instanceof ApiError ? e : new ApiError(0, "network", "Kon de server niet bereiken.");
      if (err.status === 401 || err.status === 404) setState({ kind: "invalid", message: err.message });
      else setState({ kind: "network", message: err.message });
    }
  }, [me]);

  useEffect(() => {
    if (linkConsumed) check();
    // Only re-check when the stored identity changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linkConsumed, me?.player_id, me?.access_token]);

  // Realtime: notice changes to my slots (promotion, moves, removals by a host).
  const liveKey = me
    ? registrations.filter((r) => r.player_id === me.player_id).map((r) => `${r.event_id}:${r.status}`).sort().join()
    : "";
  const loadedKey = state.kind === "ok"
    ? state.data.registrations.map((r) => `${r.event_id}:${r.status}`).sort().join()
    : "";
  useEffect(() => {
    if (state.kind === "ok" && liveKey && liveKey !== loadedKey && !busy) check();
  }, [liveKey]); // eslint-disable-line react-hooks/exhaustive-deps

  async function act(action: "join" | "leave", eventId: string) {
    if (!me) return;
    setBusy(eventId);
    setActionError(null);
    try {
      const data = await changeMoment(me.player_id, me.access_token, action, eventId);
      setState({ kind: "ok", data });
      if (params.has("add")) setParams({}, { replace: true });
    } catch (e) {
      const err = e instanceof ApiError ? e : new ApiError(0, "network", "Kon de server niet bereiken.");
      if (err.status === 401) setState({ kind: "invalid", message: err.message });
      else setActionError(err.message);
    } finally {
      setBusy(null);
    }
  }

  if (!linkConsumed) return null;

  if (!me) {
    return (
      <Shell>
        <h1 className="display text-5xl text-ink">Nog niet ingeschreven</h1>
        <p className="mt-3 text-ink-soft">Dit toestel is nog niet ingeschreven.</p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link to="/register" className="btn btn-primary">Inschrijven</Link>
          <Link to="/rejoin" className="btn btn-ghost">Al ingeschreven? Terug binnen</Link>
        </div>
      </Shell>
    );
  }

  if (state.kind === "loading") {
    return (
      <Shell>
        <div className="card h-72 animate-pulse" aria-busy="true" aria-label="Je inschrijving laden" />
      </Shell>
    );
  }

  if (state.kind === "invalid") {
    return (
      <Shell>
        <div className="card p-6 sm:p-8">
          <ShieldAlert size={36} className="text-red-hot" aria-hidden />
          <h1 className="mt-3 text-2xl font-bold text-ink">Dit toestel heeft geen toegang meer</h1>
          <p className="mt-2 text-ink-soft">{state.message}</p>
          <p className="mt-2 text-sm text-ink-mute">
            Dat gebeurt als je op een ander toestel Terug binnen gebruikte (dan werkt de oude link niet meer), of als een admin je inschrijving verwijderde.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link to="/rejoin" className="btn btn-cyan" onClick={() => clearIdentity()}>Terug binnen met mijn spelerscode</Link>
            <button type="button" className="btn btn-ghost" onClick={() => clearIdentity()}>Vergeet dit toestel</button>
          </div>
        </div>
      </Shell>
    );
  }

  if (state.kind === "network") {
    return (
      <Shell>
        <div className="card p-6 sm:p-8">
          <h1 className="text-2xl font-bold text-ink">De server is niet bereikbaar</h1>
          <p className="mt-2 text-ink-soft">{state.message} Je inschrijving staat nog op dit toestel.</p>
          <button type="button" className="btn btn-cyan mt-6" onClick={check}>
            <RefreshCw size={18} aria-hidden /> Opnieuw proberen
          </button>
        </div>
      </Shell>
    );
  }

  const { player, registrations: mine } = state.data;
  const waitingSlots = mine.filter((r) => r.status === "waiting");
  const allWaiting = mine.length > 0 && waitingSlots.length === mine.length;
  const mineIds = new Set(mine.map((r) => r.event_id));
  const addable = events.filter((e) => !mineIds.has(e.id) && summaries.get(e.id)?.canRegister);
  const highlight = params.get("add");

  return (
    <Shell>
      {/* Status banner: unmistakable confirmed vs waiting list. */}
      <div
        className={`rise-in rounded-3xl border-[3px] border-black p-6 sm:p-8 ${mine.length === 0 ? "bg-panel-2 text-ink" : allWaiting ? "bg-yellow text-[#2a2400]" : "bg-lime text-[#08300a]"}`}
        style={{ boxShadow: "var(--shadow-lift)" }}
        data-testid="registration-status"
        data-status={allWaiting ? "waiting" : "confirmed"}
      >
        <div className="flex flex-wrap items-center gap-5">
          <Avatar name={player.display_name} colour={player.colour} path={player.avatar_path} size={84} />
          <div className="min-w-0">
            <h1 className="flex items-center gap-2 text-2xl font-bold sm:text-3xl">
              <ColourTag colour={player.colour} />
              <span className="truncate">{player.display_name}</span>
            </h1>
            <p className="display mt-1 text-3xl sm:text-4xl">
              {mine.length === 0 ? "Geen momenten meer" : allWaiting ? "Je staat op de wachtlijst" : justRegistered ? "Je bent erbij!" : "Je bent ingeschreven"}
            </p>
          </div>
        </div>
        {waitingSlots.length > 0 && !allWaiting && (
          <p className="mt-3 font-medium">Voor {waitingSlots.length === 1 ? "één moment" : `${waitingSlots.length} momenten`} sta je op de wachtlijst. Zie hieronder.</p>
        )}
      </div>

      <section className="mt-10" aria-labelledby="mine-title">
        <h2 id="mine-title" className="mb-4 text-2xl font-bold text-ink">Jouw momenten</h2>
        {mine.length === 0 && (
          <p className="card p-5 text-ink-soft">Je bent voor geen enkel moment meer ingeschreven. Kies hieronder een moment, of vraag het aan de host.</p>
        )}
        <ul className="grid gap-3">
          {mine.map((r) => (
            <Slot key={r.id} r={r} canLeave={mine.length > 1} busy={busy === r.event_id} onLeave={() => act("leave", r.event_id)} />
          ))}
        </ul>
      </section>

      {addable.length > 0 && (
        <section className="mt-10" aria-labelledby="add-title">
          <h2 id="add-title" className="mb-4 text-2xl font-bold text-ink">Nog een moment erbij?</h2>
          <ul className="grid gap-3">
            {addable.map((e) => {
              const s = summaries.get(e.id)!;
              return (
                <li
                  key={e.id}
                  className={`card flex flex-wrap items-center justify-between gap-4 p-4 sm:p-5 ${highlight === e.id ? "!border-cyan" : ""}`}
                  data-testid={`add-${e.id}`}
                >
                  <div className="min-w-0">
                    <p className="font-bold text-ink">{e.title}</p>
                    <p className="text-sm text-ink-soft">{formatDay(e.starts_at)} · {formatRange(e.starts_at, e.ends_at)}</p>
                    {s.joinsWaitlist && <p className="text-sm font-semibold text-yellow">Volzet: je komt op de wachtlijst</p>}
                  </div>
                  <button
                    type="button"
                    className={`btn ${s.joinsWaitlist ? "btn-yellow" : "btn-primary"}`}
                    disabled={busy !== null}
                    onClick={() => act("join", e.id)}
                  >
                    {busy === e.id ? "Even geduld…" : s.joinsWaitlist ? "Op de wachtlijst" : "Ook inschrijven"}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {actionError && (
        <p role="alert" className="mt-6 rounded-xl border-2 border-red-hot bg-red/15 p-3 font-medium text-ink">{actionError}</p>
      )}

      <details className="card group mt-10 overflow-hidden !rounded-2xl" open={justRegistered}>
        <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 px-5 py-4 font-semibold text-ink [&::-webkit-details-marker]:hidden">
          <Smartphone size={20} className="text-cyan" aria-hidden />
          Op een ander toestel verder
        </summary>
        <div className="grid gap-6 border-t-2 border-line px-5 py-5 sm:grid-cols-2">
          <p className="text-sm text-ink-soft sm:col-span-2">
            Deze browser onthoudt je. Enkel als je een andere gsm of computer gebruikt, heb je een van deze twee nodig.
          </p>
          <div>
            <h3 className="flex items-center gap-2 font-semibold text-ink"><KeyRound size={18} className="text-yellow" aria-hidden /> Spelerscode</h3>
            {me.player_code ? (
              <>
                <p className="mt-2 font-mono text-3xl font-bold tracking-[0.12em] text-yellow" data-testid="player-code">{me.player_code}</p>
                <p className="mt-1 text-sm text-ink-mute">Met je bijnaam en deze code ga je via Terug binnen weer naar binnen.</p>
                <div className="mt-3"><CopyButton text={me.player_code} label="Spelerscode kopiëren" /></div>
              </>
            ) : (
              <p className="mt-2 text-sm text-ink-soft">
                Je spelerscode werd getoond op het toestel waarmee je je inschreef. We bewaren hem niet leesbaar, dus we kunnen hem hier niet tonen.
              </p>
            )}
          </div>
          <div>
            <h3 className="flex items-center gap-2 font-semibold text-ink"><Link2 size={18} className="text-cyan" aria-hidden /> Persoonlijke link</h3>
            <p className="mt-1 text-sm text-ink-mute">Opent je pagina meteen. Deel hem niet in groepschats: wie hem heeft, kan zich als jou voordoen.</p>
            <div className="mt-3"><CopyButton text={personalLink(me)} label="Mijn persoonlijke link kopiëren" /></div>
          </div>
          <p className="text-xs text-ink-mute sm:col-span-2">
            Speler-ID: <span className="font-mono break-all" data-testid="player-id">{player.id}</span>
          </p>
        </div>
      </details>

      <section className="mt-10" aria-label="Aankondigingen">
        <Announcements />
      </section>

      <div className="mt-10 flex flex-wrap gap-3">
        <Link to="/crew" className="btn btn-ghost">Wie komt er?</Link>
        <button
          type="button"
          className="btn btn-ghost"
          onClick={() => {
            if (confirm("Je inschrijving vergeten op dit toestel? Je blijft ingeschreven; via Terug binnen geraak je er weer in.")) clearIdentity();
          }}
        >
          Vergeet dit toestel
        </button>
      </div>
    </Shell>
  );
}

function Slot({ r, canLeave, busy, onLeave }: { r: MySlot; canLeave: boolean; busy: boolean; onLeave: () => void }) {
  const ev = r.event;
  const waiting = r.status === "waiting";
  const finished = ev?.status === "finished";
  return (
    <li
      className="card flex flex-wrap items-center justify-between gap-4 p-4 sm:p-5"
      data-testid={`slot-${r.event_id}`}
      data-status={r.status}
    >
      <div className="min-w-0">
        <p className="font-bold text-ink">{ev?.title ?? "Onbekend moment"}</p>
        {ev && (
          <p className="flex items-center gap-1.5 text-sm text-ink-soft">
            <CalendarDays size={15} className="text-cyan" aria-hidden />
            {formatDay(ev.starts_at)} · {formatRange(ev.starts_at, ev.ends_at)}
          </p>
        )}
        <p className={`pill mt-2 ${waiting ? "bg-yellow/15 text-yellow" : "bg-lime/15 text-lime"}`}>
          {waiting ? `Wachtlijst · plaats ${r.waiting_position ?? "?"}` : "Je hebt een plaats"}
        </p>
        {ev?.status === "live" && !waiting && (
          <Link to={`/room/${r.event_id}`} className="btn btn-primary btn-sm mt-2" data-testid={`room-link-${r.event_id}`}>Nu live: naar de game room</Link>
        )}
      </div>
      {canLeave && !finished && (
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          disabled={busy}
          onClick={() => {
            if (confirm(`Afmelden voor ${ev?.title ?? "dit moment"}?${waiting ? "" : " Je plaats gaat dan naar iemand anders."}`)) onLeave();
          }}
        >
          {busy ? "Even geduld…" : "Afmelden"}
        </button>
      )}
    </li>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6 sm:py-16">{children}</div>;
}
