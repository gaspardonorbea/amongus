// One LiveKit call for one game room. The hook only reflects what the server
// decided (mode, permissions); it never enforces anything itself.
import { useCallback, useEffect, useRef, useState } from "react";
import {
  DisconnectReason, type Participant, type RemoteAudioTrack, type RemoteParticipant, type RemoteTrack,
  type RemoteTrackPublication, Room, RoomEvent, Track,
} from "livekit-client";
import { fetchVoiceToken, type VoiceAuth } from "../lib/voiceApi";
import { ApiError } from "../lib/api";
import { type AudioPolicy, everyoneFullVolume } from "../lib/audioPolicy";
import {
  autoUnmute, parseParticipantMeta, parseRoomMeta, type ParticipantMeta, roleOfIdentity, type VoiceMode, type VoiceRole,
} from "../../supabase/functions/_shared/voicePolicy";

export type CallStatus = "idle" | "connecting" | "connected" | "reconnecting" | "disconnected" | "removed" | "error";

export interface CallPerson {
  identity: string;
  isLocal: boolean;
  meta: ParticipantMeta;
  speaking: boolean;
  micOn: boolean;
  cameraTrack: Track | null;
}

const MAX_AUTO_RETRIES = 4;

function personOf(p: Participant, isLocal: boolean): CallPerson {
  const meta = parseParticipantMeta(p.metadata) ?? {
    name: p.name || "Speler", colour: null, avatar_path: null, role: roleOfIdentity(p.identity),
  };
  const cam = p.getTrackPublication(Track.Source.Camera);
  return {
    identity: p.identity,
    isLocal,
    meta,
    speaking: p.isSpeaking,
    micOn: p.isMicrophoneEnabled,
    cameraTrack: cam && !cam.isMuted && cam.track ? cam.track : null,
  };
}

