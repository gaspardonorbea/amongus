import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { Check, ImagePlus, Trash2 } from "lucide-react";
import { useLiveData } from "../hooks/LiveData";
import { useIdentity, saveIdentity, clearIdentity } from "../lib/identity";
import { register, registrationConfig, ApiError } from "../lib/api";
import { COLOURS, colourInfo } from "../lib/colours";
import { formatShortDay, formatRange } from "../lib/time";
import { AvatarCropper } from "../components/AvatarCropper";
import { Avatar } from "../components/Avatar";
import { StatusPill } from "../components/StatusPill";
import { asset } from "../lib/asset";

const NICK_RE = /^[\p{L}\p{N}][\p{L}\p{N} _.\-']*$/u;

function nicknameProblem(v: string): string | null {
  const t = v.normalize("NFKC").replace(/\s+/g, " ").trim();
  const n = Array.from(t).length;
  if (n === 0) return "Geef een bijnaam in.";
  if (n < 2) return "Je bijnaam moet minstens 2 tekens hebben.";
  if (n > 20) return "Je bijnaam mag maximaal 20 tekens hebben.";
  if (!NICK_RE.test(t)) return "Gebruik enkel letters, cijfers, spaties en _ . - ' en begin met een letter of cijfer.";
  return null;
}

export function RegisterPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const me = useIdentity();
  const { events, summaries, registrations, players, loading } = useLiveData();

  const [picked, setPicked] = useState<string[]>(() => (params.get("event") ? [params.get("event") as string] : []));
  const [nickname, setNickname] = useState("");
  const [colour, setColour] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [inviteCode, setInviteCode] = useState("");
  const [inviteRequired, setInviteRequired] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [avatar, setAvatar] = useState<Blob | null>(null);
  const [touched, setTouched] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<{ code: string; message: string } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const avatarPreview = useMemo(() => (avatar ? URL.createObjectURL(avatar) : null), [avatar]);
  useEffect(() => () => {
    if (avatarPreview) URL.revokeObjectURL(avatarPreview);
  }, [avatarPreview]);

  useEffect(() => {
    registrationConfig().then((c) => setInviteRequired(c.invite_code_required)).catch(() => {});
  }, []);

  const openEvents = events.filter((e) => summaries.get(e.id)?.canRegister);
  // Preselect when only one slot is open; drop selections that closed.
  const openKey = openEvents.map((e) => e.id).join();
  useEffect(() => {
    if (loading) return;
    setPicked((cur) => {
      const still = cur.filter((id) => openEvents.some((e) => e.id === id));
      if (still.length === 0 && openEvents.length === 1) return [openEvents[0].id];
      return still.length === cur.length ? cur : still;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, openKey]);

  const toggle = (id: string) => setPicked((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));
  const waitlisted = openEvents.filter((e) => picked.includes(e.id) && summaries.get(e.id)?.joinsWaitlist);
  const nickProblem = nicknameProblem(nickname);
  const takenColours = useMemo(() => {
    const ids = new Set<string>();
    for (const r of registrations) if (picked.includes(r.event_id)) ids.add(r.player_id);
    const m = new Map<string, number>();
    for (const id of ids) {
      const c = players.get(id)?.colour;
      if (c) m.set(c, (m.get(c) ?? 0) + 1);
    }
    return m;
  }, [registrations, players, picked]);

  if (me) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 sm:px-6">
        <div className="card p-6 text-center sm:p-8">
          <h1 className="display text-4xl text-ink">Al aan boord</h1>
          <p className="mt-3 text-ink-soft">
            Dit toestel is ingeschreven als <strong className="text-ink">{players.get(me.player_id)?.display_name ?? me.display_name ?? "een crewmate"}</strong>.
            Extra momenten kies je op je eigen pagina.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Link to={params.get("event") ? `/me?add=${params.get("event")}` : "/me"} className="btn btn-cyan">Naar mijn momenten</Link>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => {
                if (confirm("Deze inschrijving vergeten op dit toestel? Je krijgt ze terug via Terug binnen met je spelerscode.")) clearIdentity();
              }}
            >
              Niet ik: vergeet dit toestel
            </button>
          </div>
        </div>
      </div>
    );
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setTouched(true);
    setError(null);
    if (picked.length === 0) {
      setError({ code: "event_required", message: "Kies minstens één speelmoment." });
      return;
    }
    if (nickProblem) return;
    if (inviteRequired && !inviteCode.trim()) {
      setError({ code: "invite_code_invalid", message: "Geef de uitnodigingscode van de host in." });
      return;
    }
    setSubmitting(true);
    try {
      const res = await register({ eventIds: picked, nickname, colour, note, inviteCode, avatar });
      saveIdentity({
        player_id: res.player_id,
        access_token: res.access_token,
        player_code: res.player_code,
        display_name: res.display_name,
      });
      navigate("/me", { state: { justRegistered: true } });
    } catch (err) {
      const ae = err instanceof ApiError ? err : new ApiError(0, "unknown", "Er liep iets mis. Probeer het opnieuw.");
      setError({ code: ae.code, message: ae.message });
    } finally {
      setSubmitting(false);
    }
  }

  const showNickError = (touched || nickname.length > 0) && nickProblem;

  return (
    <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6 sm:py-16">
      <h1 className="display text-5xl text-ink sm:text-6xl">Schrijf je in</h1>

      <form onSubmit={(e) => submit(e)} noValidate className="mt-10 grid gap-10">
        {/* Slot */}
        <fieldset>
          <legend className="mb-3 text-xl font-bold text-ink">1. Kies je momenten</legend>
          {loading ? (
            <div className="card h-24 animate-pulse" />
          ) : openEvents.length === 0 ? (
            <p className="card p-5 text-ink-soft">De inschrijvingen zijn momenteel voor elk moment gesloten.</p>
          ) : (
            <div className="grid gap-3">
              {openEvents.map((ev) => {
                const s = summaries.get(ev.id)!;
                const active = picked.includes(ev.id);
                return (
                  <label
                    key={ev.id}
                    className={`flex cursor-pointer items-center gap-4 rounded-2xl border-2 p-4 transition-colors ${
                      active ? "border-cyan bg-cyan/10" : "border-line bg-hull hover:border-line-strong"
                    }`}
                  >
                    <input
                      type="checkbox"
                      name="event"
                      value={ev.id}
                      checked={active}
                      onChange={() => toggle(ev.id)}
                      className="h-5 w-5 shrink-0 accent-[var(--color-cyan)]"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block font-bold text-ink">{ev.title}</span>
                      <span className="block text-sm text-ink-soft">
                        {formatShortDay(ev.starts_at)} · {formatRange(ev.starts_at, ev.ends_at)}
                      </span>
                      {s.placesLeft != null && (
                        <span className={`block text-sm font-semibold ${s.joinsWaitlist ? "text-yellow" : "text-lime"}`}>
                          {s.joinsWaitlist
                            ? `Volzet: je komt op de wachtlijst (${s.waiting} wachtend)`
                            : s.placesLeft === 1 ? "nog 1 plaats vrij" : `nog ${s.placesLeft} plaatsen vrij`}
                        </span>
                      )}
                    </span>
                    <span className="hidden sm:block"><StatusPill phase={s.phase} /></span>
                  </label>
                );
              })}
            </div>
          )}
        </fieldset>

        {/* Nickname */}
        <div>
          <label htmlFor="nickname" className="mb-3 block text-xl font-bold text-ink">2. Je bijnaam</label>
          <input
            id="nickname"
            className="field"
            value={nickname}
            onChange={(e) => setNickname(e.target.value)}
            onBlur={() => setTouched(true)}
            maxLength={24}
            autoComplete="nickname"
            autoCapitalize="words"
            spellCheck={false}
            placeholder="bv. SusDetective"
            aria-invalid={Boolean(showNickError) || error?.code === "nickname_taken"}
            aria-describedby="nickname-help"
            required
          />
          <p id="nickname-help" className={`mt-2 text-sm ${showNickError ? "text-red-hot" : "text-ink-mute"}`}>
            {showNickError || "2 tot 20 tekens."}
          </p>
        </div>

        {/* Colour */}
        <fieldset>
          <legend className="mb-4 text-xl font-bold text-ink">3. Favoriete kleur <span className="text-base font-normal text-ink-mute">(optioneel)</span></legend>
          <div className="grid grid-cols-6 gap-2 sm:grid-cols-9">
            {COLOURS.map((c) => {
              const active = colour === c.id;
              const taken = takenColours.get(c.id);
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setColour(active ? null : c.id)}
                  aria-pressed={active}
                  aria-label={`${c.label}${taken ? `, al gekozen door ${taken} in je momenten` : ""}`}
                  title={c.label}
                  className={`group relative grid aspect-square place-items-center rounded-xl border-2 transition-[transform,background-color] duration-200 ${
                    active ? "scale-105 border-cyan bg-cyan/15" : "border-line bg-hull hover:-translate-y-0.5 hover:border-line-strong"
                  }`}
                >
                  <img src={asset(`/assets/crewmates/${c.id}.webp`)} alt="" className="h-[72%] w-auto" loading="lazy" />
                  {active && (
                    <span className="absolute -top-1.5 -right-1.5 grid h-5 w-5 place-items-center rounded-full border-2 border-black bg-cyan text-[#062a2c]">
                      <Check size={12} strokeWidth={3} aria-hidden />
                    </span>
                  )}
                  {taken ? <span className="absolute bottom-0.5 left-1 text-[10px] font-bold text-ink-mute">{taken}</span> : null}
                </button>
              );
            })}
          </div>
          <p className="mt-2 h-5 text-sm text-ink-soft" aria-live="polite">
            {colour ? `Gekozen: ${colourInfo(colour)?.label}` : "Geen kleur gekozen"}
          </p>
        </fieldset>

        {/* Avatar */}
        <div>
          <h2 className="mb-4 text-xl font-bold text-ink">4. Profielfoto <span className="text-base font-normal text-ink-mute">(optioneel)</span></h2>
          <input
            ref={fileInput}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/*"
            className="sr-only"
            id="avatar-file"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (!f) return;
              if (f.size > 25 * 1024 * 1024) {
                setError({ code: "avatar_too_large", message: "Die foto is heel groot. Kies er een kleiner dan 25 MB." });
                return;
              }
              setFile(f);
            }}
          />
          {file ? (
            <AvatarCropper
              file={file}
              onCancel={() => setFile(null)}
              onDone={(blob) => {
                setAvatar(blob);
                setFile(null);
              }}
            />
          ) : (
            <div className="flex flex-wrap items-center gap-5">
              <Avatar name={nickname || "Jij"} colour={colour} src={avatarPreview} size={88} />
              <div className="flex flex-wrap gap-3">
                <label htmlFor="avatar-file" className="btn btn-ghost cursor-pointer">
                  <ImagePlus size={18} aria-hidden /> {avatar ? "Andere foto" : "Foto uploaden"}
                </label>
                {avatar && (
                  <button type="button" className="btn btn-ghost" onClick={() => setAvatar(null)}>
                    <Trash2 size={18} aria-hidden /> Verwijderen
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Note */}
        <div>
          <label htmlFor="note" className="mb-1 block text-xl font-bold text-ink">
            5. Notitie voor de host <span className="text-base font-normal text-ink-mute">(optioneel)</span>
          </label>
          <p className="mb-3 text-sm text-ink-mute">Alleen de hosts kunnen dit lezen.</p>
          <textarea
            id="note"
            className="field"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={500}
            placeholder="Ik ben iets later, eerste keer dat ik speel, …"
          />
          <p className="mt-1 text-right text-xs text-ink-mute">{note.length}/500</p>
        </div>

        {inviteRequired && (
          <div>
            <label htmlFor="invite" className="mb-1 block text-xl font-bold text-ink">Uitnodigingscode</label>
            <p className="mb-3 text-sm text-ink-mute">De host heeft deze code in de groep gedeeld.</p>
            <input
              id="invite"
              className="field"
              value={inviteCode}
              onChange={(e) => setInviteCode(e.target.value)}
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              aria-invalid={error?.code === "invite_code_invalid"}
            />
          </div>
        )}

        {error && (
          <div role="alert" className="rounded-2xl border-2 border-red-hot bg-red/15 p-4">
            <p className="font-semibold text-ink">{error.message}</p>
            {error.code === "nickname_taken" && (
              <p className="mt-2 text-sm text-ink-soft">
                Ben jij het, op een ander toestel? <Link to="/rejoin" className="font-semibold text-cyan underline">Ga terug binnen met je spelerscode</Link>.
              </p>
            )}
          </div>
        )}

        <div className="flex flex-col gap-3 border-t-2 border-line pt-8 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-ink-mute" aria-live="polite">
            {picked.length === 0
              ? "Nog geen moment gekozen."
              : `${picked.length} ${picked.length === 1 ? "moment" : "momenten"} gekozen${waitlisted.length ? `, waarvan ${waitlisted.length} op de wachtlijst` : ""}.`}
          </p>
          <button
            type="submit"
            className="btn btn-lg btn-primary"
            disabled={submitting || openEvents.length === 0 || Boolean(file)}
          >
            {submitting ? "Bezig met inschrijven…" : "Inschrijven"}
          </button>
        </div>
      </form>
    </div>
  );
}
