import React, { useEffect, useRef, useState } from 'react';
import { Room, RoomEvent, Track, type RemoteParticipant, type RemoteTrack, type RemoteTrackPublication } from 'livekit-client';
import { Volume2, Monitor } from 'lucide-react';

interface LiveKitStageProps {
  room: Room;
  hostUid: string;
  localStream?: MediaStream | null;
  isLocalHost?: boolean;
  coHostName?: string;
}

interface AttachedSlot {
  track: RemoteTrack;
  element: HTMLMediaElement;
  source: Track.Source;
  participantUid: string;
  isHost: boolean;
}

function parseParticipantRoleUid(participant: RemoteParticipant): { uid: string; role: string } {
  if (participant.metadata) {
    try {
      const parsed = JSON.parse(participant.metadata) as { uid?: string; role?: string };
      return {
        uid: parsed.uid || participant.identity.replace(/^u_/, ''),
        role: parsed.role || 'viewer',
      };
    } catch {
      // ignore invalid metadata
    }
  }
  return { uid: participant.identity.replace(/^u_/, ''), role: 'viewer' };
}

export const LiveKitStage: React.FC<LiveKitStageProps> = ({
  room,
  hostUid,
  localStream,
  isLocalHost = false,
  coHostName,
}) => {
  const hostSlotRef = useRef<HTMLDivElement>(null);
  const guestSlotRef = useRef<HTMLDivElement>(null);
  const screenSlotRef = useRef<HTMLDivElement>(null);
  const audioBucketRef = useRef<HTMLDivElement>(null);
  const localVideoRef = useRef<HTMLVideoElement>(null);

  const [audioBlocked, setAudioBlocked] = useState(!room.canPlaybackAudio);
  const [hasRemoteGuestVideo, setHasRemoteGuestVideo] = useState(false);
  const [hasScreenShare, setHasScreenShare] = useState(false);

  // Bind local camera stream if local user is publishing (host or accepted guest)
  useEffect(() => {
    const video = localVideoRef.current;
    if (!video) return;
    video.srcObject = localStream ?? null;
    if (localStream) {
      void video.play().catch((err) => {
        console.warn('[Tok Fxe Live] Local camera playback failed:', err);
      });
    }
    return () => {
      video.pause();
      video.srcObject = null;
    };
  }, [localStream, hasRemoteGuestVideo, hasScreenShare]);

  useEffect(() => {
    const slots = new Map<string, AttachedSlot>();

    const refreshLayoutFlags = () => {
      let guestFound = false;
      let screenFound = false;
      slots.forEach((slot) => {
        if (slot.source === Track.Source.ScreenShare) screenFound = true;
        else if (slot.source === Track.Source.Camera && !slot.isHost) guestFound = true;
      });
      setHasRemoteGuestVideo(guestFound);
      setHasScreenShare(screenFound);
    };

    const getTargetContainer = (source: Track.Source, isHost: boolean): HTMLDivElement | null => {
      if (source === Track.Source.ScreenShare) return screenSlotRef.current;
      if (source === Track.Source.Camera) return isHost ? hostSlotRef.current : guestSlotRef.current;
      return audioBucketRef.current;
    };

    const attachRemoteTrack = (
      track: RemoteTrack,
      publication: RemoteTrackPublication,
      participant: RemoteParticipant,
    ) => {
      const key = publication.trackSid || track.sid || `${participant.identity}_${publication.source}`;
      if (slots.has(key)) return;

      const meta = parseParticipantRoleUid(participant);
      const isHost = meta.role === 'host' || meta.uid === hostUid;
      const source = publication.source;
      const container = getTargetContainer(source, isHost);
      if (!container) return;

      const element = track.attach();
      element.autoplay = true;
      element.setAttribute('playsinline', 'true');

      if (element instanceof HTMLVideoElement) {
        element.className =
          source === Track.Source.ScreenShare
            ? 'h-full w-full object-contain bg-black'
            : 'h-full w-full object-cover';
        element.muted = false;
      } else {
        element.className = 'hidden';
      }

      container.appendChild(element);
      slots.set(key, { track, element, source, participantUid: meta.uid, isHost });
      void element.play().catch((error) => {
        console.warn('[Tok Fxe Live] Remote media playback was blocked:', error);
      });
      refreshLayoutFlags();
    };

    const detachRemoteTrack = (
      track: RemoteTrack,
      publication?: RemoteTrackPublication,
      participant?: RemoteParticipant,
    ) => {
      const key =
        publication?.trackSid ||
        track.sid ||
        (participant ? `${participant.identity}_${publication?.source}` : '');
      track.detach().forEach((el) => el.remove());
      if (key && slots.has(key)) {
        slots.delete(key);
      } else {
        slots.forEach((slot, k) => {
          if (slot.track === track) {
            slot.element.remove();
            slots.delete(k);
          }
        });
      }
      refreshLayoutFlags();
    };

    const handleAudioPlaybackStatus = () => {
      setAudioBlocked(!room.canPlaybackAudio);
    };

    room.on(RoomEvent.TrackSubscribed, attachRemoteTrack);
    room.on(RoomEvent.TrackUnsubscribed, detachRemoteTrack);
    room.on(RoomEvent.AudioPlaybackStatusChanged, handleAudioPlaybackStatus);

    room.remoteParticipants.forEach((participant) => {
      participant.trackPublications.forEach((publication) => {
        if (publication.track) {
          attachRemoteTrack(publication.track as RemoteTrack, publication, participant);
        }
      });
    });

    return () => {
      room.off(RoomEvent.TrackSubscribed, attachRemoteTrack);
      room.off(RoomEvent.TrackUnsubscribed, detachRemoteTrack);
      room.off(RoomEvent.AudioPlaybackStatusChanged, handleAudioPlaybackStatus);
      slots.forEach((slot) => {
        slot.track.detach().forEach((el) => el.remove());
      });
      slots.clear();
      hostSlotRef.current?.replaceChildren();
      guestSlotRef.current?.replaceChildren();
      screenSlotRef.current?.replaceChildren();
      audioBucketRef.current?.replaceChildren();
    };
  }, [room, hostUid]);

  const showLocalAsHost = Boolean(isLocalHost && localStream);
  const showLocalAsGuest = Boolean(!isLocalHost && localStream);
  const isSplitView = !hasScreenShare && (hasRemoteGuestVideo || showLocalAsGuest);

  return (
    <div className="relative h-full w-full overflow-hidden bg-black" aria-label="البث المباشر">
      {/* Hidden audio bucket for remote microphones / screen audio */}
      <div ref={audioBucketRef} className="hidden" />

      {/* Screen Share View (when remote presenter shares screen) */}
      <div
        ref={screenSlotRef}
        className={hasScreenShare ? 'absolute inset-0 z-10 flex items-center justify-center bg-black' : 'hidden'}
      />

      {hasScreenShare && (
        <div className="absolute top-16 left-3 z-20 inline-flex items-center gap-1.5 rounded-full bg-violet-600/80 px-2.5 py-1 text-[10px] font-bold text-white backdrop-blur-md">
          <Monitor className="h-3 w-3" />
          <span>مشاركة الشاشة</span>
        </div>
      )}

      {/* Main Camera Grid / Single / Split */}
      <div
        className={
          hasScreenShare
            ? 'absolute bottom-28 left-3 z-20 h-36 w-24 overflow-hidden rounded-2xl border border-white/25 bg-slate-900 shadow-xl'
            : isSplitView
              ? 'flex h-full w-full flex-col'
              : 'relative h-full w-full'
        }
      >
        {/* Host Slot */}
        <div className="relative flex-1 overflow-hidden bg-black">
          <div ref={hostSlotRef} className={showLocalAsHost ? 'hidden' : 'h-full w-full'} />
          {showLocalAsHost && (
            <video
              ref={localVideoRef}
              autoPlay
              playsInline
              muted
              className="h-full w-full object-cover"
            />
          )}
        </div>

        {/* Guest Split Slot */}
        <div
          className={
            isSplitView
              ? 'relative flex-1 overflow-hidden border-t-2 border-white/20 bg-slate-950'
              : 'hidden'
          }
        >
          <div ref={guestSlotRef} className={showLocalAsGuest ? 'hidden' : 'h-full w-full'} />
          {showLocalAsGuest && (
            <video
              ref={localVideoRef}
              autoPlay
              playsInline
              muted
              className="h-full w-full object-cover"
            />
          )}
          {coHostName && isSplitView && (
            <div className="absolute top-3 right-3 z-10 rounded-full bg-black/60 px-2.5 py-1 text-[11px] font-bold text-white backdrop-blur-md">
              ضيف البث: {coHostName}
            </div>
          )}
        </div>
      </div>

      {/* Audio Unlock Prompt if browser blocked autoplay */}
      {audioBlocked && (
        <button
          type="button"
          onClick={async (event) => {
            event.stopPropagation();
            try {
              await room.startAudio();
              setAudioBlocked(!room.canPlaybackAudio);
            } catch (error) {
              console.warn('[Tok Fxe Live] Audio playback could not be enabled:', error);
            }
          }}
          className="absolute bottom-24 left-1/2 z-40 -translate-x-1/2 rounded-full border border-white/20 bg-black/75 px-4 py-3 text-sm font-bold text-white shadow-lg backdrop-blur-md"
        >
          <span className="inline-flex items-center gap-2">
            <Volume2 className="h-4 w-4" />
            اضغط لتشغيل صوت البث
          </span>
        </button>
      )}
    </div>
  );
};
