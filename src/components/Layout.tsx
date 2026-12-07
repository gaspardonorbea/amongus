import { useEffect, useState } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router";
import { Menu, X } from "lucide-react";
import { useIdentity } from "../lib/identity";
import { asset } from "../lib/asset";

const LINKS = [
  { to: "/#slots", label: "Speelmomenten" },
  { to: "/crew", label: "Crew" },
  { to: "/#how", label: "Hoe werkt het" },
  { to: "/#faq", label: "FAQ" },
  { to: "/rejoin", label: "Terug binnen" },
];

function Logo() {
  return (
    <Link to="/" className="flex items-center gap-2.5 rounded-lg" aria-label="Event Hub startpagina">
      <img src={asset("/assets/crewmates/red.webp")} alt="" className="h-9 w-auto" width={30} height={36} />
      <span className="display text-2xl text-ink">Event Hub</span>
    </Link>
  );
}

export function Layout() {
  const me = useIdentity();
  const [open, setOpen] = useState(false);
  const location = useLocation();

  useEffect(() => setOpen(false), [location.pathname, location.hash]);
  useEffect(() => {
    if (!location.hash) {
      window.scrollTo({ top: 0 });
      return;
    }
    const el = document.getElementById(location.hash.slice(1));
    el?.scrollIntoView({ behavior: "smooth" });
  }, [location.pathname, location.hash]);

  const cta = me ? (
    <Link to="/me" className="btn btn-cyan btn-sm">Mijn inschrijving</Link>
  ) : (
    <Link to="/register" className="btn btn-primary btn-sm">Inschrijven</Link>
  );

  return (
    <div className="flex min-h-dvh flex-col">
      <div className="starfield" aria-hidden />
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 btn btn-cyan btn-sm">
        Naar de inhoud
      </a>
      <header className="sticky top-0 z-40 border-b-2 border-line/70 bg-space/85 backdrop-blur-md">
        <nav className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6" aria-label="Hoofdmenu">
          <Logo />
          <ul className="hidden items-center gap-1 lg:flex">
            {LINKS.map((l) => (
              <li key={l.to}>
                <NavLink
                  to={l.to}
                  className="rounded-lg px-3 py-2 font-medium text-ink-soft transition-colors hover:text-ink"
                >
                  {l.label}
                </NavLink>
              </li>
            ))}
          </ul>
          <div className="flex items-center gap-2">
            <span className="hidden sm:inline-flex">{cta}</span>
            <button
              type="button"
              className="btn btn-ghost btn-sm !px-3 lg:hidden"
              aria-expanded={open}
              aria-controls="mobile-nav"
              onClick={() => setOpen((v) => !v)}
            >
              {open ? <X size={20} aria-hidden /> : <Menu size={20} aria-hidden />}
              <span className="sr-only">{open ? "Menu sluiten" : "Menu openen"}</span>
            </button>
          </div>
        </nav>
        {open && (
          <div id="mobile-nav" className="border-t-2 border-line/70 bg-hull lg:hidden">
            <ul className="mx-auto grid max-w-7xl gap-1 px-4 py-3">
              {LINKS.map((l) => (
                <li key={l.to}>
                  <Link to={l.to} className="flex min-h-12 items-center rounded-xl px-3 text-lg font-semibold text-ink hover:bg-panel">
                    {l.label}
                  </Link>
                </li>
              ))}
              <li className="pt-2 sm:hidden">
                {me ? (
                  <Link to="/me" className="btn btn-cyan w-full">Mijn inschrijving</Link>
                ) : (
                  <Link to="/register" className="btn btn-primary w-full">Inschrijven</Link>
                )}
              </li>
            </ul>
          </div>
        )}
      </header>

      <main id="main" className="flex-1">
        <Outlet />
      </main>

      <footer className="mt-24 border-t-2 border-line/70 bg-void/80">
        <div className="mx-auto grid max-w-7xl gap-8 px-4 py-10 sm:px-6 md:grid-cols-[1.4fr_1fr_1fr]">
          <div>
            <Logo />
            <p className="mt-3 max-w-sm text-sm text-ink-soft">
              Een privé Among Us-event voor vrienden. Alle uren zijn in Belgische tijd.
            </p>
          </div>
          <div>
            <h2 className="mb-3 text-sm font-bold text-ink">Event</h2>
            <ul className="grid gap-2 text-sm text-ink-soft">
              <li><Link className="hover:text-ink" to="/#slots">Speelmomenten</Link></li>
              <li><Link className="hover:text-ink" to="/crew">Wie komt er?</Link></li>
              <li><Link className="hover:text-ink" to="/register">Inschrijven</Link></li>
            </ul>
          </div>
          <div>
            <h2 className="mb-3 text-sm font-bold text-ink">Jouw plaats</h2>
            <ul className="grid gap-2 text-sm text-ink-soft">
              <li><Link className="hover:text-ink" to="/me">Mijn inschrijving</Link></li>
              <li><Link className="hover:text-ink" to="/rejoin">Terug binnen op een ander toestel</Link></li>
              <li><Link className="hover:text-ink" to="/#faq">FAQ</Link></li>
              <li><Link className="hover:text-ink" to="/admin">Beheer</Link></li>
            </ul>
          </div>
        </div>
        <p className="mx-auto max-w-7xl px-4 pb-8 text-xs text-ink-mute sm:px-6">
          Fanpagina voor een privé-event. Among Us is een game van Innersloth; deze site is niet verbonden aan of goedgekeurd door Innersloth.
        </p>
      </footer>
    </div>
  );
}
