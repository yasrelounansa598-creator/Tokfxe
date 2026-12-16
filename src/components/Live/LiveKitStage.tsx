import React, { useEffect, useRef, useState } from 'react';
import { Room, RoomEvent, type RemoteTrack } from 'livekit-client';
import { Volume2 } from 'lucide-react';

interface LiveKitStageProps {
  room: Room;
}

export const LiveKitStage: React.FC<LiveKitStageProps> = ({ room }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [audioBlocked, setAudioBlocked] = useState(!room.canPlaybackAudio);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const attachedTracks = new Map<RemoteTrack, HTMLMediaElement>();

    const attachTrack = (track: RemoteTrack) => {
      if (attachedTracks.has(track)) return;

      const element = track.attach();
      element.autoplay = true;
      element.setAttribute('playsinline', 'true');

      if (element instanceof HTMLVideoElement) {
        element.className = 'absolute inset-0 h-full w-full object-cover';
        element.muted = false;
      } else {
        element.className = 'hidden';
      }

      container.appendChild(element);
      attachedTracks.set(track, element);
      void element.play().catch((error) => {
        console.warn('[Tok Fxe Live] Remote media playback was blocked:', error);
      });
    };

    const detachTrack = (track: RemoteTrack) => {
      track.detach().forEach((element) => element.remove());
      attachedTracks.delete(track);
    };

    const handleSubscribed = (track: RemoteTrack) => attachTrack(track);
    const handleUnsubscribed = (track: RemoteTrack) => detachTrack(track);

    const handleAudioPlaybackStatus = () => {
      setAudioBlocked(!room.canPlaybackAudio);
    };

    room.on(RoomEvent.TrackSubscribed, handleSubscribed);
    room.on(RoomEvent.TrackUnsubscribed, handleUnsubscribed);
    room.on(RoomEvent.AudioPlaybackStatusChanged, handleAudioPlaybackStatus);

    room.remoteParticipants.forEach((participant) => {
      participant.trackPublications.forEach((publication) => {
        if (publication.track) attachTrack(publication.track as RemoteTrack);
      });
    });

    return () => {
      room.off(RoomEvent.TrackSubscribed, handleSubscribed);
      room.off(RoomEvent.TrackUnsubscribed, handleUnsubscribed);
      room.off(RoomEvent.AudioPlaybackStatusChanged, handleAudioPlaybackStatus);
      attachedTracks.forEach((_element, track) => detachTrack(track));
      container.replaceChildren();
    };
  }, [room]);

  return (
    <div
      ref={containerRef}
      className="absolute inset-0 overflow-hidden bg-black"
      aria-label="البث المباشر"
    >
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
