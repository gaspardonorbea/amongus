import { useState } from "react";
import { Camera, CameraOff, Megaphone, Mic, MicOff, Siren, UserMinus, Users, VolumeX } from "lucide-react";
import { Avatar } from "../Avatar";
import { moderate, setVoiceMode } from "../../lib/voiceApi";
import { ApiError } from "../../lib/api";
import type { CallPerson } from "../../hooks/useVoiceRoom";
import type { Player } from "../../lib/types";
import { nextModes, type VoiceMode } from "../../../supabase/functions/_shared/voicePolicy";
import { MODE_INFO } from "./modeInfo";

interface Seat {
  registrationId: string;
  player: Player | undefined;
}

/**
 * Host controls. Every button is an HTTP call to our Edge Functions, so the
 * controls keep working while the room is paused or the host is not in the call.
 */
export function HostPanel({ eventId, mode, camerasDisabled, people, seats, hostMicOn, inCall }: {
  eventId: string;
  mode: VoiceMode | null;
  camerasDisabled: boolean;
  people: CallPerson[];
  seats: Seat[];
  hostMicOn: boolean;
  inCall: boolean;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const connected = new Map(people.map((p) => [p.identity, p]));

  async function run(key: string, fn: () => Promise<unknown>) {
    setBusy(key);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Dat lukte niet. Probeer opnieuw.");
    } finally {
      setBusy(null);
    }
  }

  const allowed = new Set<VoiceMode>(mode ? nextModes(mode) : []);
  const go = (m: VoiceMode) => run(`mode-${m}`, () => setVoiceMode(eventId, m));

  return (
    <section className="card grid gap-5 p-4 sm:p-6" aria-labelledby="host-panel-title" data-testid="host-panel">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="host-panel-title" className="text-xl font-bold text-ink">Hostpaneel</h2>
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ink-soft">
          <span className="flex items-center gap-2 whitespace-nowrap">
            <span className={`h-2.5 w-2.5 rounded-full ${mode ? MODE_INFO[mode].dot : "bg-ink-mute"}`} aria-hidden />
            Stand: <strong className="text-ink">{mode ? MODE_INFO[mode].label : "…"}</strong>
          </span>
          <span className="whitespace-nowrap">
            Jouw microfoon: <strong className="text-ink">{inCall ? (hostMicOn ? "aan" : "uit") : "niet in de call"}</strong>
          </span>
        </p>
      </div>

      {mode === "emergency" ? (
        <button
          type="button"
          className="btn btn-lg w-full !border-black !bg-ink !text-void"
          disabled={busy !== null}
          onClick={() => go("paused")}
          data-testid="end-emergency"
        >
          <MicOff size={22} aria-hidden /> Noodvergadering beëindigen
        </button>
      ) : (
        <>
          <button
            type="button"
            className="btn btn-primary btn-lg w-full text-lg tracking-wide uppercase"
            disabled={busy !== null || !allowed.has("emergency")}
            onClick={() => go("emergency")}
            data-testid="mode-emergency"
          >
            <Siren size={24} aria-hidden /> Noodvergadering
          </button>
          <div className="grid gap-3 sm:grid-cols-2">
            <button
              type="button"
              className={`btn btn-lg ${mode === "normal" ? "btn-cyan" : "btn-ghost"}`}
              disabled={busy !== null || !allowed.has("normal")}
              aria-pressed={mode === "normal"}
              onClick={() => go("normal")}
              data-testid="mode-normal"
            >
              <Users size={20} aria-hidden /> Normaal
            </button>
            <button
              type="button"
              className={`btn btn-lg ${mode === "stage" ? "btn-yellow" : "btn-ghost"}`}
              disabled={busy !== null || !allowed.has("stage")}
              aria-pressed={mode === "stage"}
              onClick={() => go("stage")}
              data-testid="mode-stage"
            >
              <Megaphone size={20} aria-hidden /> Podium
            </button>
          </div>
          {mode === "paused" && (
            <p className="text-sm text-ink-soft">De noodvergadering is voorbij en iedereen is stil. Kies hierboven hoe het verder gaat.</p>
          )}
        </>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <button
          type="button"
          className="btn btn-ghost"
          disabled={busy !== null}
          onClick={() => run("mute_all", () => moderate(eventId, { action: "mute_all" }))}
          data-testid="mute-all"
        >
          <VolumeX size={18} aria-hidden /> Iedereen dempen
        </button>
        <button
          type="button"
          className="btn btn-ghost"
          disabled={busy !== null}
          onClick={() => run("cameras", () => moderate(eventId, { action: "cameras", disabled: !camerasDisabled }))}
          data-testid="toggle-cameras"
        >
          {camerasDisabled ? <Camera size={18} aria-hidden /> : <CameraOff size={18} aria-hidden />}
          {camerasDisabled ? "Camera's toelaten" : "Alle camera's uit"}
        </button>
      </div>

      {error && <p role="alert" className="rounded-xl border-2 border-red-hot bg-red/15 p-3 font-medium text-ink">{error}</p>}

      <div>
        <h3 className="mb-2 font-bold text-ink">Spelers ({seats.filter((s) => connected.has(s.registrationId)).length}/{seats.length} in de call)</h3>
        {seats.length === 0 ? (
          <p className="text-sm text-ink-mute">Nog niemand met een plaats voor dit moment.</p>
        ) : (
          <ul className="grid gap-2">
            {seats.map((s) => {
              const p = connected.get(s.registrationId);
              const name = s.player?.display_name ?? "Speler";
              return (
                <li key={s.registrationId} className="flex flex-wrap items-center gap-3 rounded-xl border-2 border-line bg-space p-2.5" data-testid={`seat-${s.registrationId}`} data-connected={p ? "true" : "false"}>
                  <Avatar name={name} colour={s.player?.colour} path={s.player?.avatar_path} size={36} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold text-ink">{name}</p>
                    <p className="flex items-center gap-1.5 text-xs text-ink-mute">
                      <span className={`h-2 w-2 rounded-full ${p ? "bg-lime" : "bg-ink-mute"}`} aria-hidden />
                      {p ? (p.micOn ? "In de call, microfoon aan" : "In de call, microfoon uit") : "Niet verbonden"}
                    </p>
                  </div>
                  {p && (
                    <div className="flex gap-2">
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        disabled={busy !== null || !p.micOn}
                        onClick={() => run(`mute-${p.identity}`, () => moderate(eventId, { action: "mute", identity: p.identity }))}
                        aria-label={`${name} dempen`}
                      >
                        {p.micOn ? <Mic size={16} aria-hidden /> : <MicOff size={16} aria-hidden />} Dempen
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        disabled={busy !== null}
                        onClick={() => {
                          if (confirm(`${name} uit de call halen?`)) void run(`remove-${p.identity}`, () => moderate(eventId, { action: "remove", identity: p.identity }));
                        }}
                        aria-label={`${name} uit de call halen`}
                      >
                        <UserMinus size={16} aria-hidden />
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
