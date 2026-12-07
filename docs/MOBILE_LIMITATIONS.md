# Voice chat op gsm: wat wel en niet kan

Deze site is een web-app. Een browser op een gsm geeft een website veel minder
vrijheid dan een echte app. Dit document legt uit wat de game room op mobiel doet,
waar het misloopt en wat we aanraden.

## Wat de site doet

| Maatregel | Waarvoor |
|---|---|
| Installeerbare PWA (manifest, iconen, service worker) | De site opent vanaf het beginscherm zonder adresbalk. De service worker bewaart alleen de app zelf, nooit live data of audio. |
| `room.startAudio()` en de knop "Tik om de anderen te horen" | Browsers laten pas geluid toe na een tik. Als de browser het geluid blokkeert, verschijnt die knop. |
| "Tik om te praten" | Bij een noodvergadering zet de site je microfoon vanzelf aan. Als de browser dat weigert zonder tik, verschijnt een grote rode knop. |
| Screen Wake Lock | Het scherm gaat niet op slot zolang je in de call zit (als de browser het toelaat). Wordt opnieuw gevraagd als je terugkomt naar de pagina. |
| Media Session | De call verschijnt als "aan het afspelen" in het meldingencentrum. Op sommige Android-toestellen houdt dat de audio langer in leven. |
| `visibilitychange` | Als de verbinding wegviel terwijl de pagina op de achtergrond stond, verbindt de site opnieuw zodra je terugkomt. |
| `pagehide` | LiveKit verlaat de room netjes als de pagina sluit (`disconnectOnPageLeave`). Zo blijft er geen "spook" in de call hangen. |
| Automatisch opnieuw verbinden | Tot 4 pogingen met oplopende wachttijd, daarna een knop "Opnieuw verbinden". Elke poging vraagt een nieuw token. |
| Eerlijke melding in de room | Spelers lezen vóór ze binnengaan dat de voice chat op gsm kan stilvallen. |

## Wat we niet kunnen beloven

**De microfoon op de achtergrond.** Zodra je naar een andere app gaat (bijvoorbeeld
Among Us zelf), beslist het besturingssysteem wat er met de browser gebeurt.

- **iPhone / iPad (Safari en elke andere browser op iOS, die allemaal WebKit zijn):**
  de microfoon stopt bijna altijd binnen enkele seconden nadat de pagina naar de
  achtergrond gaat. Wat anderen zeggen, hoor je soms nog even, maar ook dat stopt
  meestal. Als PWA vanaf het beginscherm is het niet beter. Er bestaat geen
  web-API om dit te omzeilen.
- **Android (Chrome):** de call blijft soms minuten doorwerken, vooral met
  het scherm aan en de melding van Media Session zichtbaar. Batterijbesparing,
  de fabrikant (Samsung, Xiaomi, ...) en de Android-versie kunnen hem toch
  stilleggen. Zeker is het nooit.
- **Gesplitst scherm / zwevend venster (Android):** werkt vaak, omdat de browser
  dan zichtbaar blijft.

Daarom zegt de site: speel Among Us op een ander toestel (pc, tablet, tweede gsm)
en gebruik de gsm voor de voice chat, met het scherm aan.

## Wat we getest hebben, en wat niet

- Getest: Chromium (desktop) met nep-microfoon in geautomatiseerde tests,
  inclusief opnieuw verbinden, de vier standen en de host-knoppen.
  Lay-out gecontroleerd op 360, 390, 768, 1024 en 1440 px breed.
- **Niet getest:** echte iPhones en Android-toestellen, gedrag op de achtergrond,
  Bluetooth-oortjes, en het echte "Tik om te praten"-scenario (de testbrowser
  geeft de microfoon altijd automatisch). Test dit vóór het event zelf op een
  paar toestellen van spelers.

## Aanbeveling

Als de web-versie op gsm in de praktijk te onbetrouwbaar blijkt, is de enige echte
oplossing een native app (bijvoorbeeld met de LiveKit SDK voor iOS en Android, of
React Native / Capacitor met een achtergrond-audiomodus). Die krijgt van iOS wel
toestemming om de microfoon op de achtergrond te gebruiken (`UIBackgroundModes: audio`
plus een actieve audiosessie). De server-kant (Edge Functions, tokens, standen) kan
daarvoor ongewijzigd blijven: een native app vraagt hetzelfde `voice-token` aan.
