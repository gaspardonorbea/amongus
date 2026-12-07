import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router";
import { rejoin, ApiError } from "../lib/api";
import { saveIdentity } from "../lib/identity";

export function RejoinPage() {
  const navigate = useNavigate();
  const [nickname, setNickname] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!nickname.trim() || code.replace(/[^a-z0-9]/gi, "").length !== 8) {
      setError("Geef je bijnaam en je spelerscode van 8 tekens in (zoals ABCD-EF23).");
      return;
    }
    setBusy(true);
    try {
      const res = await rejoin(nickname, code);
      const clean = code.toUpperCase().replace(/[^A-Z0-9]/g, "");
      saveIdentity({
        player_id: res.player_id,
        access_token: res.access_token,
        player_code: `${clean.slice(0, 4)}-${clean.slice(4)}`,
        display_name: res.display_name,
      });
      navigate("/me");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Er liep iets mis. Probeer het opnieuw.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-xl px-4 py-12 sm:px-6 sm:py-16">
      <h1 className="display text-5xl text-ink sm:text-6xl">Terug binnen</h1>
      <p className="mt-3 text-lg text-ink-soft">
        Nieuwe gsm, andere browser of link kwijt? Geef de bijnaam waarmee je je inschreef en je spelerscode in.
      </p>
      <form onSubmit={submit} className="card mt-8 grid gap-6 p-6 sm:p-8" noValidate>
        <div>
          <label htmlFor="rj-nick" className="field-label">Bijnaam</label>
          <input id="rj-nick" className="field" value={nickname} onChange={(e) => setNickname(e.target.value)} autoComplete="nickname" spellCheck={false} />
        </div>
        <div>
          <label htmlFor="rj-code" className="field-label">Spelerscode</label>
          <input
            id="rj-code"
            className="field font-mono text-xl tracking-[0.15em] uppercase"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="ABCD-EF23"
            autoComplete="one-time-code"
            autoCapitalize="characters"
            spellCheck={false}
            maxLength={12}
            inputMode="text"
          />
        </div>
        {error && <p role="alert" className="rounded-xl border-2 border-red-hot bg-red/15 p-3 font-medium text-ink">{error}</p>}
        <button type="submit" className="btn btn-cyan btn-lg" disabled={busy}>{busy ? "Even controleren…" : "Geef me terug toegang"}</button>
        <p className="text-sm text-ink-mute">
          Je krijgt een nieuwe persoonlijke link. Links die je vroeger gebruikte, werken dan niet meer. Doe dit dus op elk toestel dat je wil gebruiken, één voor één.
        </p>
      </form>
      <p className="mt-6 text-ink-soft">
        Nog niet ingeschreven? <Link to="/register" className="font-semibold text-cyan underline">Schrijf je hier in</Link>.
      </p>
    </div>
  );
}
