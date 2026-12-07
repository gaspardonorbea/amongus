import { Link } from "react-router";
import { useAdminData } from "../../hooks/AdminData";
import { formatDateTime, formatShortDay, formatRange } from "../../lib/time";
import { StatusPill } from "../../components/StatusPill";
import { Avatar } from "../../components/Avatar";

export function AdminOverview() {
  const { loading, error, events, players, registrations, summaries } = useAdminData();
  if (loading) return <div className="card h-64 animate-pulse" aria-busy="true" aria-label="Laden" />;

  const confirmedPlayers = new Set(registrations.filter((r) => r.status === "confirmed").map((r) => r.player_id)).size;
  const waiting = registrations.filter((r) => r.status === "waiting").length;
  const recent = [...registrations].reverse().slice(0, 10);
  const eventTitle = (id: string) => events.find((e) => e.id === id)?.title ?? "?";

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-10">
      {error && <p role="alert" className="rounded-xl border-2 border-red-hot bg-red/15 p-3 text-ink">{error}</p>}
      <section aria-label="Totalen" className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Spelers" value={players.size} />
        <Stat label="Met een plaats" value={confirmedPlayers} />
        <Stat label="Inschrijvingen" value={registrations.length} />
        <Stat label="Op een wachtlijst" value={waiting} tone={waiting ? "yellow" : undefined} />
      </section>

      <section aria-labelledby="per-event">
        <h2 id="per-event" className="mb-4 text-xl font-bold text-ink">Per moment</h2>
        {events.length === 0 ? (
          <p className="card p-6 text-ink-soft">Nog geen momenten. <Link to="/admin/momenten" className="font-semibold text-cyan underline">Maak er een aan</Link>.</p>
        ) : (
          <div className="card overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead className="border-b-2 border-line text-ink-mute">
                <tr>
                  <th className="px-4 py-3 font-semibold">Moment</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 text-right font-semibold">Plaats</th>
                  <th className="px-4 py-3 text-right font-semibold">Vrij</th>
                  <th className="px-4 py-3 text-right font-semibold">Wachtlijst</th>
                </tr>
              </thead>
              <tbody>
                {events.map((e) => {
                  const s = summaries.get(e.id)!;
                  return (
                    <tr key={e.id} className="border-b border-line/60 last:border-0">
                      <td className="px-4 py-3">
                        <Link to={`/admin/deelnemers?moment=${e.id}`} className="font-semibold text-ink hover:text-cyan">{e.title}</Link>
                        <div className="text-ink-mute">{formatShortDay(e.starts_at)} · {formatRange(e.starts_at, e.ends_at)}</div>
                      </td>
                      <td className="px-4 py-3">{e.status === "draft" ? <span className="pill text-ink-mute">Concept</span> : <StatusPill phase={s.phase} />}</td>
                      <td className="px-4 py-3 text-right font-semibold whitespace-nowrap text-ink tabular-nums">
                        {s.confirmed}{e.capacity_enabled ? ` / ${e.capacity}` : ""}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap tabular-nums">{s.placesLeft ?? "onbeperkt"}</td>
                      <td className={`px-4 py-3 text-right tabular-nums ${s.waiting ? "font-semibold text-yellow" : ""}`}>{s.waiting}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section aria-labelledby="recent">
        <h2 id="recent" className="mb-4 text-xl font-bold text-ink">Laatste inschrijvingen</h2>
        {recent.length === 0 ? (
          <p className="card p-6 text-ink-soft">Nog niemand ingeschreven.</p>
        ) : (
          <ul className="card divide-y divide-line/60">
            {recent.map((r) => {
              const p = players.get(r.player_id);
              return (
                <li key={r.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                  <Avatar name={p?.display_name ?? "?"} colour={p?.colour} path={p?.avatar_path} size={36} />
                  <span className="font-semibold text-ink">{p?.display_name ?? "?"}</span>
                  <span className="text-sm text-ink-soft">{eventTitle(r.event_id)}</span>
                  {r.status === "waiting" && <span className="pill text-yellow">Wachtlijst</span>}
                  <span className="ml-auto text-sm whitespace-nowrap text-ink-mute">{formatDateTime(r.created_at)}</span>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: number; tone?: "yellow" }) {
  return (
    <div className="card p-4 sm:p-5">
      <p className="text-sm text-ink-mute">{label}</p>
      <p className={`mt-1 text-3xl font-bold tabular-nums ${tone === "yellow" ? "text-yellow" : "text-ink"}`}>{value}</p>
    </div>
  );
}
