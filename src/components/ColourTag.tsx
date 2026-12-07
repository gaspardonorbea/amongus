import { colourInfo } from "../lib/colours";

/** Small colour dot + optional label, shown next to a name everywhere. */
export function ColourTag({ colour, showLabel = false, className = "" }: {
  colour: string | null | undefined;
  showLabel?: boolean;
  className?: string;
}) {
  const info = colourInfo(colour);
  if (!info) return null;
  return (
    <span className={`inline-flex items-center gap-1.5 ${className}`} title={info.label}>
      <span
        className="inline-block h-3 w-3 shrink-0 rounded-full"
        style={{ background: info.body, boxShadow: `inset 0 -2px 0 ${info.shadow}, 0 0 0 2px #000` }}
        aria-hidden="true"
      />
      {showLabel ? <span className="text-sm text-ink-soft">{info.label}</span> : <span className="sr-only">{info.label}</span>}
    </span>
  );
}
