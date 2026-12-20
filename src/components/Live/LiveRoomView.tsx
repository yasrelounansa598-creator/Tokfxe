import React, { useRef, useEffect, useState } from 'react';
import {
  X,
  Users,
  Heart,
  Gift,
  Share2,
  Send,
  Radio,
  Swords,
  RefreshCw,
  Plus,
  Check,
  Trophy,
  Flame,
  Volume2,
  VolumeX,
  Sparkles,
  MonitorUp,
  BarChart3,
  Play,
  Music2,
} from 'lucide-react';
import { Track } from 'livekit-client';
import { useApp } from '../../context/AppContext';
import { GiftDrawer } from './GiftDrawer';
import { InviteCoHostDrawer } from './InviteCoHostDrawer';
import { EndStreamModal } from './EndStreamModal';
import { LiveKitStage } from './LiveKitStage';
import { searchOpenMusic, type OpenMusicTrack } from '../../services/musicService';

interface FloatingHeartItem {
  id: number;
  x: number;
  y: number;
  color: string;
}

export const LiveRoomView: React.FC = () => {
  const {
    activeLiveRoom,
    currentUser,
    videos,
    leaveLiveRoom,
    isBroadcasting,
    userCameraStream,
    liveKitRoom,
    switchLiveCamera,
    activeLiveComments,
    activeGiftBanner,
    sendLiveComment,
    sendLiveHeart,
    setIsGiftDrawerOpen,
    setIsInviteGuestDrawerOpen,
    endCoHost,
    showToast,
    toggleFollow,
  } = useApp();

  const hostVideoRef = useRef<HTMLVideoElement>(null);
  const guestVideoRef = useRef<HTMLVideoElement>(null);
  const commentsEndRef = useRef<HTMLDivElement>(null);
  const liveMusicInputRef = useRef<HTMLInputElement>(null);
  const liveMusicAudioRef = useRef<HTMLAudioElement | null>(null);
  const liveMusicContextRef = useRef<AudioContext | null>(null);
  const liveMusicTrackRef = useRef<MediaStreamTrack | null>(null);

  const [chatText, setChatText] = useState('');
  const [floatingHearts, setFloatingHearts] = useState<FloatingHeartItem[]>([]);
  const [isAudioMuted, setIsAudioMuted] = useState(false);
  const [liveMusicTitle, setLiveMusicTitle] = useState('');
  const [liveMusicCredit, setLiveMusicCredit] = useState('');
  const [openMusicQuery, setOpenMusicQuery] = useState('');
  const [openMusicResults, setOpenMusicResults] = useState<OpenMusicTrack[]>([]);
  const [isOpenMusicSearching, setIsOpenMusicSearching] = useState(false);
  const [openMusicError, setOpenMusicError] = useState('');
  const [isLiveMusicPlaying, setIsLiveMusicPlaying] = useState(false);
  const [liveMusicVolume, setLiveMusicVolume] = useState(0.35);
  const [isLiveMusicLibraryOpen, setIsLiveMusicLibraryOpen] = useState(false);
  const [screenShareStream, setScreenShareStream] = useState<MediaStream | null>(null);
  const [isPollComposerOpen, setIsPollComposerOpen] = useState(false);
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOptions, setPollOptions] = useState(['نعم', 'لا']);
  const [activePoll, setActivePoll] = useState<{ id: string; question: string; options: string[]; votes: number[]; voterIds: string[] } | null>(null);

  const stopLiveMusic = async () => {
    const track = liveMusicTrackRef.current;
    if (track && liveKitRoom) await liveKitRoom.localParticipant.unpublishTrack(track).catch(() => undefined);
    track?.stop();
    liveMusicTrackRef.current = null;
    liveMusicAudioRef.current?.pause();
    if (liveMusicAudioRef.current) {
      liveMusicAudioRef.current.src = '';
      liveMusicAudioRef.current = null;
    }
    await liveMusicContextRef.current?.close().catch(() => undefined);
    liveMusicContextRef.current = null;
    setIsLiveMusicPlaying(false);
    setLiveMusicTitle('');
    setLiveMusicCredit('');
  };

  const startLiveMusic = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('audio/')) { showToast('اختر ملفاً صوتياً صالحاً.'); return; }
    if (!liveKitRoom || !isBroadcasting) { showToast('الموسيقى المباشرة متاحة لصاحب البث فقط.'); return; }
    if (file.size > 20 * 1024 * 1024) { showToast('حجم ملف الموسيقى يجب ألا يتجاوز 20 ميغابايت.'); return; }

    try {
      await stopLiveMusic();
      const audio = new Audio(URL.createObjectURL(file));
      audio.loop = true;
      audio.preload = 'auto';
      const context = new AudioContext();
      const source = context.createMediaElementSource(audio);
      const gain = context.createGain();
      gain.gain.value = liveMusicVolume;
      const destination = context.createMediaStreamDestination();
      source.connect(gain);
      gain.connect(context.destination);
      gain.connect(destination);
      await context.resume();
      await audio.play();
      const track = destination.stream.getAudioTracks()[0];
      if (!track) throw new Error('MUSIC_AUDIO_TRACK_MISSING');
      await liveKitRoom.localParticipant.publishTrack(track, {
        source: Track.Source.Unknown,
        name: 'tokfxe-live-music',
      });
      liveMusicAudioRef.current = audio;
      liveMusicContextRef.current = context;
      liveMusicTrackRef.current = track;
      setLiveMusicTitle(file.name.replace(/\\.[^.]+$/, ''));
      setLiveMusicCredit('');
      setIsLiveMusicPlaying(true);
      showToast('بدأ بث الموسيقى للمشاهدين.');
    } catch (error) {
      console.error('[Tok Fxe Live Music] Failed to publish soundtrack:', error);
      await stopLiveMusic();
      showToast('تعذر تشغيل الموسيقى في البث. تحقق من دعم المتصفح واتصال LiveKit.');
    }
  };

  const searchLiveOpenMusic = async () => {
    const query = openMusicQuery.trim();
    if (query.length < 2) { setOpenMusicError('اكتب كلمتين على الأقل للبحث.'); return; }
    setIsOpenMusicSearching(true);
    setOpenMusicError('');
    try {
      const tracks = await searchOpenMusic(query);
      setOpenMusicResults(tracks);
      if (!tracks.length) setOpenMusicError('لم نعثر على مقاطع مطابقة بهذا الترخيص. جرّب كلمات أخرى.');
    } catch (error) {
      setOpenMusicError(error instanceof Error ? error.message : 'تعذر البحث في المكتبة المفتوحة.');
    } finally {
      setIsOpenMusicSearching(false);
    }
  };

  const startLiveMusicFromLibrary = async (url: string, title: string, credit = '') => {
    if (!liveKitRoom || !isBroadcasting) return;
    try {
      await stopLiveMusic();
      const audio = new Audio(url);
      audio.crossOrigin = 'anonymous';
      audio.loop = true;
      audio.preload = 'auto';
      const context = new AudioContext();
      const source = context.createMediaElementSource(audio);
      const gain = context.createGain();
      gain.gain.value = liveMusicVolume;
      const destination = context.createMediaStreamDestination();
      source.connect(gain);
      gain.connect(context.destination);
      gain.connect(destination);
      await context.resume();
      await audio.play();
      const track = destination.stream.getAudioTracks()[0];
      if (!track) throw new Error('MUSIC_AUDIO_TRACK_MISSING');
      await liveKitRoom.localParticipant.publishTrack(track, { source: Track.Source.Unknown, name: 'tokfxe-live-music' });
      liveMusicAudioRef.current = audio;
      liveMusicContextRef.current = context;
      liveMusicTrackRef.current = track;
      setLiveMusicTitle(title);
      setLiveMusicCredit(credit);
      setIsLiveMusicPlaying(true);
      setIsLiveMusicLibraryOpen(false);
      showToast('بدأ بث موسيقى مكتبة Tok Fxe للمشاهدين.');
    } catch (error) {
      console.error('[Tok Fxe Live Music] Library playback failed:', error);
      await stopLiveMusic();
      showToast('تعذر بث هذا الصوت. قد يمنع مصدر الصوت مشاركة الصوت عبر المتصفح.');
    }
  };

  useEffect(() => {
    if (liveMusicAudioRef.current && liveMusicContextRef.current) {
      const audio = liveMusicAudioRef.current;
      // The music stream is already routed through Web Audio; update gain by
      // changing the connected media element's volume as a safe mobile fallback.
      audio.volume = Math.max(0, Math.min(1, liveMusicVolume));
    }
  }, [liveMusicVolume]);

  useEffect(() => () => {
    const track = liveMusicTrackRef.current;
    if (track && liveKitRoom) void liveKitRoom.localParticipant.unpublishTrack(track).catch(() => undefined);
    track?.stop();
    liveMusicAudioRef.current?.pause();
    void liveMusicContextRef.current?.close().catch(() => undefined);
  }, [liveKitRoom]);

  // Bind the actual camera stream to the host preview.
  useEffect(() => {
    const video = hostVideoRef.current;
    if (!video) return;

    const previewStream = screenShareStream || userCameraStream;
    video.srcObject = previewStream;
    if (previewStream) {
      void video.play().catch((error) => {
        console.warn('[Tok Fxe Live] Camera preview playback failed:', error);
      });
    }

    return () => {
      video.pause();
      video.srcObject = null;
    };
  }, [userCameraStream, screenShareStream]);

  // Live polls are synchronized through the LiveKit data channel.
  useEffect(() => {
    if (!liveKitRoom) return;
    const handlePollData = (payload: Uint8Array, participant: unknown, _kind: unknown, topic?: string) => {
      if (topic !== 'tokfxe-live-polls') return;
      // Trust only server-issued participant metadata. Hosts may create/end
      // polls; a vote is accepted only when its voterId matches the publishing
      // participant, so viewers can vote without impersonating another user.
      const sender = participant as { metadata?: string } | undefined;
      let senderMetadata: { role?: string; uid?: string; streamUid?: string } | null = null;
      try {
        senderMetadata = sender?.metadata ? JSON.parse(sender.metadata) as {
          role?: string;
          uid?: string;
          streamUid?: string;
        } : null;
      } catch {
        return;
      }

      if (!activeLiveRoom?.host?.id || !activeLiveRoom.streamUid ||
          !senderMetadata?.uid || senderMetadata.streamUid !== activeLiveRoom.streamUid) return;
      try {
        const message = JSON.parse(new TextDecoder().decode(payload)) as {
          type?: string; poll?: { id: string; question: string; options: string[]; votes?: number[]; voterIds?: string[] };
          pollId?: string; optionIndex?: number; voterId?: string;
        };
        const isHost = senderMetadata.role === 'host' && senderMetadata.uid === activeLiveRoom.host.id;
        const isOwnViewerVote = message.type === 'poll-vote' &&
          Boolean(message.voterId) && senderMetadata.uid === message.voterId &&
          (senderMetadata.role === 'viewer' || isHost);
        if ((message.type === 'poll-created' || message.type === 'poll-ended') && !isHost) return;
        if (message.type === 'poll-vote' && !isOwnViewerVote) return;
        if (message.type === 'poll-created' && message.poll) {
          setActivePoll({ ...message.poll, votes: message.poll.votes || message.poll.options.map(() => 0), voterIds: message.poll.voterIds || [] });
        } else if (message.type === 'poll-vote' && message.pollId && Number.isInteger(message.optionIndex) && message.voterId) {
          setActivePoll((current) => {
            if (!current || current.id !== message.pollId || current.voterIds.includes(message.voterId!)) return current;
            const votes = [...current.votes];
            if (message.optionIndex! >= 0 && message.optionIndex! < votes.length) votes[message.optionIndex!] += 1;
            return { ...current, votes, voterIds: [...current.voterIds, message.voterId!] };
          });
        } else if (message.type === 'poll-ended' && message.pollId) {
          setActivePoll((current) => current?.id === message.pollId ? null : current);
        }
      } catch (error) {
        console.warn('[Tok Fxe Live] Invalid poll event:', error);
      }
    };
    liveKitRoom.on('dataReceived', handlePollData);
    return () => { liveKitRoom.off('dataReceived', handlePollData); };
  }, [liveKitRoom, activeLiveRoom?.host?.id]);

  const publishPollEvent = async (event: Record<string, unknown>) => {
    if (!liveKitRoom) { showToast('اتصال البث غير متاح حالياً.'); return; }
    try {
      await liveKitRoom.localParticipant.publishData(new TextEncoder().encode(JSON.stringify(event)), {
        reliable: true,
        topic: 'tokfxe-live-polls',
      });
    } catch (error) {
      console.error('[Tok Fxe Live] Poll event failed:', error);
      showToast('تعذر إرسال التصويت إلى المشاهدين.');
    }
  };

  const startPoll = async () => {
    const question = pollQuestion.trim();
    const options = pollOptions.map((option) => option.trim()).filter(Boolean).slice(0, 4);
    if (!question || options.length < 2) { showToast('أدخل سؤالاً وخيارين على الأقل.'); return; }
    const poll = { id: `poll-${Date.now()}`, question, options, votes: options.map(() => 0), voterIds: [] as string[] };
    setActivePoll(poll);
    setIsPollComposerOpen(false);
    setPollQuestion('');
    setPollOptions(['نعم', 'لا']);
    await publishPollEvent({ type: 'poll-created', poll });
  };

  const voteInPoll = async (optionIndex: number) => {
    if (!activePoll || !currentUser?.uid || activePoll.voterIds.includes(currentUser.uid)) return;
    const voterId = currentUser.uid;
    setActivePoll((current) => {
      if (!current || current.voterIds.includes(voterId)) return current;
      const votes = [...current.votes]; votes[optionIndex] = (votes[optionIndex] || 0) + 1;
      return { ...current, votes, voterIds: [...current.voterIds, voterId] };
    });
    await publishPollEvent({ type: 'poll-vote', pollId: activePoll.id, optionIndex, voterId });
  };

  const toggleScreenShare = async () => {
    if (screenShareStream) {
      const track = screenShareStream.getVideoTracks()[0];
      if (track && liveKitRoom) await liveKitRoom.localParticipant.unpublishTrack(track).catch(() => undefined);
      screenShareStream.getTracks().forEach((item) => item.stop());
      setScreenShareStream(null);
      showToast('تم إيقاف مشاركة الشاشة.');
      return;
    }
    if (!isBroadcasting || !liveKitRoom) { showToast('مشاركة الشاشة متاحة لصاحب البث فقط.'); return; }
    if (!navigator.mediaDevices?.getDisplayMedia) { showToast('متصفحك أو هاتفك لا يدعم مشاركة الشاشة.'); return; }
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
      const track = stream.getVideoTracks()[0];
      if (!track) throw new Error('SCREEN_TRACK_MISSING');
      track.onended = () => {
        setScreenShareStream(null);
        void liveKitRoom.localParticipant.unpublishTrack(track).catch(() => undefined);
      };
      await liveKitRoom.localParticipant.publishTrack(track, { source: Track.Source.ScreenShare });
      setScreenShareStream(stream);
      showToast('بدأت مشاركة الشاشة مع مشاهدي البث.');
    } catch (error) {
      console.warn('[Tok Fxe Live] Screen share unavailable:', error);
      showToast(error instanceof Error && error.name === 'NotAllowedError' ? 'ألغيت مشاركة الشاشة.' : 'تعذر بدء مشاركة الشاشة على هذا الجهاز.');
    }
  };

  // Auto-scroll comments to bottom
  useEffect(() => {
    commentsEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeLiveComments]);

  if (!activeLiveRoom) return null;

  const handleSendChat = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatText.trim()) return;
    sendLiveComment(chatText);
    setChatText('');
  };

  const handleScreenTap = (e: React.MouseEvent<HTMLDivElement>) => {
    sendLiveHeart();
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    const colors = ['#FE2C55', '#00F2FE', '#FFD700', '#FF007F', '#A855F7'];
    const randomColor = colors[Math.floor(Math.random() * colors.length)];

    const heartId = Date.now() + Math.random();
    setFloatingHearts((prev) => [...prev, { id: heartId, x, y, color: randomColor }]);
    setTimeout(() => {
      setFloatingHearts((prev) => prev.filter((h) => h.id !== heartId));
    }, 900);
  };

  const handleCopyShare = () => {
    navigator.clipboard?.writeText(window.location.href);
    showToast('تم نسخ رابط البث المباشر 🔗');
  };

  const isCoHostActive = activeLiveRoom.isCoHost && activeLiveRoom.coHost;
  const pk = activeLiveRoom.pkBattle;

  // Compute PK percentages
  const totalPK = pk ? pk.hostScore + pk.guestScore : 100;
  const hostPKPercent = pk ? Math.min(85, Math.max(15, (pk.hostScore / totalPK) * 100)) : 50;
  const guestPKPercent = 100 - hostPKPercent;

  return (
    <div className="fixed inset-0 z-50 bg-[#07090E] select-none flex flex-col justify-between overflow-hidden w-full h-full">
      {/* Tap Surface for Reactions & Video Player */}
      <div
        className="absolute inset-0 z-0 overflow-hidden cursor-pointer"
        onClick={handleScreenTap}
      >
        {!isCoHostActive ? (
          /* Single Host Stream View */
          <div className="relative w-full h-full bg-black">
            {isBroadcasting && userCameraStream ? (
              <video
                ref={hostVideoRef}
                autoPlay
                playsInline
                muted
                className="w-full h-full object-cover"
              />
            ) : liveKitRoom ? (
                <LiveKitStage room={liveKitRoom} />
              ) : (
                <div className="absolute inset-0 flex items-center justify-center bg-black text-slate-400 text-sm">
                  جارِ الاتصال بالبث المباشر...
                </div>
              )}
            <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-transparent to-black/70 pointer-events-none" />
          </div>
        ) : (
          /* Split-Screen Dual Host & Co-Host PK Battle */
          <div className="relative w-full h-full flex flex-col bg-black">
            {/* Top Half: Host */}
            <div className="relative flex-1 border-b-2 border-white/20 overflow-hidden">
              {isBroadcasting && userCameraStream ? (
                <video
                  ref={hostVideoRef}
                  autoPlay
                  playsInline
                  muted
                  className="w-full h-full object-cover"
                />
              ) : liveKitRoom ? (
                <LiveKitStage room={liveKitRoom} />
              ) : (
                <div className="absolute inset-0 flex items-center justify-center bg-black text-slate-400 text-sm">
                  جارِ الاتصال بالبث المباشر...
                </div>
              )}
              <div className="absolute top-16 right-3 bg-black/60 backdrop-blur-md px-2.5 py-1 rounded-full text-[11px] font-bold text-white flex items-center gap-1">
                <span>{activeLiveRoom.host.name}</span>
                <span className="text-[#00F2FE]">({pk ? pk.hostScore : 0} نقطة)</span>
              </div>
            </div>

            {/* Center PK Battle Progress Gauge */}
            {pk && (
              <div className="absolute top-1/2 left-0 right-0 -translate-y-1/2 z-30 pointer-events-auto flex flex-col items-center">
                <div className="flex items-center gap-2 bg-[#0E1424]/90 backdrop-blur-md px-3.5 py-1 rounded-full border border-amber-500/40 shadow-neon-glow mb-1">
                  <Swords className="w-3.5 h-3.5 text-[#FE2C55]" />
                  <span className="text-[11px] font-black text-amber-400 font-mono">
                    جولة التحدي (PK) · 02:15
                  </span>
                  <Flame className="w-3.5 h-3.5 text-amber-500" />
                </div>

                {/* Split Bar */}
                <div className="w-[88%] h-3 rounded-full bg-slate-900 border border-white/20 overflow-hidden flex shadow-lg">
                  <div
                    className="h-full bg-gradient-to-r from-cyan-400 to-blue-600 transition-all duration-300"
                    style={{ width: `${hostPKPercent}%` }}
                  />
                  <div
                    className="h-full bg-gradient-to-r from-pink-500 to-rose-600 transition-all duration-300"
                    style={{ width: `${guestPKPercent}%` }}
                  />
                </div>
              </div>
            )}

            {/* Bottom Half: Guest */}
            <div className="relative flex-1 overflow-hidden">
              <video
                ref={guestVideoRef}
                src="/videos/fextok_neon_dance.mp4"
                autoPlay
                loop
                playsInline
                muted={isAudioMuted}
                className="w-full h-full object-cover"
              />
              <div className="absolute top-3 right-3 bg-black/60 backdrop-blur-md px-2.5 py-1 rounded-full text-[11px] font-bold text-white flex items-center gap-1">
                <span>{activeLiveRoom.coHost?.name}</span>
                <span className="text-[#FE2C55]">({pk ? pk.guestScore : 0} نقطة)</span>
              </div>

              {isBroadcasting && (
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    endCoHost();
                  }}
                  className="absolute top-3 left-3 px-2 py-1 bg-red-600/80 rounded-md text-[10px] font-bold text-white shadow-sm"
                >
                  إنهاء البث المشترك
                </button>
              )}
            </div>

            <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-transparent to-black/60 pointer-events-none" />
          </div>
        )}

        {/* Floating Heart Bursts from Tap */}
        {floatingHearts.map((h) => (
          <div
            key={h.id}
            style={{ left: h.x - 20, top: h.y - 20, color: h.color }}
            className="absolute pointer-events-none z-30 animate-in zoom-in fade-out-0 slide-out-to-top-16 duration-700"
          >
            <Heart className="w-10 h-10 fill-current drop-shadow-[0_0_12px_rgba(254,44,85,0.8)]" />
          </div>
        ))}
      </div>

      {/* Top Header Bar */}
      <div className="relative z-20 flex items-center justify-between px-3 pt-3 pb-2 bg-gradient-to-b from-black/80 to-transparent">
        {/* Host Identity Pill */}
        <div className="flex items-center gap-2 bg-black/50 backdrop-blur-md p-1 pr-1.5 pl-2 rounded-full border border-white/15">
          <div className="relative">
            <img
              src={activeLiveRoom.host.avatar}
              alt={activeLiveRoom.host.name}
              className="w-8 h-8 rounded-full object-cover border border-[#FE2C55]"
            />
            <span className="absolute -bottom-1 -right-1 px-1 py-0.2 bg-[#FE2C55] text-[8px] font-bold text-white rounded-full">
              LIVE
            </span>
          </div>

          <div className="text-right">
            <div className="flex items-center gap-1">
              <span className="text-xs font-bold text-white truncate max-w-[85px]">
                {activeLiveRoom.host.name}
              </span>
              {activeLiveRoom.host.isVerified && (
                <span className="text-[9px] text-[#00F2FE]">✓</span>
              )}
            </div>
            <span className="text-[9px] text-slate-300 font-mono">
              {(activeLiveRoom.host.followersCount / 1000).toFixed(0)}k متابع
            </span>
          </div>

          {!isBroadcasting && (
            <button
              onClick={() => toggleFollow(activeLiveRoom.host.id)}
              className={`p-1 rounded-full ml-1 text-white text-[10px] font-bold flex items-center justify-center transition-all ${
                activeLiveRoom.host.isFollowed ? 'bg-white/20' : 'bg-[#FE2C55] shadow-sm'
              }`}
            >
              {activeLiveRoom.host.isFollowed ? <Check className="w-3 h-3" /> : <Plus className="w-3 h-3" />}
            </button>
          )}
        </div>

        {/* Live Viewers & Diamonds Strip */}
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5 bg-black/40 backdrop-blur-md px-2.5 py-1 rounded-full border border-white/10 text-white text-[11px] font-mono">
            <Users className="w-3.5 h-3.5 text-emerald-400" />
            <span>{activeLiveRoom.viewersCount}</span>
          </div>

          {/* Close Room */}
          <button
            onClick={leaveLiveRoom}
            className="w-8 h-8 rounded-full bg-black/50 backdrop-blur-md border border-white/20 flex items-center justify-center text-white hover:bg-white/20"
            title="مغادرة البث"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Floating Gift Announcement Banner */}
      {activeGiftBanner && (
        <div key={activeGiftBanner.id} className="pointer-events-none absolute inset-x-0 top-[30%] z-40 flex justify-center px-4">
          <div className={`relative w-full max-w-sm overflow-hidden rounded-[30px] border border-white/35 bg-gradient-to-br ${activeGiftBanner.gift.bannerGradient} p-5 text-center text-white shadow-[0_0_70px_rgba(255,255,255,0.25)] ${({
            rose: 'animate-in slide-in-from-right fade-in duration-500',
            'finger-heart': 'animate-in zoom-in fade-in duration-500',
            coffee: 'animate-in slide-in-from-bottom fade-in duration-600',
            donut: 'animate-in zoom-in fade-in duration-700',
            perfume: 'animate-in slide-in-from-top fade-in duration-700',
            sunglasses: 'animate-in slide-in-from-left fade-in duration-600',
            'neon-heart': 'animate-in zoom-in fade-in duration-800',
            crown: 'animate-in slide-in-from-bottom zoom-in duration-800',
            trophy: 'animate-in zoom-in fade-in duration-900',
            car: 'animate-in slide-in-from-left zoom-in duration-700',
            motorcycle: 'animate-in slide-in-from-bottom fade-in duration-700',
            falcon: 'animate-in slide-in-from-top zoom-in duration-1000',
            yacht: 'animate-in slide-in-from-right zoom-in duration-900',
            castle: 'animate-in zoom-in fade-in duration-1000',
            dragon: 'animate-in slide-in-from-top zoom-in duration-1100',
            planet: 'animate-in zoom-in fade-in duration-1100',
            rocket: 'animate-in slide-in-from-bottom zoom-in duration-1200',
            phoenix: 'animate-in zoom-in fade-in duration-1200',
            lion: 'animate-in slide-in-from-left zoom-in duration-1200',
          } as const)[activeGiftBanner.gift.entranceEffect]}`}>
            <div className="absolute inset-0 bg-black/15" />
            <div className="relative">
              <div className="mb-2 flex items-center justify-center gap-2 text-[10px] font-black tracking-[0.22em] text-white/80">
                <Sparkles className="h-4 w-4 animate-spin" />
                {activeGiftBanner.gift.diamonds >= 9999 ? 'TOKFXE • COSMIC DROP' : activeGiftBanner.gift.diamonds >= 4999 ? 'TOKFXE • MYTHIC GIFT' : activeGiftBanner.gift.diamonds >= 999 ? 'TOKFXE • LEGENDARY' : activeGiftBanner.gift.diamonds >= 99 ? 'TOKFXE • PREMIUM GIFT' : 'TOKFXE • LIVE GIFT'}
                <Sparkles className="h-4 w-4 animate-spin" />
              </div>
              <div className={`mx-auto flex h-28 w-28 items-center justify-center rounded-full border border-white/35 bg-black/15 text-7xl shadow-[0_0_35px_rgba(255,255,255,0.3)] ${activeGiftBanner.gift.diamonds >= 9999 ? 'animate-ping' : activeGiftBanner.gift.diamonds >= 99 ? 'animate-pulse' : 'animate-bounce'}`}>
                {activeGiftBanner.gift.icon}
              </div>
              <p className="mt-3 text-sm font-black">{activeGiftBanner.senderName}</p>
              <p className="mt-1 text-base font-black">{activeGiftBanner.gift.nameAr}</p>
              <p className="mt-2 inline-flex items-center gap-1 rounded-full border border-white/30 bg-black/20 px-3 py-1 text-[10px] font-black">
                {activeGiftBanner.gift.diamonds.toLocaleString('ar-DZ')} عملة • وصلت لصاحب البث
              </p>
              <p className="mt-3 text-[9px] font-bold tracking-[0.18em] text-white/75">
                {activeGiftBanner.gift.diamonds >= 9999 ? '✦ ✧ ✦ GALACTIC ENTRANCE ✦ ✧ ✦' : activeGiftBanner.gift.diamonds >= 4999 ? '✦ MYTHIC ARRIVAL ✦' : activeGiftBanner.gift.diamonds >= 999 ? '✦ LEGENDARY ARRIVAL ✦' : '✦ A GIFT FOR THE LIVE ✦'}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Live Chat Stream (Bottom Left/Right Overlay) */}
      <div className="relative z-20 px-3 pb-2 flex flex-col justify-end max-h-[35vh]">
        <div className="space-y-2 overflow-y-auto no-scrollbar pr-1">
          {activeLiveComments.map((c) => (
            <div
              key={c.id}
              className="inline-flex items-center gap-2 bg-black/45 backdrop-blur-xs px-3 py-1.5 rounded-2xl border border-white/10 text-right max-w-[90%]"
            >
              <img
                src={c.userAvatar}
                alt=""
                className="w-6 h-6 rounded-full object-cover shrink-0"
              />
              <div className="text-xs leading-snug">
                <span className={`font-bold ml-1.5 ${c.isHost ? 'text-[#00F2FE]' : c.isGift ? 'text-amber-400' : 'text-slate-300'}`}>
                  {c.userName}:
                </span>
                <span className="text-white font-arabic">{c.text}</span>
              </div>
            </div>
          ))}
          <div ref={commentsEndRef} />
        </div>
      </div>

      {/* Bottom Interactive Toolbar */}
      <div className="relative z-30 p-3 bg-gradient-to-t from-black via-black/80 to-transparent flex items-center gap-2">
        {/* Comment Input */}
        <form onSubmit={handleSendChat} className="flex-1 flex items-center bg-white/10 border border-white/15 rounded-full px-3 py-2">
          <input
            type="text"
            value={chatText}
            onChange={(e) => setChatText(e.target.value)}
            placeholder="أرسل تعليقاً في البث..."
            className="flex-1 bg-transparent text-xs text-white placeholder-slate-400 focus:outline-none"
          />
          <button
            type="submit"
            disabled={!chatText.trim()}
            className="text-[#00F2FE] hover:text-white px-1 disabled:opacity-40"
          >
            <Send className="w-4 h-4 rotate-180" />
          </button>
        </form>

        {/* Co-Host Button (Host only) */}
        {isBroadcasting && (
          <button
            onClick={() => setIsInviteGuestDrawerOpen(true)}
            className="w-10 h-10 rounded-full bg-white/10 border border-white/20 flex items-center justify-center text-white hover:text-amber-400 active:scale-95"
            title="بث مشترك / تحدي PK"
          >
            <Swords className="w-5 h-5 text-amber-400" />
          </button>
        )}

        {/* Live music soundtrack controls (host only) */}
        {isBroadcasting && (
          <>
            <input ref={liveMusicInputRef} type="file" accept="audio/*,.mp3,.m4a,.wav,.aac,.ogg" onChange={(event) => void startLiveMusic(event)} className="hidden" />
            <button onClick={() => setIsLiveMusicLibraryOpen(true)} className="w-10 h-10 rounded-full border border-white/20 bg-white/10 flex items-center justify-center text-white active:scale-95" title="مكتبة الموسيقى"><Music2 className="w-4 h-4 text-cyan-200" /></button>
            <button
              onClick={() => isLiveMusicPlaying ? void stopLiveMusic() : liveMusicInputRef.current?.click()}
              className={`w-10 h-10 rounded-full border flex items-center justify-center text-white active:scale-95 ${isLiveMusicPlaying ? 'bg-[#FE2C55] border-[#FE2C55]' : 'bg-white/10 border-white/20'}`}
              title={isLiveMusicPlaying ? 'إيقاف موسيقى البث' : 'إضافة موسيقى من الهاتف إلى البث'}
            >
              <Music2 className="w-4 h-4 text-cyan-200" />
            </button>
          </>
        )}

        {/* Camera Flip Button (Host only) */}
        {isBroadcasting && (userCameraStream?.getVideoTracks().length ?? 0) > 0 && (
          <button
            onClick={() => void switchLiveCamera()}
            className="w-10 h-10 rounded-full bg-white/10 border border-white/20 flex items-center justify-center text-white active:scale-95"
            title="قلب الكاميرا"
          >
            <RefreshCw className="w-4 h-4 text-[#00F2FE]" />
          </button>
        )}

        {isBroadcasting && (
          <>
            <button onClick={() => setIsPollComposerOpen(true)} className="w-10 h-10 rounded-full bg-white/10 border border-white/20 flex items-center justify-center text-white active:scale-95" title="إنشاء تصويت">
              <BarChart3 className="w-4 h-4 text-amber-300" />
            </button>
            <button onClick={() => void toggleScreenShare()} className={`w-10 h-10 rounded-full border flex items-center justify-center text-white active:scale-95 ${screenShareStream ? 'bg-[#FE2C55] border-[#FE2C55]' : 'bg-white/10 border-white/20'}`} title={screenShareStream ? 'إيقاف مشاركة الشاشة' : 'مشاركة الشاشة'}>
              <MonitorUp className="w-4 h-4 text-cyan-300" />
            </button>
          </>
        )}

        {/* Gift Button */}
        <button
          onClick={() => setIsGiftDrawerOpen(true)}
          className="w-10 h-10 rounded-full bg-gradient-to-tr from-[#FE2C55] to-amber-500 border border-white/20 flex items-center justify-center text-white shadow-neon-glow active:scale-95"
          title="إرسال هدية"
        >
          <Gift className="w-5 h-5" />
        </button>

        {/* Heart / Like Button */}
        <button
          onClick={sendLiveHeart}
          className="w-10 h-10 rounded-full bg-white/10 border border-white/20 flex items-center justify-center text-[#FE2C55] active:scale-125 transition-transform"
          title="إعجاب"
        >
          <Heart className="w-5 h-5 fill-current" />
        </button>

        {/* Share Button */}
        <button
          onClick={handleCopyShare}
          className="w-10 h-10 rounded-full bg-white/10 border border-white/20 flex items-center justify-center text-slate-300 hover:text-white active:scale-95"
          title="مشاركة البث"
        >
          <Share2 className="w-4 h-4" />
        </button>
      </div>

      {isBroadcasting && isLiveMusicLibraryOpen && (
        <div className="absolute inset-0 z-[60] flex items-center justify-center bg-black/80 p-4" role="dialog" aria-modal="true" aria-label="مكتبة الموسيقى للبث">
          <div className="w-full max-w-sm overflow-hidden rounded-2xl border border-white/15 bg-[#101522] text-white">
            <div className="flex items-center justify-between border-b border-white/10 p-4"><div><h3 className="font-bold">مكتبة موسيقى Tok Fxe</h3><p className="mt-1 text-[10px] text-slate-400">أصوات التطبيق ومقاطع مفتوحة الترخيص</p></div><button onClick={() => setIsLiveMusicLibraryOpen(false)}><X className="h-5 w-5" /></button></div>
            <div className="max-h-[55vh] space-y-3 overflow-y-auto p-3">
              <form onSubmit={(event) => { event.preventDefault(); void searchLiveOpenMusic(); }} className="flex gap-2">
                <input value={openMusicQuery} onChange={(event) => setOpenMusicQuery(event.target.value)} maxLength={100} placeholder="ابحث عن موسيقى مفتوحة الترخيص..." className="min-w-0 flex-1 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs outline-none" />
                <button type="submit" disabled={isOpenMusicSearching} className="rounded-xl bg-cyan-500 px-3 text-xs font-bold text-slate-950 disabled:opacity-50">{isOpenMusicSearching ? 'بحث...' : 'بحث'}</button>
              </form>
              {openMusicError && <p role="status" className="text-[10px] leading-5 text-amber-300">{openMusicError}</p>}
              {openMusicResults.map((track) => <button key={track.id} onClick={() => void startLiveMusicFromLibrary(track.audioUrl, track.title, `${track.attribution} · ${track.license} · ${track.licenseUrl}`)} className="w-full rounded-xl bg-white/5 p-3 text-right">
                <span className="flex items-center gap-3"><Music2 className="h-5 w-5 shrink-0 text-cyan-300" /><span className="min-w-0 flex-1"><span className="block truncate text-xs font-bold">{track.title}</span><span className="block truncate text-[10px] text-slate-400">{track.artist} · {track.license}</span></span><Play className="h-4 w-4" /></span>
                <span className="mt-2 block text-[9px] leading-4 text-slate-400">يجب مراجعة صفحة المصدر والترخيص قبل الاستخدام التجاري.</span>
              </button>)}
              <div className="border-t border-white/10 pt-3">
                <p className="mb-2 text-[10px] font-bold text-slate-300">أصوات منشورة داخل Tok Fxe</p>
                {videos.filter((item) => Boolean(item.musicUrl)).map((item) => <button key={item.id} onClick={() => void startLiveMusicFromLibrary(item.musicUrl || '', item.musicTitle, item.musicAttribution || '')} className="mb-2 flex w-full items-center gap-3 rounded-xl bg-white/5 p-3 text-right"><Music2 className="h-5 w-5 shrink-0 text-cyan-300" /><span className="min-w-0 flex-1"><span className="block truncate text-xs font-bold">{item.musicTitle}</span><span className="block truncate text-[10px] text-slate-400">{item.musicAuthor || item.creator.name}</span></span><Play className="h-4 w-4" /></button>)}
                {videos.every((item) => !item.musicUrl) && <p className="py-2 text-center text-[10px] text-slate-500">لا توجد أصوات منشورة بعد.</p>}
              </div>
            </div>
          </div>
        </div>
      )}

      {isBroadcasting && isLiveMusicPlaying && (
        <div className="absolute bottom-20 left-3 right-3 z-40 flex items-center gap-3 rounded-2xl border border-cyan-300/20 bg-[#0b1220]/90 px-3 py-2 text-white backdrop-blur-xl">
          <Music2 className="h-4 w-4 shrink-0 text-cyan-300" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[11px] font-bold">{liveMusicTitle}</p>
            {liveMusicCredit && <p className="mt-1 line-clamp-2 text-[9px] text-slate-300">{liveMusicCredit}</p>}
            <input aria-label="مستوى صوت الموسيقى" type="range" min="0" max="1" step="0.05" value={liveMusicVolume} onChange={(event) => setLiveMusicVolume(Number(event.target.value))} className="mt-1 w-full accent-cyan-400" />
          </div>
          <button onClick={() => void stopLiveMusic()} className="rounded-lg bg-white/10 px-2 py-1 text-[10px]">إيقاف</button>
        </div>
      )}

      {activePoll && (
        <div className="absolute z-40 top-24 left-4 right-4 rounded-2xl border border-white/20 bg-[#101522]/95 p-4 text-white shadow-2xl">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-black text-amber-300">تصويت مباشر</span>
            {isBroadcasting && <button onClick={() => { void publishPollEvent({ type: 'poll-ended', pollId: activePoll.id }); setActivePoll(null); }} className="text-xs text-slate-300">إنهاء</button>}
          </div>
          <p className="mb-3 text-sm font-bold">{activePoll.question}</p>
          <div className="space-y-2">
            {activePoll.options.map((option, index) => {
              const total = activePoll.votes.reduce((sum, value) => sum + value, 0);
              const percent = total ? Math.round((activePoll.votes[index] / total) * 100) : 0;
              return <button key={`${activePoll.id}-${index}`} disabled={isBroadcasting || !currentUser?.uid || activePoll.voterIds.includes(currentUser.uid)} onClick={() => void voteInPoll(index)} className="relative w-full overflow-hidden rounded-xl border border-white/15 bg-white/10 px-3 py-2 text-right text-xs disabled:opacity-90">
                <span className="absolute inset-y-0 right-0 bg-cyan-500/25" style={{ width: `${percent}%` }} />
                <span className="relative flex justify-between"><span>{option}</span><span>{activePoll.votes[index]} ({percent}%)</span></span>
              </button>;
            })}
          </div>
          <p className="mt-2 text-[9px] text-slate-400">يمكن لكل مشاهد التصويت مرة واحدة في هذا التصويت.</p>
        </div>
      )}
      {isPollComposerOpen && isBroadcasting && (
        <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-sm rounded-2xl border border-white/15 bg-[#101522] p-4 text-white">
            <div className="mb-3 flex items-center justify-between"><h3 className="font-bold">إنشاء تصويت مباشر</h3><button onClick={() => setIsPollComposerOpen(false)}><X className="h-5 w-5" /></button></div>
            <input value={pollQuestion} onChange={(event) => setPollQuestion(event.target.value)} placeholder="اكتب سؤال التصويت" maxLength={120} className="mb-3 w-full rounded-xl bg-white/10 p-3 text-sm outline-none" />
            {pollOptions.map((option, index) => <input key={index} value={option} onChange={(event) => setPollOptions((items) => items.map((item, i) => i === index ? event.target.value : item))} placeholder={`الخيار ${index + 1}`} maxLength={60} className="mb-2 w-full rounded-xl bg-white/10 p-3 text-sm outline-none" />)}
            {pollOptions.length < 4 && <button onClick={() => setPollOptions((items) => [...items, ''])} className="mb-3 text-xs text-cyan-300">+ إضافة خيار</button>}
            <button onClick={() => void startPoll()} className="w-full rounded-xl bg-[#FE2C55] p-3 text-sm font-bold">بدء التصويت</button>
          </div>
        </div>
      )}

      {/* Drawers & Modals */}
      <GiftDrawer />
      <InviteCoHostDrawer />
      <EndStreamModal />
    </div>
  );
};
