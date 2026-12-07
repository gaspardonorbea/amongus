import { Megaphone, MicOff, Siren, Users } from "lucide-react";
import type { VoiceMode } from "../../../supabase/functions/_shared/voicePolicy";
import { MODE_INFO } from "./modeInfo";

const ICON = { normal: Users, stage: Megaphone, emergency: Siren, paused: MicOff } as const;

export function ModeBanner({ mode }: { mode: VoiceMode | null }) {
  if (!mode) return <div className="h-20 animate-pulse rounded-2xl bg-panel" aria-hidden />;
  const info = MODE_INFO[mode];
  const Icon = ICON[mode];
  return (
    <div
      className={`flex items-center gap-4 rounded-2xl border-2 p-4 sm:p-5 ${info.banner}`}
      role="status"
      aria-live="polite"
      data-testid="mode-banner"
      data-mode={mode}
    >
      <span className={`grid h-12 w-12 shrink-0 place-items-center rounded-xl border-2 border-black ${mode === "emergency" ? "bg-red text-white" : mode === "stage" ? "bg-yellow text-[#2a2500]" : mode === "normal" ? "bg-cyan text-[#062a2c]" : "bg-panel-2 text-ink-mute"}`} aria-hidden>
        <Icon size={24} />
      </span>
      <div className="min-w-0">
        <p className={`font-display text-2xl leading-none tracking-wide sm:text-3xl ${mode === "emergency" ? "text-red-hot" : ""}`}>{info.label}</p>
        <p className="mt-1 text-sm sm:text-base">{info.explain}</p>
      </div>
    </div>
  );
}
