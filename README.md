# Among Us Event Hub

A private hub for hosting Among Us game nights with friends: event slots, registration
without accounts, a live participant list, announcements, and (in later phases) an admin
dashboard and game rooms with real LiveKit voice chat.

**Status:** Phase 1 of 4 is done (design system, homepage, registration, schema and RLS,
realtime participant list). Admin dashboard (phase 2), game rooms and voice (phase 3) and
mobile/PWA work (phase 4) are not built yet.

All times are stored as `timestamptz` (UTC) and always shown in **Europe/Brussels**.

## Stack

- Vite + React + TypeScript + Tailwind CSS v4, React Router
- Supabase: Postgres + RLS, Auth (admins and hosts only), Storage, Realtime, Edge Functions (Deno)
- LiveKit Cloud (phase 3), PWA (phase 4)
- Deployed as a static site (Vercel or Cloudflare Pages)

## Project layout

```
src/                    React app
  components/           UI building blocks (avatar, cards, cropper, layout…)
  hooks/LiveData.tsx    Public data + Supabase Realtime subscription
  lib/                  Supabase client, API calls, identity, colours, Brussels time
  pages/                Home, Register, Me (confirmation), Rejoin, Crew
supabase/
  migrations/           All database changes
  functions/            Edge Functions: register, rejoin, whoami, moments (+ _shared helpers)
  tests/database/       pgTAP tests (RLS, register_player, join/leave)
  seed.sql              Three demo slots for LOCAL development only
public/assets/          Generated web assets (crewmates, hats, fonts)
assets/source/          The supplied original assets
scripts/build-assets.py Builds public/assets from assets/source
tests/                  unit (Vitest), integration (Vitest, HTTP), e2e (Playwright)
```

## How participant identity works (no accounts)

A **player** is one person: nickname, colour, photo and one player code (`players`). A
player can sign up for any number of event slots: one `registrations` row per slot, each
`confirmed` or `waiting` (the waiting list is just `status = 'waiting'`).

1. The browser sends the registration form (one or more `event_id` fields) to the
   `register` Edge Function. Nothing is inserted directly from the browser.
2. The function validates the input, normalises the nickname, checks the optional invite
   code, rate-limits per hashed IP and checks the avatar's real magic bytes (JPEG/PNG/WebP,
   max 512 KB).
3. It calls the SQL function `register_player()`, which creates the player (duplicate
   nicknames are rejected case-insensitively) and joins every chosen slot in one
   transaction, all or nothing. Each slot's row is locked (in a fixed order, so parallel
   multi-slot sign-ups cannot deadlock) while capacity is checked. This makes the race for
   the last spot safe.
4. **Waiting list fairness:** a sign-up is `confirmed` only while there is a free place
   *and* nobody is waiting. Otherwise it goes to the end of that slot's waiting list. So
   when someone leaves, the freed place does not go to a newcomer: a host promotes from
   the waiting list (phase 2).
5. It returns a random 256-bit **access token** and an 8-character **player code**
   (`XXXX-XXXX`, without 0/O/1/I) **once**. Only SHA-256 hashes are stored in
   `player_private`.
6. The browser keeps `player_id` + `access_token` in localStorage, so access survives a
   refresh. The personal link is `/me#p=…&t=…`. The token sits in the URL fragment, which
   browsers never send to a server, and the page removes it from the address bar straight
   away.
7. On `/me` the player sees all their slots and can add one or sign out of one through the
   `moments` Edge Function (token checked server-side; `join_event()` / `leave_event()`).
   The last slot cannot be left this way: leaving completely goes through a host.
8. `/rejoin` restores access on another device with nickname + player code. It is rate
   limited per IP and per nickname, and it issues a fresh token. The old token stops
   working, which is also how to kill a leaked personal link.

**Limitation:** without accounts, "one player per person" is enforced by the unique
nickname plus the token stored in the browser. That prevents accidental duplicates, not a
friend who is determined to sign up twice under another name. Admins can always remove or
move a participant (phase 2).

## Data and security model

| Table | anon (browser) | host | admin | Edge Functions (service role) |
|---|---|---|---|---|
| `events` | read (not drafts) | read incl. drafts | full | full |
| `players` (public-safe columns only) | read (if in a non-draft slot) | read | full | full |
| `registrations` (player per slot, status) | read (not drafts) | read | full | full |
| `player_private` (token/code hashes, note, IP hash) | **no access** | read `note` only | read `note` only | full |
| `announcements` | read | create/edit/delete | create/edit/delete | full |
| `admin_users` | no access | own row | full | full |
| `room_state` | read | read | read | write (only via functions) |
| `rate_limits` | no access | no access | no access | full |