export function useVoiceRoom(eventId: string, auth: VoiceAuth | null, title: string, policy: AudioPolicy = everyoneFullVolume) {
  const roomRef = useRef<Room | null>(null);
  const leavingRef = useRef(false);
  const retriesRef = useRef(0);
  const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const audioEls = useRef(new Map<string, HTMLMediaElement[]>());
  const modeRef = useRef<VoiceMode>("normal");

  const [status, setStatus] = useState<CallStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const [mode, setModeState] = useState<VoiceMode | null>(null);
  const [camerasDisabled, setCamerasDisabled] = useState(false);
  const [role, setRole] = useState<VoiceRole | null>(null);
  const [people, setPeople] = useState<CallPerson[]>([]);
  const [canPublish, setCanPublish] = useState(false);
  const [needsTapToTalk, setNeedsTapToTalk] = useState(false);
  const [needsAudioStart, setNeedsAudioStart] = useState(false);

  const refresh = useCallback(() => {
    const room = roomRef.current;
    if (!room) return setPeople([]);
    const local = room.localParticipant;
    setCanPublish(Boolean(local.permissions?.canPublish));
    setPeople([personOf(local, true), ...[...room.remoteParticipants.values()].map((p) => personOf(p, false))]);
  }, []);

  /** Turns the own microphone on. Browsers can refuse without a tap: then we ask for one. */
  const enableMic = useCallback(async () => {
    const room = roomRef.current;
    if (!room || !room.localParticipant.permissions?.canPublish) return false;
    try {
      await room.localParticipant.setMicrophoneEnabled(true);
      setNeedsTapToTalk(false);
      refresh();
      return true;
    } catch {
      setNeedsTapToTalk(true);
      return false;
    }
  }, [refresh]);

  const applyRoomMeta = useCallback((raw: string | undefined) => {
    const meta = parseRoomMeta(raw);
    if (!meta) return;
    const changed = meta.mode !== modeRef.current;
    modeRef.current = meta.mode;
    setModeState(meta.mode);
    setCamerasDisabled(meta.cameras_disabled);
    if (changed && autoUnmute(meta.mode)) void enableMic();
    if (!autoUnmute(meta.mode)) setNeedsTapToTalk(false);
  }, [enableMic]);

  const attachAudio = useCallback((track: RemoteTrack, participant: RemoteParticipant) => {
    if (track.kind !== Track.Kind.Audio) return;
    const el = track.attach();
    el.dataset.identity = participant.identity;
    document.body.appendChild(el);
    (track as RemoteAudioTrack).setVolume(policy.volumeFor(participant.identity));
    const list = audioEls.current.get(track.sid ?? "") ?? [];
    audioEls.current.set(track.sid ?? "", [...list, el]);
  }, [policy]);

  const detachAll = useCallback(() => {
    audioEls.current.forEach((els) => els.forEach((el) => el.remove()));
    audioEls.current.clear();
  }, []);

  const connect = useCallback(async () => {
    if (!auth) return;
    if (retryTimer.current) clearTimeout(retryTimer.current);
    leavingRef.current = false;
    setError(null);
    setStatus((s) => (s === "disconnected" ? "reconnecting" : "connecting"));
    let t;
    try {
      // Always a fresh token: its grants match the mode right now.
      t = await fetchVoiceToken(eventId, auth);
    } catch (e) {
      setStatus("error");
      setError(e instanceof ApiError ? e.message : "Kon de voice chat niet starten.");
      return;
    }
    setRole(t.role);
    modeRef.current = t.mode;
    setModeState(t.mode);
    setCamerasDisabled(t.cameras_disabled);

    const room = new Room({ adaptiveStream: true, dynacast: true, disconnectOnPageLeave: true });
    roomRef.current?.removeAllListeners();
    roomRef.current = room;
    const bump = () => refresh();
    room
      .on(RoomEvent.ParticipantConnected, bump)
      .on(RoomEvent.ParticipantDisconnected, bump)
      .on(RoomEvent.ActiveSpeakersChanged, bump)
      .on(RoomEvent.TrackMuted, bump)
      .on(RoomEvent.TrackUnmuted, bump)
      .on(RoomEvent.LocalTrackPublished, bump)
      .on(RoomEvent.LocalTrackUnpublished, bump)
      .on(RoomEvent.ParticipantMetadataChanged, bump)
      .on(RoomEvent.TrackSubscribed, (track: RemoteTrack, _pub: RemoteTrackPublication, p: RemoteParticipant) => {
        attachAudio(track, p);
        bump();
      })
      .on(RoomEvent.TrackUnsubscribed, (track: RemoteTrack) => {
        track.detach().forEach((el) => el.remove());
        audioEls.current.delete(track.sid ?? "");
        bump();
      })
      .on(RoomEvent.ParticipantPermissionsChanged, (_prev, p: Participant) => {
        if (p === room.localParticipant) {
          if (autoUnmute(modeRef.current) && room.localParticipant.permissions?.canPublish && !room.localParticipant.isMicrophoneEnabled) {
            void enableMic();
          }
        }
        bump();
      })
      .on(RoomEvent.RoomMetadataChanged, (m: string) => applyRoomMeta(m))
      .on(RoomEvent.AudioPlaybackStatusChanged, () => setNeedsAudioStart(!room.canPlaybackAudio))
      .on(RoomEvent.Reconnecting, () => setStatus("reconnecting"))
      .on(RoomEvent.Reconnected, () => {
        setStatus("connected");
        applyRoomMeta(room.metadata);
        bump();
      })
      .on(RoomEvent.Disconnected, (reason?: DisconnectReason) => {
        detachAll();
        if (roomRef.current !== room) return;
        setPeople([]);
        setCanPublish(false);
        if (leavingRef.current) return setStatus("idle");
        if (reason === DisconnectReason.PARTICIPANT_REMOVED) return setStatus("removed");
        if (reason === DisconnectReason.DUPLICATE_IDENTITY) {
          setStatus("error");
          return setError("Je zit al in deze call op een ander toestel of tabblad.");
        }
        setStatus("disconnected");
        // Automatic reconnection, always with a new token.
        if (retriesRef.current < MAX_AUTO_RETRIES) {
          const wait = 1500 * 2 ** retriesRef.current++;
          retryTimer.current = setTimeout(() => void connect(), wait);
        }
      });

    try {
      await room.connect(t.url, t.token);
    } catch (e) {
      console.error(e);
      roomRef.current = null;
      setStatus("error");
      setError("Verbinden met de voice chat lukte niet. Probeer opnieuw.");
      return;
    }
    retriesRef.current = 0;
    // Development only: lets the automated voice tests try to break the rules from the browser.
    if (import.meta.env.DEV) (window as unknown as { __voiceRoom?: Room }).__voiceRoom = room;
    setStatus("connected");
    applyRoomMeta(room.metadata);
    setNeedsAudioStart(!room.canPlaybackAudio);
    if (autoUnmute(t.mode)) await enableMic();
    refresh();
  }, [auth, eventId, refresh, attachAudio, detachAll, applyRoomMeta, enableMic]);

  const leave = useCallback(async () => {
    leavingRef.current = true;
    if (retryTimer.current) clearTimeout(retryTimer.current);
    const room = roomRef.current;
    roomRef.current = null;
    await room?.disconnect();
    detachAll();
    setPeople([]);
    setStatus("idle");
    setNeedsTapToTalk(false);
  }, [detachAll]);

  const toggleMic = useCallback(async () => {
    const room = roomRef.current;
    if (!room) return;
    const on = room.localParticipant.isMicrophoneEnabled;
    if (on) {
      await room.localParticipant.setMicrophoneEnabled(false);
      refresh();
    } else {
      const ok = await enableMic();
      if (!ok && room.localParticipant.permissions?.canPublish) setError("Je microfoon kon niet aan. Geef de browser toegang tot je microfoon.");
    }
  }, [enableMic, refresh]);

  const toggleCamera = useCallback(async () => {
    const room = roomRef.current;
    if (!room) return;
    try {
      await room.localParticipant.setCameraEnabled(!room.localParticipant.isCameraEnabled);
    } catch {
      setError("Je camera kon niet aan.");
    }
    refresh();
  }, [refresh]);

  const startAudio = useCallback(async () => {
    await roomRef.current?.startAudio();
    setNeedsAudioStart(!(roomRef.current?.canPlaybackAudio ?? true));
  }, []);

  // Keep the screen awake during a call, and show the call in the OS media controls.
  useEffect(() => {
    if (status !== "connected") return;
    let lock: WakeLockSentinel | null = null;
    const request = async () => {
      try {
        lock = await navigator.wakeLock?.request("screen");
      } catch {
        // not supported or refused: fine
      }
    };
    void request();
    if ("mediaSession" in navigator) {
      navigator.mediaSession.metadata = new MediaMetadata({ title, artist: "Among Us Event Hub · voice chat" });
      navigator.mediaSession.playbackState = "playing";
    }
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      void request();
      const room = roomRef.current;
      if (room && !room.canPlaybackAudio) setNeedsAudioStart(true);
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      void lock?.release().catch(() => {});
      if ("mediaSession" in navigator) navigator.mediaSession.playbackState = "none";
    };
  }, [status, title]);

  // Coming back to the tab after the call dropped: reconnect straight away.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible" && status === "disconnected") void connect();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [status, connect]);

  // Re-apply volumes when the audio policy changes (future proximity voice).
  useEffect(() => policy.subscribe(() => {
    roomRef.current?.remoteParticipants.forEach((p) => p.setVolume(policy.volumeFor(p.identity)));
  }), [policy]);

  useEffect(() => () => {
    leavingRef.current = true;
    if (retryTimer.current) clearTimeout(retryTimer.current);
    void roomRef.current?.disconnect();
    detachAll();
  }, [detachAll]);

  const local = people.find((p) => p.isLocal) ?? null;
  return {
    status, error, mode, camerasDisabled, role, people, local, canPublish, needsTapToTalk, needsAudioStart,
    connect, leave, toggleMic, toggleCamera, enableMic, startAudio, clearError: () => setError(null),
  };
}
