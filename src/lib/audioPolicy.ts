// Audio policy: how loud each remote participant is played. Today everyone is
// heard at full volume. Kept behind this small interface so distance-based
// (proximity) volume can be plugged in later without touching the room code.
// See docs/PROXIMITY_FUTURE.md. Nothing here reads game positions.

export interface AudioPolicy {
  /** 0..1 playback volume for a remote participant. */
  volumeFor(identity: string): number;
  /** Whether to subscribe to this participant's audio at all. */
  shouldSubscribe(identity: string): boolean;
  /** Called by a future provider when volumes change. */
  subscribe(listener: () => void): () => void;
}

export const everyoneFullVolume: AudioPolicy = {
  volumeFor: () => 1,
  shouldSubscribe: () => true,
  subscribe: () => () => {},
};
