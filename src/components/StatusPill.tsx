import { PHASE_LABEL, type EventPhase } from "../lib/eventStatus";

const STYLE: Record<EventPhase, string> = {
  open: "text-lime bg-lime/10",
  waitlist: "text-yellow bg-yellow/10",
  full: "text-red-hot bg-red-hot/10",
  closed: "text-ink-mute bg-white/5",
  live: "text-red-hot bg-red-hot/15",
  finished: "text-ink-mute bg-white/5",
};

export function StatusPill({ phase }: { phase: EventPhase }) {
  return (
    <span className={`pill ${STYLE[phase]}`}>
      {phase === "live" && <span className="live-dot h-2 w-2 rounded-full bg-red-hot" aria-hidden />}
      {PHASE_LABEL[phase]}
    </span>
  );
}