- Every grant is explicit; the migration revokes the default Supabase grants first.
- `is_admin()` / `is_host()` are `security definer` helpers that check `admin_users`.
- Nobody can read token or code hashes through the API, not even admins (column-level grants).
- The `avatars` bucket is publicly readable and has no write policies, so only the
  `register` function (service role) can upload.
- Realtime is enabled on `registrations`, `announcements`, `events` and `room_state`.
  Since `registrations` only holds public-safe columns, anon can subscribe to it directly.

## Environment variables

### Frontend (`.env.local`, see `.env.example`)

Everything prefixed `VITE_` is shipped to the browser. Only public values go here.

| Variable | What it is |
|---|---|
| `VITE_SUPABASE_URL` | Your project URL, e.g. `https://abcd.supabase.co` (local: `http://127.0.0.1:54321`) |
| `VITE_SUPABASE_ANON_KEY` | The anon / publishable key. Public by design; RLS protects the data |

### Edge Function secrets (`supabase/functions/.env`, see `supabase/functions/.env.example`)

`SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are provided automatically by Supabase.

| Variable | Required | What it is |
|---|---|---|
| `IP_HASH_SALT` | yes | Long random string (`openssl rand -hex 32`). IPs are only stored as salted hashes. The functions refuse to run without it |
| `REGISTRATION_INVITE_CODE` | no | When set, registering requires this code (case-insensitive). Stops strangers who find the URL |
| `ALLOWED_ORIGINS` | no | Comma-separated allowed origins for CORS, e.g. `https://hub.example.com`. Default `*` |
| `REGISTER_RATE_LIMIT` / `REGISTER_RATE_WINDOW_SECONDS` | no | Registrations per hashed IP per window. Default 20 per 600 s (friends often share one Wi-Fi) |
| `REJOIN_RATE_LIMIT_IP` / `REJOIN_RATE_LIMIT_NAME` / `REJOIN_RATE_WINDOW_SECONDS` | no | Rejoin attempts per IP and per nickname. Default 20 and 8 per 900 s |
| `WHOAMI_RATE_LIMIT` | no | Token checks per IP per 10 minutes. Default 300 |
| `MOMENTS_RATE_LIMIT` | no | Add/leave slot calls per IP per 10 minutes. Default 60 |

LiveKit variables (`LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`) arrive in phase 3.
They will be Edge Function secrets only, never `VITE_` variables.

## Setting up production

### 1. Supabase project

1. Create a project at supabase.com. Pick an EU region (for example Frankfurt) to be close to Brussels.
2. **Disable public sign-ups:** Dashboard → Authentication → Sign In / Providers → turn off
   *Allow new users to sign up*. Only admins and hosts get accounts, and you create those yourself.
3. Install the Supabase CLI, then link and push the schema:
   ```bash
   supabase login
   ```
   ```bash
   supabase link --project-ref <your-project-ref>
   ```
   ```bash
   supabase db push
   ```
   Do not run `seed.sql` in production. It only holds local demo slots.
4. Set the function secrets and deploy the functions. The three participant functions do
   their own authentication, so JWT verification is turned off for them (this is also set
   in `supabase/config.jsonc`):
   ```bash
   supabase secrets set --env-file supabase/functions/.env
   ```
   ```bash
   supabase functions deploy register rejoin whoami moments --no-verify-jwt
   ```
   The `admin` function keeps JWT verification on:
   ```bash
   supabase functions deploy admin
   ```
5. Create the moments in the admin dashboard (`/admin/momenten`), or in the SQL editor, for example:
   ```sql
   insert into public.events (title, starts_at, ends_at, status, registration_open, capacity_enabled, capacity)
   values ('Slot 1: Friday night', '2026-12-18 20:00 Europe/Brussels', '2026-12-18 23:00 Europe/Brussels', 'open', true, true, 10);
   ```

### 2. First admin

1. Dashboard → Authentication → Users → **Add user**. Use an email and a strong password,
   and tick *Auto confirm user*.
2. In the SQL editor:
   ```sql
   insert into public.admin_users (user_id, role, display_name)
   select id, 'admin', 'Your name'
   from auth.users
   where email = 'you@example.com';
   ```
   Hosts are added the same way with `role = 'host'`.
3. Log in at `/admin` with that email and password.

Sign-ups stay disabled: staff accounts only exist when an admin creates them in the
Supabase dashboard and adds a row to `admin_users`.

### Admin dashboard (`/admin`)

| Page | Admin | Host |
|---|---|---|
| Overzicht: counts per moment, recent sign-ups | yes | yes |
| Momenten: create, edit, delete moments (times in Brussels time) | yes | read only |
| Deelnemers: search, filter, promote from the waiting list, move to another moment, reset a player code, remove, add a player by hand, CSV export | yes | read only |
| Aankondigingen: create, edit, delete | yes | yes |

