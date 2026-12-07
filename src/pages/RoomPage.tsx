import { useMemo } from "react";
import { Link, useParams } from "react-router";
import {
  Camera, CameraOff, Headphones, Loader2, LogOut, Mic, MicOff, PhoneCall, RefreshCw, Smartphone, Volume2, WifiOff,
} from "lucide-react";
import { useLiveData } from "../hooks/LiveData";
import { useIdentity } from "../lib/identity";
import { useStaff } from "../lib/staff";
import { staffSupabase, supabase } from "../lib/supabase";
import { formatDay, formatRange } from "../lib/time";
import { useRoomState } from "../hooks/useRoomState";
import { type CallStatus, useVoiceRoom } from "../hooks/useVoiceRoom";
import type { VoiceAuth } from "../lib/voiceApi";
import { StatusPill } from "../components/StatusPill";
import { Announcements } from "../components/Announcements";
import { ModeBanner } from "../components/room/ModeBanner";
import { PersonTile } from "../components/room/PersonTile";
import { HostPanel } from "../components/room/HostPanel";
import { MODE_INFO } from "../components/room/modeInfo";

const STATUS_TEXT: Record<CallStatus, string> = {
  idle: "Niet verbonden",
  connecting: "Verbinden…",
  connected: "Verbonden",
  reconnecting: "Opnieuw verbinden…",
  disconnected: "Verbinding verbroken",
  removed: "Uit de call gehaald",
  error: "Niet verbonden",
};

