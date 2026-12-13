import React, { useEffect, useRef } from 'react';
import { Room, RoomEvent, type RemoteTrack } from 'livekit-client';

interface LiveKitStageProps {
  room: Room;
}

export const LiveKitStage: React.FC<LiveKitStageProps> = ({ room }) => {
  const containerRef = useRef<HTMLDivElement>(null);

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

    room.on(RoomEvent.TrackSubscribed, handleSubscribed);
    room.on(RoomEvent.TrackUnsubscribed, handleUnsubscribed);

    room.remoteParticipants.forEach((participant) => {
      participant.trackPublications.forEach((publication) => {
        if (publication.track) attachTrack(publication.track as RemoteTrack);
      });
    });

    return () => {
      room.off(RoomEvent.TrackSubscribed, handleSubscribed);
      room.off(RoomEvent.TrackUnsubscribed, handleUnsubscribed);
      attachedTracks.forEach((_element, track) => detachTrack(track));
      container.replaceChildren();
    };
  }, [room]);

  return (
    <div
      ref={containerRef}
      className="absolute inset-0 overflow-hidden bg-black"
      aria-label="البث المباشر"
    />
  );
};
