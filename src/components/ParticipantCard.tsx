import type { Player } from "../lib/types";
import { colourInfo } from "../lib/colours";
import { Avatar } from "./Avatar";
import { ColourTag } from "./ColourTag";

/** Character-select style tile: avatar on a colour-lit plate, name below. */
export function ParticipantCard({ p, isMe }: { p: Player; isMe?: boolean }) {
  const info = colourInfo(p.colour);
  const glow = info?.body ?? "#3d4580";
  return (
    <li
      className="rise-in group relative flex flex-col items-center gap-3 rounded-2xl border-2 border-black bg-panel px-3 pt-5 pb-4 text-center transition-transform duration-300 ease-[var(--ease-out-expo)] hover:-translate-y-1"
      style={{
        backgroundImage: `radial-gradient(120% 70% at 50% 0%, ${glow}33, transparent 70%)`,
        boxShadow: isMe ? `0 0 0 3px var(--color-cyan), var(--shadow-card)` : "var(--shadow-card)",
      }}
    >
      <Avatar name={p.display_name} colour={p.colour} path={p.avatar_path} size={76} />
      <div className="flex max-w-full items-center justify-center gap-1.5">
        <ColourTag colour={p.colour} />
        <span className="truncate font-bold text-ink">{p.display_name}</span>
      </div>
      {isMe && <span className="pill text-cyan bg-cyan/10 !text-[10px]">Jij</span>}
    </li>
  );
}
