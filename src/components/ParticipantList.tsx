import { useMemo, useState } from "react";
import { useLiveData } from "../hooks/LiveData";
import { useIdentity } from "../lib/identity";
import { formatShortDay } from "../lib/time";
import type { Player } from "../lib/types";
import { ParticipantCard } from "./ParticipantCard";
import { asset } from "../lib/asset";

export function ParticipantList({ showWaiting = true }: { showWaiting?: boolean }) {
  const { events, registrations, players, summaries, loading, realtime } = useLiveData();
  const me = useIdentity();
  const [filter, setFilter] = useState<string>("all");

  // One card per person. In "all", someone with a place in any slot counts as
  // confirmed; the waiting section holds people who are only waiting.
  const { confirmed, waiting, totalPlayers } = useMemo(() => {
    const has = new Set<string>();
    const seen = new Set<string>();
    const conf: Player[] = [];
    const wait: Player[] = [];
    const visible = registrations.filter((r) => filter === "all" || r.event_id === filter);
    for (const r of visible) if (r.status === "confirmed") has.add(r.player_id);
    for (const r of visible) {
      if (seen.has(r.player_id)) continue;
      const p = players.get(r.player_id);
      if (!p) continue;
      if (r.status === "waiting" && has.has(r.player_id)) continue;
      seen.add(r.player_id);
      (has.has(r.player_id) ? conf : wait).push(p);
    }
    const all = new Set(registrations.filter((r) => r.status === "confirmed").map((r) => r.player_id));
    return { confirmed: conf, waiting: wait, totalPlayers: all.size };
  }, [registrations, players, filter]);

  const tabs = [
    { id: "all", label: "Alle speelmomenten", count: totalPlayers },
    ...events.map((e) => ({
      id: e.id,
      label: `${e.title}`,
      sub: formatShortDay(e.starts_at),
      count: summaries.get(e.id)?.confirmed ?? 0,
    })),
  ];

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div role="tablist" aria-label="Filter op speelmoment" className="-mx-1 flex max-w-full gap-2 overflow-x-auto px-1 pb-1">
          {tabs.map((t) => {
            const active = filter === t.id;
            return (
              <button
                key={t.id}
                role="tab"
                aria-selected={active}
                onClick={() => setFilter(t.id)}
                className={`flex min-h-11 shrink-0 items-center gap-2 rounded-full border-2 px-4 text-sm font-semibold transition-colors ${
                  active ? "border-black bg-cyan text-[#062a2c]" : "border-line-strong bg-panel text-ink-soft hover:text-ink"
                }`}
              >
                <span className="max-w-[14rem] truncate">{t.label}</span>
                <span className={`rounded-full px-2 py-0.5 text-xs ${active ? "bg-black/15" : "bg-void"}`}>{t.count}</span>
              </button>
            );
          })}
        </div>
        <span className="flex items-center gap-2 text-sm text-ink-mute" aria-live="polite">
          <span
            className={`h-2.5 w-2.5 rounded-full ${realtime === "live" ? "live-dot bg-lime" : realtime === "offline" ? "bg-red-hot" : "bg-yellow"}`}
            aria-hidden
          />
          {realtime === "live" ? "Live bijgewerkt" : realtime === "offline" ? "Live updates gepauzeerd" : "Verbinden…"}
        </span>
      </div>

      {loading ? (
        <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6" aria-busy="true">
          {Array.from({ length: 6 }, (_, i) => (
            <li key={i} className="h-40 animate-pulse rounded-2xl border-2 border-black bg-panel/60" />
          ))}
        </ul>
      ) : confirmed.length === 0 ? (
        <div className="card flex flex-col items-center gap-3 px-6 py-10 text-center">
          <img src={asset("/assets/hats/hat-31.webp")} alt="" className="h-12 w-auto opacity-90" />
          <p className="font-semibold text-ink">Nog geen crewmates hier.</p>
          <p className="text-ink-soft">Wees de eerste aan boord.</p>
        </div>
      ) : (
        <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
          {confirmed.map((p) => (
            <ParticipantCard key={p.id} p={p} isMe={me?.player_id === p.id} />
          ))}
        </ul>
      )}

      {showWaiting && waiting.length > 0 && (
        <section className="mt-10" aria-labelledby="waiting-heading">
          <h3 id="waiting-heading" className="mb-4 flex items-center gap-3 text-lg font-bold text-yellow">
            Wachtlijst
            <span className="rounded-full bg-yellow/15 px-2.5 py-0.5 text-sm">{waiting.length}</span>
          </h3>
          <ul className="grid grid-cols-2 gap-4 opacity-90 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
            {waiting.map((p) => (
              <ParticipantCard key={p.id} p={p} isMe={me?.player_id === p.id} />
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
