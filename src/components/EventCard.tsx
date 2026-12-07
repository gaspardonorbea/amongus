import { Link } from "react-router";
import { CalendarDays, Clock, Users } from "lucide-react";
import type { EventRow } from "../lib/types";
import type { EventSummary } from "../lib/eventStatus";
import { formatDay, formatRange } from "../lib/time";
import { StatusPill } from "./StatusPill";

interface Props {
  event: EventRow;
  summary: EventSummary;
  /** This device's player is signed up for this slot. */
  mine?: boolean;
  /** This device already has a player (extra slots are added on /me). */
  signedUp?: boolean;
}

export function EventCard({ event, summary, mine, signedUp }: Props) {
  const { phase, confirmed, waiting, placesLeft } = summary;
  const capacity = event.capacity_enabled ? event.capacity : null;
  const fill = capacity ? Math.min(1, confirmed / capacity) : 0;

  return (
    <article
      className="card group relative flex flex-col gap-5 p-5 transition-[transform,box-shadow,border-color] duration-300 ease-[var(--ease-out-expo)] hover:-translate-y-1 hover:border-line-strong hover:shadow-[var(--shadow-lift)] sm:p-6"
      aria-labelledby={`ev-${event.id}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h3 id={`ev-${event.id}`} className="text-xl font-bold leading-tight text-ink">{event.title}</h3>
        <StatusPill phase={phase} />
      </div>

      <dl className="grid gap-2 text-ink-soft">
        <div className="flex items-center gap-2.5">
          <dt><CalendarDays size={18} className="text-cyan" aria-label="Datum" /></dt>
          <dd className="font-medium text-ink">{formatDay(event.starts_at)}</dd>
        </div>
        <div className="flex items-center gap-2.5">
          <dt><Clock size={18} className="text-cyan" aria-label="Uur" /></dt>
          <dd>{formatRange(event.starts_at, event.ends_at)}</dd>
        </div>
        <div className="flex items-center gap-2.5">
          <dt><Users size={18} className="text-cyan" aria-label="Deelnemers" /></dt>
          <dd>
            <span className="font-semibold text-ink">{confirmed}</span> ingeschreven
            {waiting > 0 && <span className="text-yellow"> · {waiting} op de wachtlijst</span>}
          </dd>
        </div>
      </dl>

      {capacity != null && (
        <div>
          <div className="mb-1.5 flex justify-between text-sm">
            <span className="text-ink-soft">Plaatsen</span>
            <span className={placesLeft === 0 ? "font-semibold text-yellow" : "font-semibold text-ink"}>
              {placesLeft === 0 ? "Geen plaatsen meer" : `nog ${placesLeft} van ${capacity} vrij`}
            </span>
          </div>
          <div className="h-2.5 overflow-hidden rounded-full border-2 border-black bg-void" aria-hidden>
            <div
              className="h-full rounded-full transition-[width] duration-700 ease-[var(--ease-out-expo)]"
              style={{ width: `${fill * 100}%`, background: placesLeft === 0 ? "var(--color-yellow)" : "var(--color-cyan)" }}
            />
          </div>
        </div>
      )}

      <div className="mt-auto pt-1">
        {mine ? (
          <Link to="/me" className="btn btn-ghost w-full">Hier ben jij ingeschreven</Link>
        ) : summary.canRegister ? (
          <Link
            to={signedUp ? `/me?add=${event.id}` : `/register?event=${event.id}`}
            className={`btn w-full ${summary.joinsWaitlist ? "btn-yellow" : "btn-primary"}`}
          >
            {summary.joinsWaitlist ? "Op de wachtlijst" : signedUp ? "Ook inschrijven" : "Inschrijven"}
          </Link>
        ) : (
          <button type="button" className="btn btn-ghost w-full" disabled>
            {phase === "finished" ? "Dit moment is voorbij" : "Inschrijvingen gesloten"}
          </button>
        )}
      </div>
    </article>
  );
}
