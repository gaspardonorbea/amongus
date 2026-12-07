import { useEffect, useRef } from "react";
import type { Track } from "livekit-client";

export function VideoView({ track, mirror = false }: { track: Track; mirror?: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    track.attach(el);
    return () => {
      track.detach(el);
    };
  }, [track]);
  return <video ref={ref} className={`h-full w-full object-cover ${mirror ? "-scale-x-100" : ""}`} muted playsInline autoPlay />;
}
