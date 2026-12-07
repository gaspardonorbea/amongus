import type { VoiceMode } from "../../../supabase/functions/_shared/voicePolicy";

/** Labels and styling per voice state. Each state looks clearly different. */
export const MODE_INFO: Record<VoiceMode, { label: string; short: string; explain: string; banner: string; dot: string }> = {
  normal: {
    label: "Normaal",
    short: "Iedereen kan praten",
    explain: "Iedereen kan praten en zichzelf dempen.",
    banner: "border-cyan bg-cyan/10 text-ink",
    dot: "bg-cyan",
  },
  stage: {
    label: "Podium",
    short: "Alleen de host praat",
    explain: "De host legt iets uit. Jouw microfoon staat uit en kan niet aan.",
    banner: "border-yellow bg-yellow/10 text-ink",
    dot: "bg-yellow",
  },
  emergency: {
    label: "Noodvergadering",
    short: "Iedereen praat mee",
    explain: "Noodvergadering! Iedereen kan praten. Je microfoon gaat vanzelf aan.",
    banner: "border-red-hot bg-red/25 text-ink emergency-glow",
    dot: "bg-red-hot",
  },
  paused: {
    label: "Pauze",
    short: "Niemand kan praten",
    explain: "De vergadering is voorbij. Niemand kan praten tot de host een nieuwe stand kiest.",
    banner: "border-line-strong bg-panel text-ink-soft",
    dot: "bg-ink-mute",
  },
};
