import { useState, type FormEvent } from "react";
import { Link, NavLink, Outlet } from "react-router";
import { LogOut, ShieldAlert } from "lucide-react";
import { signIn, signOut, useStaff, type StaffRole } from "../../lib/staff";
import { AdminDataProvider } from "../../hooks/AdminData";
import { asset } from "../../lib/asset";

const NAV: { to: string; label: string; end?: boolean }[] = [
  { to: "/admin", label: "Overzicht", end: true },
  { to: "/admin/momenten", label: "Momenten" },
  { to: "/admin/deelnemers", label: "Deelnemers" },
  { to: "/admin/aankondigingen", label: "Aankondigingen" },
];

export function AdminLayout() {
  const staff = useStaff();

  if (staff.loading) {
    return <Frame><div className="card mx-auto mt-16 h-48 max-w-md animate-pulse" aria-busy="true" aria-label="Laden" /></Frame>;
  }
  if (!staff.session) return <Frame><Login /></Frame>;
  if (!staff.role) {
    return (
      <Frame>
        <div className="card mx-auto mt-16 max-w-md p-6 sm:p-8">
          <ShieldAlert size={32} className="text-red-hot" aria-hidden />
          <h1 className="mt-3 text-2xl font-bold text-ink">Geen toegang</h1>
          <p className="mt-2 text-ink-soft">Dit account is geen admin of host. Vraag een admin om je toe te voegen.</p>
          <button type="button" className="btn btn-ghost mt-6" onClick={() => signOut()}>Uitloggen</button>
        </div>
      </Frame>
    );
  }

  return (
    <AdminDataProvider>
      <Frame role={staff.role} name={staff.displayName}>
        <nav aria-label="Dashboard" className="-mx-1 mb-8 flex gap-2 overflow-x-auto px-1 pb-1">
          {NAV.map((n) => (
            <NavLink
              key={n.to}
              to={n.to}
              end={n.end}
              className={({ isActive }) =>
                `flex min-h-11 shrink-0 items-center rounded-full border-2 px-4 text-sm font-semibold transition-colors ${
                  isActive ? "border-black bg-cyan text-[#062a2c]" : "border-line-strong bg-panel text-ink-soft hover:text-ink"
                }`}
            >
              {n.label}
            </NavLink>
          ))}
        </nav>
        <Outlet context={{ role: staff.role }} />
      </Frame>
    </AdminDataProvider>
  );
}

function Frame({ children, role, name }: { children: React.ReactNode; role?: StaffRole; name?: string | null }) {
  return (
    <div className="min-h-dvh bg-space">
      <header className="sticky top-0 z-40 border-b-2 border-line bg-space/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link to="/admin" className="flex items-center gap-2.5">
            <img src={asset("/assets/crewmates/red.webp")} alt="" className="h-8 w-auto" width={27} height={32} />
            <span className="display text-2xl text-ink">Dashboard</span>
          </Link>
          <div className="flex items-center gap-3">
            {role && (
              <span className="hidden text-sm text-ink-soft sm:inline">
                {name} · <strong className="text-ink">{role === "admin" ? "Admin" : "Host"}</strong>
              </span>
            )}
            <Link to="/" className="btn btn-ghost btn-sm">Naar de site</Link>
            {role && (
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => signOut()} aria-label="Uitloggen">
                <LogOut size={16} aria-hidden /> <span className="hidden sm:inline">Uitloggen</span>
              </button>
            )}
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6">{children}</main>
    </div>
  );
}

function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(await signIn(email, password));
    setBusy(false);
  }

  return (
    <form onSubmit={submit} className="card mx-auto mt-16 grid max-w-md gap-5 p-6 sm:p-8">
      <h1 className="display text-4xl text-ink">Inloggen</h1>
      <div>
        <label htmlFor="adm-email" className="field-label">E-mailadres</label>
        <input id="adm-email" type="email" className="field" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" required />
      </div>
      <div>
        <label htmlFor="adm-pw" className="field-label">Wachtwoord</label>
        <input id="adm-pw" type="password" className="field" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
      </div>
      {error && <p role="alert" className="rounded-xl border-2 border-red-hot bg-red/15 p-3 font-medium text-ink">{error}</p>}
      <button type="submit" className="btn btn-cyan btn-lg" disabled={busy}>{busy ? "Bezig…" : "Inloggen"}</button>
      <p className="text-sm text-ink-mute">Alleen voor admins en hosts. Deelnemers hebben geen account nodig.</p>
    </form>
  );
}
