import { Link } from "react-router";
import { ArrowRight, Plus } from "lucide-react";
import { useLiveData } from "../hooks/LiveData";
import { useIdentity } from "../lib/identity";
import { EventCard } from "../components/EventCard";
import { ParticipantList } from "../components/ParticipantList";
import { Announcements } from "../components/Announcements";
import { asset } from "../lib/asset";

const DRIFTERS = [
  { colour: "cyan", size: 46, top: "14%", duration: 48, delay: -8 },
  { colour: "yellow", size: 34, top: "62%", duration: 64, delay: -30 },
  { colour: "lime", size: 26, top: "38%", duration: 80, delay: -55 },
];

const STEPS = [
  { hat: "hat-06", title: "Kies een moment", body: "Kies één of meer speelmomenten. Je mag zo vaak meespelen als je wil." },
  { hat: "hat-19", title: "Maak je crewmate", body: "Kies een bijnaam, je favoriete kleur en, als je wil, een profielfoto." },
  { hat: "hat-28", title: "Klaar", body: "Deze browser onthoudt je. Op je eigen pagina zie je je momenten en voeg je er later nog toe." },
  { hat: "hat-29", title: "Spring in de room", body: "Gaat jouw moment live? Open je inschrijving en ga de voice-room binnen." },
];

const FAQ = [
  {
    q: "Heb ik een account nodig?",
    a: "Nee. Je schrijft je in met een bijnaam. Deze browser onthoudt je, en met je persoonlijke link of spelerscode geraak je terug binnen op een andere gsm of computer.",
  },
  {
    q: "Wat als een moment volzet is?",
    a: "Dan kan je op de wachtlijst van dat moment. Je ziet duidelijk of je een plaats hebt of moet wachten, en de host kan je doorschuiven als er een plaats vrijkomt.",
  },
  {
    q: "Ik ben mijn link kwijt of heb een nieuwe gsm.",
    a: "Ga naar Terug binnen en geef je bijnaam en spelerscode in. Je krijgt een nieuwe link, en de oude werkt niet meer.",
  },
  {
    q: "Kan ik me voor meer dan één moment inschrijven?",
    a: "Ja, voor zoveel momenten als je wil. Kies ze bij het inschrijven, of voeg er later een toe op je eigen pagina.",
  },
  {
    q: "Wie kan mijn notitie zien?",
    a: "Alleen de admins en hosts. Je bijnaam, kleur en foto zijn publiek op deze pagina, je notitie nooit.",
  },
  {
    q: "Wat heb ik nodig op de avond zelf?",
    a: "Among Us op je gsm of computer, en deze site open voor de voicechat. Een koptelefoon helpt enorm.",
  },
];