export function RoomPage() {
  const { eventId = "" } = useParams();
  const staff = useStaff();
  const me = useIdentity();
  const { events, registrations, players, summaries, loading } = useLiveData();
  const isStaff = Boolean(staff.role);
  const event = events.find((e) => e.id === eventId);
  const roomState = useRoomState(isStaff ? staffSupabase : supabase, eventId);

  const auth = useMemo<VoiceAuth | null>(() => {
    if (isStaff) return { kind: "staff" };
    if (me?.player_id && me.access_token) return { kind: "player", playerId: me.player_id, token: me.access_token };
    return null;
  }, [isStaff, me?.player_id, me?.access_token]);

  const call = useVoiceRoom(eventId, auth, event?.title ?? "Game room");
  const inCall = call.status === "connected" || call.status === "reconnecting";
  const mode = inCall ? call.mode : roomState?.mode ?? null;
  const camerasDisabled = inCall ? call.camerasDisabled : roomState?.cameras_disabled ?? false;

  const seats = registrations
    .filter((r) => r.event_id === eventId && r.status === "confirmed")
    .map((r) => ({ registrationId: r.id, player: players.get(r.player_id) }));
  const myReg = me ? registrations.find((r) => r.event_id === eventId && r.player_id === me.player_id) : undefined;

  if (staff.loading || (loading && !event)) {
    return <div className="mx-auto max-w-5xl px-4 py-10"><div className="card h-64 animate-pulse" aria-busy="true" aria-label="Laden" /></div>;
  }
  if (!event && !isStaff) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16 text-center">
        <h1 className="text-3xl font-bold text-ink">Deze room bestaat niet</h1>
        <p className="mt-3 text-ink-soft">Misschien is het moment verwijderd of nog niet gepubliceerd.</p>
        <Link to="/" className="btn btn-ghost mt-6">Naar de homepage</Link>
      </div>
    );
  }

  // Friendly reasons before even trying (the server checks all of this again).
  let blocker: string | null = null;
  if (!auth) blocker = "Open de room op het toestel waarmee je je inschreef, of gebruik Terug binnen met je spelerscode.";
  else if (!isStaff && !myReg) blocker = "Je bent niet ingeschreven voor dit moment.";
  else if (!isStaff && myReg?.status === "waiting") blocker = "Je staat op de wachtlijst. Alleen spelers met een plaats kunnen de room in.";
  else if (!isStaff && event?.status !== "live") blocker = "De room gaat open zodra de host het moment live zet. Deze pagina werkt dan vanzelf bij.";

  const local = call.local;
  const micBlocked = inCall && !call.canPublish;

  return (
    <div className={`mx-auto grid max-w-6xl gap-6 px-4 py-8 sm:px-6 ${inCall ? "pb-36 lg:pb-8" : ""}`}>
      <header className="grid gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="font-display text-4xl leading-none text-ink sm:text-5xl">{event?.title ?? "Game room"}</h1>
          {event && summaries.get(event.id) && <StatusPill phase={summaries.get(event.id)!.phase} />}
        </div>
        {event && <p className="text-ink-soft">{formatDay(event.starts_at)} · {formatRange(event.starts_at, event.ends_at)}</p>}
        <ModeBanner mode={mode} />
      </header>

      <div className={`grid gap-6 ${isStaff ? "lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)]" : ""}`}>
        <div className="grid min-w-0 content-start gap-6">
          {!inCall && (
            <section className="card grid gap-4 p-5 sm:p-6" aria-label="Voice chat">
              {call.status === "removed" && (
                <p role="alert" className="rounded-xl border-2 border-yellow bg-yellow/10 p-3 font-medium text-ink">De host heeft je uit de call gehaald. Je kan opnieuw binnenkomen.</p>
              )}
              {call.status === "disconnected" && (
                <p role="alert" className="flex items-center gap-2 rounded-xl border-2 border-yellow bg-yellow/10 p-3 font-medium text-ink">
                  <WifiOff size={18} aria-hidden /> De verbinding viel weg. We proberen opnieuw te verbinden.
                </p>
              )}
              {call.error && <p role="alert" className="rounded-xl border-2 border-red-hot bg-red/15 p-3 font-medium text-ink">{call.error}</p>}
              {blocker ? (
                <p className="text-ink-soft" data-testid="room-blocker">{blocker}</p>
              ) : (
                <>
                  <button
                    type="button"
                    className="btn btn-primary btn-lg w-full text-lg sm:w-auto"
                    disabled={call.status === "connecting"}
                    onClick={() => void call.connect()}
                    data-testid="join-room"
                  >
                    {call.status === "connecting" ? <Loader2 className="animate-spin" size={22} aria-hidden /> : call.status === "disconnected" ? <RefreshCw size={22} aria-hidden /> : <PhoneCall size={22} aria-hidden />}
                    {call.status === "connecting" ? "Verbinden…" : call.status === "disconnected" || call.status === "removed" ? "Opnieuw verbinden" : "Game room binnengaan"}
                  </button>
                  <p className="text-sm text-ink-mute">Je browser vraagt om je microfoon. Je komt binnen met je microfoon uit, behalve tijdens een noodvergadering.</p>
                </>
              )}
              <p className="flex gap-2 rounded-xl bg-space p-3 text-sm text-ink-soft">
                <Smartphone size={18} className="mt-0.5 shrink-0" aria-hidden />
                <span>
                  Op een gsm: speel Among Us op een ander toestel als dat kan. Op iPhone valt de voice chat meestal stil zodra je naar een andere app gaat. Op Android blijft hij soms langer werken, maar zeker is dat niet.
                </span>
              </p>
            </section>
          )}

          {inCall && (
            <section aria-label="In de call" className="grid gap-4">
              <p className="flex items-center gap-2 text-sm text-ink-soft" data-testid="call-status" data-status={call.status}>
                <span className={`h-2.5 w-2.5 rounded-full ${call.status === "connected" ? "bg-lime" : "bg-yellow"}`} aria-hidden />
                {STATUS_TEXT[call.status]} · {call.people.length} in de call
              </p>
              <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
                {call.people.map((p) => <PersonTile key={p.identity} p={p} />)}
              </ul>
            </section>
          )}

          <section aria-labelledby="crew-title" className="grid gap-3">
            <h2 id="crew-title" className="text-xl font-bold text-ink">Spelers met een plaats ({seats.length})</h2>
            {seats.length === 0 ? (
              <p className="text-ink-mute">Nog niemand.</p>
            ) : (
              <p className="text-ink-soft">{seats.map((s) => s.player?.display_name ?? "Speler").join(", ")}</p>
            )}
          </section>

          <Announcements eventId={eventId} />
        </div>

        {isStaff && (
          <HostPanel
            eventId={eventId}
            mode={mode}
            camerasDisabled={camerasDisabled}
            people={call.people}
            seats={seats}
            hostMicOn={Boolean(local?.micOn)}
            inCall={inCall}
          />
        )}
      </div>

      {inCall && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t-2 border-line bg-void/95 px-4 py-3 backdrop-blur lg:static lg:rounded-2xl lg:border-2" data-testid="call-bar">
          <div className="mx-auto flex max-w-6xl items-center gap-3">
            <button
              type="button"
              className={`btn btn-lg min-w-0 flex-1 !px-4 sm:flex-none sm:!px-8 ${local?.micOn ? "btn-cyan" : "btn-ghost"}`}
              disabled={micBlocked}
              onClick={() => void call.toggleMic()}
              aria-pressed={Boolean(local?.micOn)}
              data-testid="toggle-mic"
            >
              {local?.micOn ? <Mic size={22} aria-hidden /> : <MicOff size={22} aria-hidden />}
              {micBlocked ? (mode ? MODE_INFO[mode].short : "Microfoon uit") : local?.micOn ? "Microfoon aan" : "Microfoon uit"}
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-lg w-15 shrink-0 !px-0"
              disabled={micBlocked || camerasDisabled}
              onClick={() => void call.toggleCamera()}
              aria-label={local?.cameraTrack ? "Camera uit" : "Camera aan"}
              title={camerasDisabled ? "De host heeft camera's uitgezet" : undefined}
            >
              {local?.cameraTrack ? <Camera size={22} aria-hidden /> : <CameraOff size={22} aria-hidden />}
            </button>
            <button type="button" className="btn btn-ghost btn-lg w-15 shrink-0 !px-0" onClick={() => void call.leave()} aria-label="Call verlaten" data-testid="leave-room">
              <LogOut size={22} aria-hidden />
            </button>
          </div>
        </div>
      )}

      {inCall && call.needsTapToTalk && (
        <button
          type="button"
          className="fixed inset-x-0 bottom-0 z-40 flex min-h-40 flex-col items-center justify-center gap-2 border-t-4 border-black bg-red text-white"
          onClick={() => void call.enableMic()}
          data-testid="tap-to-talk"
        >
          <Mic size={40} aria-hidden />
          <span className="font-display text-4xl tracking-wide">Tik om te praten</span>
          <span className="text-sm">Je browser wil een tik voor hij je microfoon aanzet.</span>
        </button>
      )}

      {inCall && call.needsAudioStart && !call.needsTapToTalk && (
        <button
          type="button"
          className="fixed inset-x-4 top-20 z-40 flex items-center justify-center gap-3 rounded-2xl border-2 border-black bg-yellow p-4 font-bold text-[#2a2500] shadow-lg"
          onClick={() => void call.startAudio()}
          data-testid="start-audio"
        >
          <Volume2 size={22} aria-hidden /> Tik om de anderen te horen
        </button>
      )}

      {!inCall && !blocker && call.status === "idle" && (
        <p className="flex items-center gap-2 text-sm text-ink-mute">
          <Headphones size={16} aria-hidden /> Tip: met oortjes hoor je de anderen beter en hoort niemand zichzelf terug.
        </p>
      )}
    </div>
  );
}