How it is enforced on the server, not only in the UI:

- Moments, players and announcements go through RLS policies that call `is_admin()` /
  `is_host()`.
- `admin_promote` and `admin_move` are `security definer` SQL functions that refuse with
  `forbidden` unless the caller is an admin.
- Adding a player, resetting a code and removing a player run in the `admin` Edge Function
  (`verify_jwt` on). It checks the staff JWT against `admin_users` and needs the role
  `admin`. A new or reset player code is shown once and only its hash is stored.
- Promotion is manual: when a place frees up, nobody moves up automatically. The admin
  promotes the first person on the waiting list (or raises the maximum first).

To create a staff account locally, open the local Studio or use SQL:

```sql
-- after creating the user via `supabase` Auth (dashboard or admin API)
insert into public.admin_users (user_id, role, display_name)
select id, 'admin', 'Local admin' from auth.users where email = 'admin@example.com';
```

### 3. LiveKit project

Phase 3. Create a LiveKit Cloud project and keep its URL, API key and secret for the Edge
Function secrets. Full steps will be added in phase 3.

### 4. Static hosting

**GitHub Pages (used for the live site).** `.github/workflows/deploy.yml` builds and
publishes on every push to `main`.

1. Repo Settings → Pages → Source: **GitHub Actions** (one time).
2. The workflow sets `VITE_BASE=/<repo>/` because project pages live in a sub-path.
   For a custom domain, add a repository variable `VITE_BASE` with the value `/`.
3. `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` default to the live project in the
   workflow (both are public values). Override them with repository variables of the same
   name to point at another project.
4. Unknown paths are served by `404.html` (a copy of `index.html`), so deep links such as
   `/me` work after a refresh.

**Any other static host:**

- Build command `npm run build`, output folder `dist`.
- Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in the host's environment settings.
- SPA routing fallbacks are included: `vercel.json` for Vercel and `public/_redirects` for
  Cloudflare Pages.
- Add your site URL to `ALLOWED_ORIGINS`, and to Supabase Auth → URL Configuration (needed for admin login).

## Local development

Requirements: Node 20+, Docker, the Supabase CLI.

```bash
npm install
```
```bash
supabase start
```
```bash
cp supabase/functions/.env.example supabase/functions/.env
```
Then set `IP_HASH_SALT` in that file, and copy the API URL and anon key printed by
`supabase status` into `.env.local` (see `.env.example`).

```bash
supabase db reset
```
```bash
supabase functions serve
```
```bash
npm run dev
```

The app runs at http://127.0.0.1:5173 and the local seed gives you three demo slots.

## Assets

The supplied assets are in `assets/source/`. `npm run assets` (Python 3 with
`pip install pillow fonttools brotli`) regenerates `public/assets/`:

- **Crewmates:** the 18 colours are a palette swap of the supplied red crewmate. Only the
  red body pixels are replaced, using body and shadow colours sampled from the supplied
  crewmate sheet. The outline and visor are untouched, and no crewmates are drawn by hand.
- **Hats:** cut out of the supplied sheet, used as small decoration.
- **Fonts:** Impostograph (supplied, display only). It has letters but no digits, so numbers fall back
  to Rubik, the self-hosted body font.

## Tests

| Command | What it covers | Needs |
|---|---|---|
| `npm test` | Unit: validation, magic bytes, player codes, crop maths, event status, Brussels time incl. DST | nothing |
| `npm run test:db` | pgTAP: RLS for anon, non-staff, host and admin; `register_player` with several slots, capacity, waiting list and its fairness rule, duplicates, closed/draft, `join_event` / `leave_event` | `supabase start` |
| `npm run test:integration` | Real HTTP against the functions: register (one and several slots)/whoami/rejoin/moments, forged token, avatar validation, anon cannot read private data or write, the race for the last spot (30 parallel requests), parallel multi-slot sign-ups without deadlock, rate limiting, realtime | `supabase start` + `supabase functions serve` |
| `npm run test:e2e` | Playwright: register for two slots with a cropped avatar and refresh, leave and re-add a slot, realtime crew list, waiting list, personal link, rejoin, forged token, no horizontal scroll at 360/390/768/1024/1440 px | the above + dev server |

For the integration tests, set `REGISTER_RATE_LIMIT=1000` and `REJOIN_RATE_LIMIT_IP=1000` in
`supabase/functions/.env`, otherwise the rate limits (correctly) start answering 429 after a
few runs. If your machine already has a Chromium that Playwright can use, set
`PW_CHROMIUM_PATH=/path/to/chrome` instead of running `npx playwright install`.
