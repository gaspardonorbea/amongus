# Product: Among Us Event Hub

Written from the owner's build brief (no separate interview; the brief pins these decisions).

## What it is
A private hub for hosting Among Us game nights with friends: three event slots, no-account
registration, a live participant list, announcements, an admin dashboard, and per-event game
rooms with real LiveKit group voice chat that hosts control (Normal, Stage, Emergency Meeting,
Paused).

## Who uses it
- **Participants:** friends, mostly on phones, often while also playing Among Us on the same
  phone. No accounts. They register once with a nickname, then come back via the same browser,
  a personal link, or nickname + player code.
- **Hosts:** run the voice room during a game (mode switching, muting, announcements).
- **Admins:** run the whole event (slots, participants, waiting lists, exports) without touching
  the database.

## Surfaces and modes
- Homepage: Persuade (get friends registered).
- Registration, rejoin, my registration: Operate (finish fast, zero confusion about confirmed vs
  waiting list).
- Game room and host panel (phase 3): Operate, mobile first, big touch targets.
- Admin dashboard (phase 2): Operate, desktop first.

## Pinned visual direction (from the brief)
Dark space theme: deep navy and black surfaces, Among Us red as the primary accent, cyan,
yellow and other crewmate colours as secondary accents. Supplied Impostograph font for display,
supplied crewmate and hat images for avatars and decoration (no self-drawn crewmates). Rounded
cards, clean type, smooth transitions, subtle animation. Must feel like an Among Us event
platform, not a generic SaaS site. No excessive gradients, no AI illustrations, no clutter.

## Constraints
- **Language: Flemish (Belgian Dutch)** for everything visitors see, including server error
  messages and dates (`nl-BE`). Belgian wording: gsm, volzet, speelmoment. Game terms stay as
  players use them (crewmate, impostor). Developer docs (README) stay in English.
- Timezone Europe/Brussels for all displayed times.
- Never expose private data (notes, tokens, codes, IP hashes) to the browser.
- Honest about limits (identity without accounts, background audio on mobile).
