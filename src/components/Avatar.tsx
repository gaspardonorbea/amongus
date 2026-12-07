import { useState } from "react";
import { avatarUrl } from "../lib/supabase";
import { colourInfo, crewmateSrc } from "../lib/colours";

interface Props {
  name: string;
  colour: string | null | undefined;
  path?: string | null;
  /** Local preview (object URL) before upload. */
  src?: string | null;
  size?: number;
  className?: string;
}

/**
 * Round avatar with a ring in the participant's colour. Without a picture it
 * shows the supplied crewmate in their colour (red when none was picked).
 */
export function Avatar({ name, colour, path, src, size = 64, className = "" }: Props) {
  const [broken, setBroken] = useState(false);
  const info = colourInfo(colour);
  const photo = src ?? avatarUrl(path);
  const ring = info?.body ?? "#3d4580";
  return (
    <span
      className={`relative inline-grid shrink-0 place-items-center overflow-hidden rounded-full bg-void ${className}`}
      style={{
        width: size,
        height: size,
        boxShadow: `0 0 0 ${Math.max(2, Math.round(size / 22))}px ${ring}, 0 0 0 ${Math.max(3, Math.round(size / 14))}px #000`,
      }}
    >
      {photo && !broken ? (
        <img
          src={photo}
          alt={`Profielfoto van ${name}`}
          width={size}
          height={size}
          loading="lazy"
          decoding="async"
          onError={() => setBroken(true)}
          className="h-full w-full object-cover"
        />
      ) : (
        <img
          src={crewmateSrc(colour)}
          alt=""
          aria-hidden="true"
          loading="lazy"
          className="h-[78%] w-auto translate-y-[6%] object-contain"
        />
      )}
    </span>
  );
}
