import React, { useEffect, useRef } from 'react';
import { Room, RoomEvent, Track, type RemoteTrack } from 'livekit-client';

interface LiveKitRemoteStageProps {
  room: Room;
}

export const LiveKitRemoteStage: React.FC<LiveKitRemoteStageProps> = ({ room }) => {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const attached = new Map<RemoteTrack, HTMLElement>();

    const attach = (track: RemoteTrack) => {
      if (attached.has(track)) return;
      const element = track.attach();
      if (track.kind === Track.Kind.Video && element instanceof HTMLVideoElement) {
        element.autoplay = true;
        element.playsInline = true;
        element.className = 'absolute inset-0 h-full w-full object-cover';
      } else if (element instanceof HTMLAudioElement) {
        element.autoplay = true;
        element.style.display = 'none';
      }
      container.appendChild(element);
      attached.set(track, element);
    };

    const detach = (track: RemoteTrack) => {
      track.detach().forEach((element) => element.remove());
      attached.delete(track);
    };

    const onSubscribed = (track: RemoteTrack) => attach(track);
    const onUnsubscribed = (track: RemoteTrack) => detach(track);

    room.remoteParticipants.forEach((participant) => {
      participant.trackPublications.forEach((publication) => {
        if (publication.track && publication.track.kind !== Track.Kind.Data) {
          attach(publication.track as RemoteTrack);
        }
      });
    });

    room.on(RoomEvent.TrackSubscribed, onSubscribed);
    room.on(RoomEvent.TrackUnsubscribed, onUnsubscribed);

    return () => {
      room.off(RoomEvent.TrackSubscribed, onSubscribed);
      room.off(RoomEvent.TrackUnsubscribed, onUnsubscribed);
      attached.forEach((_element, track) => detach(track));
    };
  }, [room]);

  return <div ref={containerRef} className="absolute inset-0 overflow-hidden bg-black" />;
};
