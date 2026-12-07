# Proximity chat: later, niet nu

Proximity chat (je hoort spelers luider naarmate ze in het spel dichter bij je
staan) zit **niet** in deze versie. Dit document beschrijft hoe het er later in kan.

## Wat er al klaarstaat

Alle beslissingen over "wie hoor ik en hoe luid" zitten achter één interface:
`src/lib/audioPolicy.ts`.

```ts
export interface AudioPolicy {
  volumeFor(identity: string): number;      // 0..1
  shouldSubscribe(identity: string): boolean;
  subscribe(onChange: () => void): () => void;
}
```

De huidige implementatie, `everyoneFullVolume`, geeft iedereen volume 1.
`useVoiceRoom` past het volume toe bij elke nieuwe audiotrack en opnieuw zodra de
policy laat weten dat er iets veranderd is. Een proximity-versie vervangt alleen
deze policy; de room, de standen en de host-knoppen blijven hetzelfde.

## Wat er nog nodig is

1. **Posities van spelers.** Among Us geeft geen officiële API voor posities.
   Mogelijke bronnen: een mod of plugin op een eigen server (bijvoorbeeld een
   Impostor-server), of een hulpprogramma op de pc van elke speler. Geen van beide
   zit in deze repo, en een spel-geheugen uitlezen kan tegen de gebruiksvoorwaarden
   van het spel ingaan. Dat moet eerst uitgeklaard worden.
2. **Transport.** Posities moeten vaak (5 tot 10 keer per seconde) bij alle
   browsers komen. Opties: Supabase Realtime broadcast, of LiveKit data messages.
   Let op: deelnemers krijgen nu bewust `canPublishData: false`. Posities zouden
   dus van de server moeten komen, niet van de spelers zelf, anders kan iemand
   valse posities sturen.
3. **Regels die voorrang hebben.** Een noodvergadering moet iedereen op vol volume
   zetten, en Podium moet de host altijd hoorbaar houden. De proximity-policy moet
   dus de huidige stand kennen en in die standen terugvallen op `everyoneFullVolume`.
4. **Doden en spoken.** In Among Us horen dode spelers elkaar wel, levenden horen
   hen niet. Dat vraagt spelstatus per speler, uit dezelfde bron als de posities.

## Schets

```ts
function proximityPolicy(source: PositionFeed, me: string): AudioPolicy {
  return {
    volumeFor: (id) => {
      const d = source.distance(me, id);
      return d == null ? 1 : Math.max(0, 1 - d / source.hearingRange);
    },
    shouldSubscribe: (id) => source.distance(me, id) == null || source.distance(me, id)! < source.hearingRange * 1.5,
    subscribe: (cb) => source.onUpdate(cb),
  };
}
```

`shouldSubscribe` wordt vandaag nog niet gebruikt om tracks af te melden. Bij
grote groepen bespaart dat bandbreedte; dan moet `useVoiceRoom` ook
`publication.setSubscribed(false)` aanroepen.