export function HomePage() {
  const { events, registrations, summaries, loading, error } = useLiveData();
  const me = useIdentity();
  const myEvents = new Set(me ? registrations.filter((r) => r.player_id === me.player_id).map((r) => r.event_id) : []);
  const total = new Set(registrations.filter((r) => r.status === "confirmed").map((r) => r.player_id)).size;
  const anyOpen = [...summaries.values()].some((s) => s.canRegister);

  return (
    <>
      {/* Hero */}
      <section className="relative overflow-hidden" aria-labelledby="hero-title">
        <div className="pointer-events-none absolute inset-0" aria-hidden>
          {DRIFTERS.map((d) => (
            <img
              key={d.colour}
              src={asset(`/assets/crewmates/${d.colour}.webp`)}
              alt=""
              className="drifter opacity-80"
              style={{ top: d.top, height: d.size, animationDuration: `${d.duration}s`, animationDelay: `${d.delay}s` }}
            />
          ))}
        </div>
        <div className="relative mx-auto grid max-w-7xl items-center gap-10 px-4 pt-12 pb-16 sm:px-6 md:grid-cols-[1.25fr_1fr] md:pt-20 md:pb-24">
          <div>
            <h1 id="hero-title" className="display text-[clamp(3.2rem,11vw,6rem)] text-ink">
              Crewmates,
              <br />
              <span className="text-red-hot">assemble!</span>
            </h1>
            <p className="mt-6 max-w-xl text-lg text-ink-soft sm:text-xl">
              Onze privé Among Us-avond komt eraan. Kies je speelmomenten, pak je kleur en sluit je aan bij
              de crew. Gaat jouw moment live, spring dan in de voice-room en ontmasker samen de impostor.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              {me ? (
                <Link to="/me" className="btn btn-cyan btn-lg">
                  Bekijk mijn inschrijving <ArrowRight size={20} aria-hidden />
                </Link>
              ) : (
                <Link to="/register" className="btn btn-primary btn-lg">
                  Schrijf je in <ArrowRight size={20} aria-hidden />
                </Link>
              )}
              <Link to="/crew" className="btn btn-ghost btn-lg">Wie komt er?</Link>
            </div>
            <p className="mt-6 text-ink-soft" aria-live="polite">
              {loading ? (
                "Crewmates tellen…"
              ) : (
                <>
                  <span className="font-bold text-ink">{total}</span>{" "}
                  {total === 1 ? "crewmate heeft zich" : "crewmates hebben zich"} ingeschreven
    .
                </>
              )}
            </p>
          </div>
          <div className="relative mx-auto w-[min(56vw,300px)] md:w-full md:max-w-[420px]">
            <div
              className="absolute inset-x-6 bottom-0 h-10 rounded-[50%] bg-black/60 blur-xl"
              aria-hidden
            />
            <div className="bob relative mx-auto w-[78%]">
            <img
              src={asset("/assets/crewmates/red.webp")}
              alt="Een rode crewmate"
              className="relative w-full drop-shadow-[0_24px_30px_rgb(0_0_0/0.6)]"
              width={446}
              height={480}
            />
            <img
              src={asset("/assets/hats/hat-06.webp")}
              alt=""
              aria-hidden
              className="pointer-events-none absolute top-[-6%] left-[44%] w-[17%] -rotate-6"
            />
            </div>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-7xl px-4 sm:px-6">
        {error && (
          <p role="alert" className="mb-8 rounded-2xl border-2 border-red-hot bg-red/15 p-4 font-medium text-ink">
            {error}
          </p>
        )}

        <section aria-label="Aankondigingen" className="mb-16 empty:hidden">
          <Announcements />
        </section>

        {/* Event slots */}
        <section id="slots" aria-labelledby="slots-title" className="scroll-mt-24">
          <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
            <h2 id="slots-title" className="display text-5xl text-ink sm:text-6xl">Kies je moment</h2>
            {!anyOpen && !loading && (
              <p className="max-w-md text-ink-soft">De inschrijvingen zijn nu niet open. Kom later nog eens kijken.</p>
            )}
          </div>
          {loading ? (
            <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
              {[0, 1, 2].map((i) => <div key={i} className="card h-80 animate-pulse bg-hull/60" />)}
            </div>
          ) : events.length === 0 ? (
            <div className="card p-8 text-center text-ink-soft">Er zijn nog geen speelmomenten aangekondigd.</div>
          ) : (
            <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
              {events.map((e) => (
                <EventCard key={e.id} event={e} summary={summaries.get(e.id)!} mine={myEvents.has(e.id)} signedUp={Boolean(me)} />
              ))}
            </div>
          )}
        </section>

        {/* Crew */}
        <section id="crew" aria-labelledby="crew-title" className="mt-24 scroll-mt-24">
          <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
            <h2 id="crew-title" className="display text-5xl text-ink sm:text-6xl">De crew</h2>
            <Link to="/crew" className="font-semibold text-cyan underline decoration-2 hover:text-ink">
              Bekijk de volledige crew
            </Link>
          </div>
          <ParticipantList />
        </section>

        {/* How it works */}
        <section id="how" aria-labelledby="how-title" className="mt-24 scroll-mt-24">
          <h2 id="how-title" className="display mb-10 text-5xl text-ink sm:text-6xl">Hoe werkt het?</h2>
          <ol className="grid gap-x-8 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((s) => (
              <li key={s.title} className="relative">
                <img src={asset(`/assets/hats/${s.hat}.webp`)} alt="" aria-hidden className="mb-4 h-14 w-auto" />
                <h3 className="text-xl font-bold text-ink">{s.title}</h3>
                <p className="mt-2 text-ink-soft">{s.body}</p>
              </li>
            ))}
          </ol>
        </section>

        {/* FAQ */}
        <section id="faq" aria-labelledby="faq-title" className="mt-24 scroll-mt-24">
          <div className="grid gap-10 lg:grid-cols-[1fr_1.6fr]">
            <div>
              <h2 id="faq-title" className="display text-5xl text-ink sm:text-6xl">Vragen</h2>
              <p className="mt-4 max-w-sm text-ink-soft">
                Nog iets anders? Vraag het aan de host in de groepschat.
              </p>
              <img src={asset("/assets/crewmates/white.webp")} alt="" aria-hidden className="mt-8 hidden h-40 w-auto -rotate-6 lg:block" />
            </div>
            <div className="grid gap-3">
              {FAQ.map((f) => (
                <details key={f.q} className="group card overflow-hidden !rounded-2xl">
                  <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 font-semibold text-ink [&::-webkit-details-marker]:hidden">
                    {f.q}
                    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full border-2 border-line-strong text-cyan transition-transform duration-300 group-open:rotate-45" aria-hidden>
                      <Plus size={16} strokeWidth={3} />
                    </span>
                  </summary>
                  <p className="px-5 pb-5 text-ink-soft">{f.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>
      </div>
    </>
  );
}
