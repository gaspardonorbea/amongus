import { Crown, Mic, MicOff } from "lucide-react";
import { Avatar } from "../Avatar";
import type { CallPerson } from "../../hooks/useVoiceRoom";
import { VideoView } from "./VideoView";

export function PersonTile({ p }: { p: CallPerson }) {
  const host = p.meta.role === "host";
  return (
    <li
      className={`card relative flex flex-col items-center gap-3 p-4 text-center transition-shadow ${p.speaking ? "!border-lime shadow-[0_0_0_3px_var(--color-lime)]" : ""}`}
      data-testid={`person-${p.identity}`}
      data-speaking={p.speaking ? "true" : "false"}
      data-mic={p.micOn ? "on" : "off"}
    >
      {p.cameraTrack ? (
        <div className="aspect-video w-full overflow-hidden rounded-xl bg-void">
          <VideoView track={p.cameraTrack} mirror={p.isLocal} />
        </div>
      ) : (
        <Avatar name={p.meta.name} colour={p.meta.colour} path={p.meta.avatar_path} size={72} />
      )}
      <div className="min-w-0">
        <p className="flex items-center justify-center gap-1.5 truncate font-bold text-ink">
          {host && <Crown size={16} className="shrink-0 text-yellow" aria-label="Host" />}
          <span className="truncate">{p.meta.name}</span>
        </p>
        <p className="text-xs text-ink-mute">{p.isLocal ? "Jij" : host ? "Host" : "Speler"}</p>
      </div>
      <span
        className={`absolute top-3 right-3 grid h-8 w-8 place-items-center rounded-full border-2 border-black ${p.micOn ? "bg-lime text-[#0b2a05]" : "bg-panel-2 text-ink-mute"}`}
        aria-label={p.micOn ? "Microfoon aan" : "Microfoon uit"}
      >
        {p.micOn ? <Mic size={15} /> : <MicOff size={15} />}
      </span>
    </li>
  );
}
