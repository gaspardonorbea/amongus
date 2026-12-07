import { Megaphone, Siren } from "lucide-react";
import { useLiveData } from "../hooks/LiveData";
import { formatDateTime } from "../lib/time";

/** Active announcements (global, or for one event when eventId is given). */
export function Announcements({ eventId }: { eventId?: string }) {
  const { announcements, events } = useLiveData();
  const list = announcements.filter((a) => (eventId ? a.event_id === null || a.event_id === eventId : true));
  if (list.length === 0) return null;
  const title = (id: string | null) => (id ? events.find((e) => e.id === id)?.title : null);

  return (
    <ul className="grid gap-3" aria-live="polite">
      {list.map((a) => (
        <li
          key={a.id}
          className={`rise-in flex gap-4 rounded-2xl border-2 p-4 sm:p-5 ${
            a.is_important ? "border-red-hot bg-red/15" : "border-line bg-hull"
          }`}
          style={{ boxShadow: "var(--shadow-card)" }}
        >
          <span
            className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl border-2 border-black ${
              a.is_important ? "bg-red text-white" : "bg-cyan text-[#062a2c]"
            }`}
            aria-hidden
          >
            {a.is_important ? <Siren size={22} /> : <Megaphone size={20} />}
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              {a.is_important && <span className="text-xs font-bold tracking-wider text-red-hot uppercase">Belangrijk</span>}
              <h3 className="font-bold text-ink">{a.title}</h3>
            </div>
            {a.body && <p className="mt-1 whitespace-pre-line text-ink-soft">{a.body}</p>}
            <p className="mt-2 text-xs text-ink-mute">
              {formatDateTime(a.created_at)}
              {title(a.event_id) ? ` · ${title(a.event_id)}` : " · Alle speelmomenten"}
            </p>
          </div>
        </li>
      ))}
    </ul>
  );
}
