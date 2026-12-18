import React, { useRef, useEffect, useState } from 'react';
import {
  X,
  Users,
  Heart,
  Gift,
  Share2,
  Send,
  RefreshCw,
  Plus,
  Check,
  Sparkles,
  BarChart3,
  MonitorUp,
  MonitorOff,
  Mic,
  MicOff,
  Video,
  VideoOff,
  Pin,
  Ban,
  Flag,
  UserPlus,
  UserCheck,
  SlidersHorizontal,
  WifiOff,
  Gem,
  Gamepad2,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { GiftDrawer } from './GiftDrawer';
import { InviteCoHostDrawer } from './InviteCoHostDrawer';
import { EndStreamModal } from './EndStreamModal';
import { LiveKitStage } from './LiveKitStage';
import { LivePollOverlay } from './LivePollOverlay';
import { LiveViewersDrawer } from './LiveViewersDrawer';

interface FloatingHeartItem {
  id: number;
  x: number;
  y: number;
  color: string;
}

const GIFT_ANIMATION_BY_ID: Record<string, string> = {
  'gift-rose': 'gift-anim-rose',
  'gift-neon-heart': 'gift-anim-neon-heart',
  'gift-crown': 'gift-anim-crown',
  'gift-car': 'gift-anim-car',
  'gift-falcon': 'gift-anim-falcon',
  'gift-rocket': 'gift-anim-rocket',
};

const PLAY_MODE_LABELS: Record<string, string> = {
  pk: 'تحدي PK ⚔️',
  quiz: 'أسئلة الجمهور 🎯',
  challenge: 'تحدي مباشر 🔥',
};

export const LiveRoomView: React.FC = () => {
  const {
    activeLiveRoom,
    leaveLiveRoom,
    isBroadcasting,
    userCameraStream,
    liveKitRoom,
    liveConnectionState,
    isScreenSharing,
    isLiveMicMuted,
    isLiveCameraOff,
    switchLiveCamera,
    toggleLiveMic,
    toggleLiveCamera,
    toggleScreenShare,
    activeLiveComments,
    pinnedLiveComment,
    liveGuests,
    activeGiftBanner,
    sendLiveComment,
    sendLiveHeart,
    pinCommentInLive,
    requestGuestSlot,
    acceptGuestSlot,
    removeGuestSlot,
    banUserInLive,
    reportTargetInLive,
    updateLiveSettingsInRoom,
    setIsGiftDrawerOpen,
    setIsInviteGuestDrawerOpen,
    showToast,
    toggleFollow,
    currentUser,
  } = useApp();

  const commentsEndRef = useRef<HTMLDivElement>(null);

  const [chatText, setChatText] = useState('');
  const [floatingHearts, setFloatingHearts] = useState<FloatingHeartItem[]>([]);
  const [isPollModalOpen, setIsPollModalOpen] = useState(false);
  const [isViewersDrawerOpen, setIsViewersDrawerOpen] = useState(false);
  const [isHostSettingsOpen, setIsHostSettingsOpen] = useState(false);
  const [selectedCommentId, setSelectedCommentId] = useState<string | null>(null);
  const [areLiveControlsVisible, setAreLiveControlsVisible] = useState(true);
  const [controlsActivity, setControlsActivity] = useState(0);

  const supportsScreenShare =
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices) &&
    typeof navigator.mediaDevices.getDisplayMedia === 'function';

  // Auto-scroll comments to bottom
  useEffect(() => {
    commentsEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeLiveComments]);

  // Hide the host overlays immediately when broadcasting starts.
  // Viewers keep the normal controls visible when they enter a live room.
  useEffect(() => {
    if (!activeLiveRoom) return;
    setAreLiveControlsVisible(!isBroadcasting);
  }, [activeLiveRoom?.id, isBroadcasting]);

  // While controls are visible, hide them after inactivity. Interactions reset
  // this timer without forcing the controls to become visible again.
  useEffect(() => {
    if (
      !activeLiveRoom ||
      !areLiveControlsVisible ||
      isPollModalOpen ||
      isViewersDrawerOpen ||
      isHostSettingsOpen
    ) return;

    const hideTimer = window.setTimeout(() => {
      setAreLiveControlsVisible(false);
    }, 4500);

    return () => window.clearTimeout(hideTimer);
  }, [
    activeLiveRoom?.id,
    areLiveControlsVisible,
    controlsActivity,
    isPollModalOpen,
    isViewersDrawerOpen,
    isHostSettingsOpen,
  ]);

  const revealLiveControls = () => {
    setControlsActivity((activity) => activity + 1);
  };

  if (!activeLiveRoom) return null;

  const settings = activeLiveRoom.settings;
  const commentsAllowed = settings?.allowComments !== false;
  const giftsAllowed = settings?.allowGifts !== false;
  const pollsAllowed = settings?.allowPolls !== false;
  const guestRequestsAllowed = settings?.allowGuestRequests !== false;
  const screenShareAllowed = settings?.allowScreenShare !== false;
  const playTogetherLabel =
    settings?.playTogetherMode && settings.playTogetherMode !== 'none'
      ? PLAY_MODE_LABELS[settings.playTogetherMode]
      : null;

  const myGuestEntry = currentUser?.uid
    ? liveGuests.find((g) => g.uid === currentUser.uid)
    : undefined;
  const pendingRequestsCount = liveGuests.filter(
    (g) => g.status === 'pending' && g.direction === 'request',
  ).length;
  const amAcceptedGuest = myGuestEntry?.status === 'accepted';
  const amPublishing = isBroadcasting || amAcceptedGuest;

  const handleSendChat = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatText.trim()) return;
    void sendLiveComment(chatText);
    setChatText('');
  };

  const handleScreenTap = (e: React.MouseEvent<HTMLDivElement>) => {
    setSelectedCommentId(null);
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

  const handleCopyShare = async () => {
    const shareUrl = activeLiveRoom.streamUid
      ? `${window.location.origin}/?live=${encodeURIComponent(activeLiveRoom.streamUid)}`
      : window.location.href;
    try {
      if (navigator.share) {
        await navigator.share({
          title: activeLiveRoom.title,
          text: `شاهد بث ${activeLiveRoom.host.name} المباشر الآن على Tok Fxe`,
          url: shareUrl,
        });
      } else if (navigator.clipboard) {
        await navigator.clipboard.writeText(shareUrl);
      }
      showToast('تم نسخ رابط البث المباشر 🔗');
    } catch {
      showToast('تعذر مشاركة الرابط.');
    }
  };

  const giftAnimClass =
    (activeGiftBanner && GIFT_ANIMATION_BY_ID[activeGiftBanner.gift.id]) ||
    'animate-in slide-in-from-left duration-300';

  return (
    <div
      dir="rtl"
      onPointerDown={revealLiveControls}
      className="fixed inset-0 z-50 bg-[#07090E] select-none flex flex-col justify-between overflow-hidden w-full h-full"
    >
      {/* Live Video / Audio Stage */}
      <div
        className="absolute inset-0 z-0 overflow-hidden cursor-pointer"
        onClick={handleScreenTap}
      >
        {liveKitRoom ? (
          <LiveKitStage
            room={liveKitRoom}
            hostUid={activeLiveRoom.host.id}
            localStream={userCameraStream}
            isLocalHost={isBroadcasting}
            coHostName={activeLiveRoom.coHost?.name}
          />
        ) : (
          <div className="absolute inset-0 flex items-center justify-center bg-black text-slate-400 text-sm">
            جارِ الاتصال بالبث المباشر...
          </div>
        )}

        <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-transparent to-black/75 pointer-events-none" />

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

      {/* Reconnection Banner */}
      {liveConnectionState === 'reconnecting' && (
        <div className="relative z-40 mx-auto mt-2 flex items-center gap-2 rounded-full bg-amber-500/90 px-4 py-1 text-xs font-extrabold text-slate-950 shadow-lg">
          <WifiOff className="w-3.5 h-3.5 animate-pulse" />
          <span>انقطع الاتصال... جارِ إعادة الاتصال بالبث</span>
        </div>
      )}

      {/* Top Header Bar */}
      <div
        aria-hidden={!areLiveControlsVisible}
        className={`relative z-20 flex flex-col gap-1.5 px-3 pt-3 pb-1 bg-gradient-to-b from-black/80 to-transparent transition-all duration-500 ${
          areLiveControlsVisible ? 'translate-y-0 opacity-100' : '-translate-y-4 opacity-0 pointer-events-none'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          {/* Host Identity Pill */}
          <div className="flex items-center gap-2 bg-black/55 backdrop-blur-md p-1 pr-1.5 pl-2 rounded-full border border-white/15">
            <div className="relative">
              <img
                src={activeLiveRoom.host.avatar}
                alt={activeLiveRoom.host.name}
                className="w-8 h-8 rounded-full object-cover border border-[#FE2C55]"
              />
              <span className="absolute -bottom-1 -right-1 px-1 bg-[#FE2C55] text-[8px] font-bold text-white rounded-full">
                LIVE
              </span>
            </div>

            <div className="text-right">
              <div className="flex items-center gap-1">
                <span className="text-xs font-bold text-white truncate max-w-[90px]">
                  {activeLiveRoom.host.name}
                </span>
                {activeLiveRoom.host.isVerified && (
                  <span className="text-[9px] text-[#00F2FE]">✓</span>
                )}
              </div>
              <div className="flex items-center gap-2 text-[9px] text-slate-300 font-mono">
                <span className="inline-flex items-center gap-0.5 text-amber-300">
                  <Gem className="w-2.5 h-2.5" />
                  {activeLiveRoom.diamondsCount}
                </span>
                <span>•</span>
                <span>{activeLiveRoom.likesCount} ❤️</span>
              </div>
            </div>

            {!isBroadcasting && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  toggleFollow(activeLiveRoom.host.id);
                }}
                className={`p-1 rounded-full mr-1 text-white text-[10px] font-bold flex items-center justify-center transition-all ${
                  activeLiveRoom.host.isFollowed ? 'bg-white/20' : 'bg-[#FE2C55] shadow-sm'
                }`}
              >
                {activeLiveRoom.host.isFollowed ? <Check className="w-3 h-3" /> : <Plus className="w-3 h-3" />}
              </button>
            )}
          </div>

          {/* Viewers Count Button & Close Room */}
          <div className="flex items-center gap-1.5">
            {!isBroadcasting && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  void reportTargetInLive({
                    targetUid: activeLiveRoom.host.id,
                    reason: 'بلاغ على محتوى البث المباشر',
                  });
                }}
                className="w-8 h-8 rounded-full bg-black/50 backdrop-blur-md border border-white/15 flex items-center justify-center text-slate-300 hover:text-amber-300"
                title="الإبلاغ عن البث"
              >
                <Flag className="w-3.5 h-3.5" />
              </button>
            )}

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setIsViewersDrawerOpen(true);
              }}
              className="flex items-center gap-1.5 bg-black/55 backdrop-blur-md px-2.5 py-1.5 rounded-full border border-white/15 text-white text-[11px] font-mono hover:border-emerald-400/50"
              title="عرض قائمة المشاهدين"
            >
              <Users className="w-3.5 h-3.5 text-emerald-400" />
              <span>{activeLiveRoom.viewersCount}</span>
            </button>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                void leaveLiveRoom();
              }}
              className="w-8 h-8 rounded-full bg-black/55 backdrop-blur-md border border-white/20 flex items-center justify-center text-white hover:bg-white/20"
              title="مغادرة البث"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Stream Metadata Chips */}
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="rounded-full bg-black/45 px-2.5 py-0.5 text-[10px] font-bold text-slate-200 border border-white/10">
            {activeLiveRoom.category}
          </span>
          {playTogetherLabel && (
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 border border-amber-400/35 px-2.5 py-0.5 text-[10px] font-bold text-amber-200">
              <Gamepad2 className="w-3 h-3" />
              {playTogetherLabel}
            </span>
          )}
          {isScreenSharing && (
            <span className="rounded-full bg-violet-500/30 border border-violet-400/40 px-2.5 py-0.5 text-[10px] font-bold text-violet-100">
              تشارك شاشتك الآن
            </span>
          )}
          {amAcceptedGuest && !isBroadcasting && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                if (currentUser?.uid) void removeGuestSlot(currentUser.uid);
              }}
              className="rounded-full bg-rose-500/25 border border-rose-400/40 px-2.5 py-0.5 text-[10px] font-bold text-rose-100"
            >
              أنت ضيف على البث • مغادرة المنصة
            </button>
          )}
        </div>
      </div>

      {/* Viewer Host-Invite Banner */}
      {!isBroadcasting && myGuestEntry?.status === 'pending' && myGuestEntry.direction === 'invite' && (
        <div
          onClick={(e) => e.stopPropagation()}
          className={`relative z-30 mx-3 my-1 rounded-2xl border border-emerald-400/40 bg-emerald-950/85 backdrop-blur-xl p-3 flex items-center justify-between gap-2 shadow-xl transition-all duration-500 ${
            areLiveControlsVisible ? 'opacity-100' : 'opacity-0 pointer-events-none'
          }`}
        >
          <div className="text-right">
            <p className="text-xs font-extrabold text-white">دعاك المضيف للانضمام كضيف! 🎙️</p>
            <p className="text-[10px] text-emerald-200">سيتم تفعيل الكاميرا والميكروفون عند القبول.</p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => currentUser?.uid && void acceptGuestSlot(currentUser.uid)}
              className="px-3 py-1.5 rounded-full bg-emerald-500 text-slate-950 text-[11px] font-extrabold flex items-center gap-1"
            >
              <UserCheck className="w-3.5 h-3.5" />
              قبول
            </button>
            <button
              type="button"
              onClick={() => currentUser?.uid && void removeGuestSlot(currentUser.uid)}
              className="px-2.5 py-1.5 rounded-full bg-white/15 text-white text-[11px] font-bold"
            >
              رفض
            </button>
          </div>
        </div>
      )}

      {/* Live Poll Overlay + Host Poll Creator Modal */}
      {pollsAllowed && (
        <div
          aria-hidden={!areLiveControlsVisible && !isPollModalOpen}
          className={`transition-opacity duration-500 ${
            areLiveControlsVisible || isPollModalOpen ? 'opacity-100' : 'opacity-0 pointer-events-none'
          }`}
        >
          <LivePollOverlay
            isCreatorModalOpen={isPollModalOpen}
            onCloseCreatorModal={() => setIsPollModalOpen(false)}
          />
        </div>
      )}

      {/* Distinct Gift Entrance Banner */}
      {activeGiftBanner && (
        <div
          key={`${activeGiftBanner.gift.id}_${activeGiftBanner.senderName}`}
          className={`relative z-30 mx-4 my-2 pointer-events-none ${giftAnimClass}`}
        >
          <div
            className={`p-3 rounded-2xl bg-gradient-to-r ${activeGiftBanner.gift.bannerGradient} text-white flex items-center justify-between shadow-neon-glow border border-white/35`}
          >
            <div className="flex items-center gap-2.5">
              <span className="text-4xl drop-shadow-lg">{activeGiftBanner.gift.icon}</span>
              <div>
                <span className="text-xs font-black block">{activeGiftBanner.senderName}</span>
                <span className="text-[11px] text-white/95 font-bold">
                  أرسل {activeGiftBanner.gift.nameAr}
                  {activeGiftBanner.quantity && activeGiftBanner.quantity > 1
                    ? ` × ${activeGiftBanner.quantity}`
                    : ''}{' '}
                  ({activeGiftBanner.gift.diamonds} ماسة)
                </span>
              </div>
            </div>
            <Sparkles className="w-5 h-5 text-yellow-200 animate-spin" />
          </div>
        </div>
      )}

      {/* Bottom Interactive Area: Pinned Comment + Chat + Host Quick Settings + Toolbar */}
      <div
        aria-hidden={!areLiveControlsVisible}
        className={`relative z-20 mt-auto flex flex-col transition-all duration-500 ${
          areLiveControlsVisible ? 'translate-y-0 opacity-100' : 'translate-y-5 opacity-0 pointer-events-none'
        }`}
      >
        {/* Pinned Comment */}
        {pinnedLiveComment && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="mx-3 mb-2 flex items-center justify-between gap-2 rounded-2xl border border-amber-400/35 bg-amber-950/75 backdrop-blur-md px-3 py-2 text-xs"
          >
            <div className="flex items-center gap-2 min-w-0">
              <Pin className="w-3.5 h-3.5 text-amber-300 shrink-0" />
              <div className="min-w-0 truncate">
                <span className="font-extrabold text-amber-300 ml-1">{pinnedLiveComment.userName}:</span>
                <span className="text-white">{pinnedLiveComment.text}</span>
              </div>
            </div>
            {isBroadcasting && (
              <button
                type="button"
                onClick={() => void pinCommentInLive(pinnedLiveComment.id)}
                className="text-[10px] font-bold text-amber-200 hover:underline shrink-0"
              >
                إلغاء التثبيت
              </button>
            )}
          </div>
        )}

        {/* Live Comments Feed */}
        <div
          onClick={(e) => e.stopPropagation()}
          className="px-3 pb-2 flex flex-col justify-end max-h-[30vh]"
        >
          <div className="space-y-1.5 overflow-y-auto no-scrollbar pr-1">
            {activeLiveComments.map((c) => {
              const isSelected = selectedCommentId === c.id;
              const canModerateTarget = c.userId && c.userId !== currentUser?.uid;
              return (
                <div key={c.id} className="flex flex-col items-start">
                  <button
                    type="button"
                    onClick={() => setSelectedCommentId((prev) => (prev === c.id ? null : c.id))}
                    className={`inline-flex items-center gap-2 bg-black/50 backdrop-blur-xs px-3 py-1.5 rounded-2xl border text-right max-w-[92%] transition-colors ${
                      c.isPinned
                        ? 'border-amber-400/60'
                        : c.isGift
                          ? 'border-pink-400/40 bg-pink-950/40'
                          : 'border-white/10'
                    }`}
                  >
                    <img
                      src={c.userAvatar}
                      alt=""
                      className="w-6 h-6 rounded-full object-cover shrink-0"
                    />
                    <div className="text-xs leading-snug">
                      <span
                        className={`font-bold ml-1.5 ${
                          c.isHost
                            ? 'text-[#00F2FE]'
                            : c.isGift
                              ? 'text-amber-300'
                              : 'text-slate-300'
                        }`}
                      >
                        {c.isHost && '👑 '}
                        {c.userName}:
                      </span>
                      <span className="text-white font-arabic">{c.text}</span>
                    </div>
                  </button>

                  {isSelected && (
                    <div className="mt-1 mr-2 flex items-center gap-1.5 rounded-xl bg-[#0E1424]/95 border border-white/15 px-2 py-1 text-[10px] font-bold shadow-lg">
                      {isBroadcasting && (
                        <button
                          type="button"
                          onClick={() => {
                            void pinCommentInLive(c.id);
                            setSelectedCommentId(null);
                          }}
                          className="flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-500/20 text-amber-200"
                        >
                          <Pin className="w-3 h-3" />
                          {c.isPinned ? 'إلغاء التثبيت' : 'تثبيت'}
                        </button>
                      )}
                      {isBroadcasting && canModerateTarget && !c.isHost && (
                        <button
                          type="button"
                          onClick={() => {
                            void banUserInLive(c.userId, 'تعليق مخالف لقواعد البث');
                            setSelectedCommentId(null);
                          }}
                          className="flex items-center gap-1 px-2 py-1 rounded-lg bg-rose-500/20 text-rose-200"
                        >
                          <Ban className="w-3 h-3" />
                          حظر
                        </button>
                      )}
                      {canModerateTarget && (
                        <button
                          type="button"
                          onClick={() => {
                            const numericCommentId = /^\d+$/.test(c.id) ? Number(c.id) : undefined;
                            void reportTargetInLive({
                              targetUid: c.userId,
                              commentId: numericCommentId,
                              reason: 'تعليق مسيء في البث المباشر',
                              details: c.text.slice(0, 120),
                            });
                            setSelectedCommentId(null);
                          }}
                          className="flex items-center gap-1 px-2 py-1 rounded-lg bg-white/10 text-slate-200"
                        >
                          <Flag className="w-3 h-3" />
                          إبلاغ
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
            <div ref={commentsEndRef} />
          </div>
        </div>

        {/* Host In-Stream Quick Moderation Settings Popover */}
        {isBroadcasting && isHostSettingsOpen && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="mx-3 mb-2 rounded-2xl border border-white/15 bg-[#0E1424]/95 backdrop-blur-xl p-3.5 text-xs space-y-2.5 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-2 font-extrabold text-white">
              <span>إعدادات البث المباشرة</span>
              <button type="button" onClick={() => setIsHostSettingsOpen(false)} className="text-[#00F2FE]">
                إغلاق
              </button>
            </div>
            <label className="flex items-center justify-between">
              <span>السماح بالتعليقات</span>
              <input
                type="checkbox"
                checked={commentsAllowed}
                onChange={(e) => void updateLiveSettingsInRoom({ allowComments: e.target.checked })}
                className="w-4 h-4 accent-[#00F2FE]"
              />
            </label>
            <label className="flex items-center justify-between">
              <span>السماح بالهدايا</span>
              <input
                type="checkbox"
                checked={giftsAllowed}
                onChange={(e) => void updateLiveSettingsInRoom({ allowGifts: e.target.checked })}
                className="w-4 h-4 accent-[#00F2FE]"
              />
            </label>
            <label className="flex items-center justify-between">
              <span>السماح بطلبات الضيوف</span>
              <input
                type="checkbox"
                checked={guestRequestsAllowed}
                onChange={(e) => void updateLiveSettingsInRoom({ allowGuestRequests: e.target.checked })}
                className="w-4 h-4 accent-[#00F2FE]"
              />
            </label>
            <label className="flex items-center justify-between">
              <span>السماح بالتصويت المباشر</span>
              <input
                type="checkbox"
                checked={pollsAllowed}
                onChange={(e) => void updateLiveSettingsInRoom({ allowPolls: e.target.checked })}
                className="w-4 h-4 accent-[#00F2FE]"
              />
            </label>
          </div>
        )}

        {/* Bottom Interactive Toolbar */}
        <div
          onClick={(e) => e.stopPropagation()}
          className="p-3 bg-gradient-to-t from-black via-black/85 to-transparent flex items-center gap-1.5 overflow-x-auto no-scrollbar"
        >
          {/* Comment Input */}
          <form
            onSubmit={handleSendChat}
            className="min-w-[140px] flex-1 flex items-center bg-white/10 border border-white/15 rounded-full px-3 py-2"
          >
            <input
              type="text"
              value={chatText}
              onChange={(e) => setChatText(e.target.value)}
              disabled={!commentsAllowed && !isBroadcasting}
              placeholder={
                commentsAllowed || isBroadcasting
                  ? 'أرسل تعليقاً...'
                  : 'التعليقات متوقفة من المضيف'
              }
              className="flex-1 bg-transparent text-xs text-white placeholder-slate-400 focus:outline-none disabled:opacity-50"
            />
            <button
              type="submit"
              disabled={!chatText.trim() || (!commentsAllowed && !isBroadcasting)}
              className="text-[#00F2FE] hover:text-white px-1 disabled:opacity-40"
            >
              <Send className="w-4 h-4 rotate-180" />
            </button>
          </form>

          {/* Publisher Controls (Host & Accepted Guest): Mic, Camera, Flip */}
          {amPublishing && (
            <>
              <button
                type="button"
                onClick={() => void toggleLiveMic()}
                className={`w-9 h-9 shrink-0 rounded-full border flex items-center justify-center ${
                  isLiveMicMuted
                    ? 'bg-rose-500/30 border-rose-400 text-rose-200'
                    : 'bg-white/10 border-white/20 text-white'
                }`}
                title={isLiveMicMuted ? 'تشغيل الميكروفون' : 'كتم الميكروفون'}
              >
                {isLiveMicMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              </button>

              {(userCameraStream?.getVideoTracks().length ?? 0) > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() => void toggleLiveCamera()}
                    className={`w-9 h-9 shrink-0 rounded-full border flex items-center justify-center ${
                      isLiveCameraOff
                        ? 'bg-rose-500/30 border-rose-400 text-rose-200'
                        : 'bg-white/10 border-white/20 text-white'
                    }`}
                    title={isLiveCameraOff ? 'تشغيل الكاميرا' : 'إيقاف الكاميرا'}
                  >
                    {isLiveCameraOff ? <VideoOff className="w-4 h-4" /> : <Video className="w-4 h-4" />}
                  </button>

                  <button
                    type="button"
                    onClick={() => void switchLiveCamera()}
                    className="w-9 h-9 shrink-0 rounded-full bg-white/10 border border-white/20 flex items-center justify-center text-[#00F2FE] active:scale-95"
                    title="قلب الكاميرا"
                  >
                    <RefreshCw className="w-4 h-4" />
                  </button>
                </>
              )}
            </>
          )}

          {/* Host Controls: Screen Share, Poll, Guests, Settings */}
          {isBroadcasting && (
            <>
              {supportsScreenShare && screenShareAllowed && (
                <button
                  type="button"
                  onClick={() => void toggleScreenShare()}
                  className={`w-9 h-9 shrink-0 rounded-full border flex items-center justify-center ${
                    isScreenSharing
                      ? 'bg-violet-500 border-violet-300 text-white'
                      : 'bg-white/10 border-white/20 text-white'
                  }`}
                  title={isScreenSharing ? 'إيقاف مشاركة الشاشة' : 'مشاركة الشاشة'}
                >
                  {isScreenSharing ? <MonitorOff className="w-4 h-4" /> : <MonitorUp className="w-4 h-4" />}
                </button>
              )}

              {pollsAllowed && (
                <button
                  type="button"
                  onClick={() => setIsPollModalOpen(true)}
                  className="w-9 h-9 shrink-0 rounded-full bg-white/10 border border-white/20 flex items-center justify-center text-cyan-300 active:scale-95"
                  title="إنشاء تصويت مباشر"
                >
                  <BarChart3 className="w-4 h-4" />
                </button>
              )}

              <button
                type="button"
                onClick={() => setIsInviteGuestDrawerOpen(true)}
                className="relative w-9 h-9 shrink-0 rounded-full bg-white/10 border border-white/20 flex items-center justify-center text-amber-300 active:scale-95"
                title="إدارة الضيوف"
              >
                <Users className="w-4 h-4" />
                {pendingRequestsCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-[#FE2C55] text-[9px] font-black text-white flex items-center justify-center">
                    {pendingRequestsCount}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => setIsHostSettingsOpen((v) => !v)}
                className="w-9 h-9 shrink-0 rounded-full bg-white/10 border border-white/20 flex items-center justify-center text-slate-200 active:scale-95"
                title="إعدادات البث"
              >
                <SlidersHorizontal className="w-4 h-4" />
              </button>
            </>
          )}

          {/* Viewer: Request to Join as Guest */}
          {!isBroadcasting && !amAcceptedGuest && guestRequestsAllowed && (
            <button
              type="button"
              onClick={() => void requestGuestSlot()}
              disabled={myGuestEntry?.status === 'pending'}
              className="w-9 h-9 shrink-0 rounded-full bg-white/10 border border-white/20 flex items-center justify-center text-amber-300 disabled:opacity-50"
              title="طلب الانضمام كضيف"
            >
              <UserPlus className="w-4 h-4" />
            </button>
          )}

          {/* Gift Button */}
          {giftsAllowed && (
            <button
              type="button"
              onClick={() => setIsGiftDrawerOpen(true)}
              className="w-9 h-9 shrink-0 rounded-full bg-gradient-to-tr from-[#FE2C55] to-amber-500 border border-white/20 flex items-center justify-center text-white shadow-neon-glow active:scale-95"
              title="إرسال هدية"
            >
              <Gift className="w-4 h-4" />
            </button>
          )}

          {/* Heart / Like Button */}
          <button
            type="button"
            onClick={sendLiveHeart}
            className="w-9 h-9 shrink-0 rounded-full bg-white/10 border border-white/20 flex items-center justify-center text-[#FE2C55] active:scale-125 transition-transform"
            title="إعجاب"
          >
            <Heart className="w-4 h-4 fill-current" />
          </button>

          {/* Share Button */}
          <button
            type="button"
            onClick={() => void handleCopyShare()}
            className="w-9 h-9 shrink-0 rounded-full bg-white/10 border border-white/20 flex items-center justify-center text-slate-300 hover:text-white active:scale-95"
            title="مشاركة البث"
          >
            <Share2 className="w-4 h-4" />
          </button>
        </div>
      </div>

      {!areLiveControlsVisible && (
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            revealLiveControls();
          }}
          className="fixed bottom-5 left-1/2 z-40 -translate-x-1/2 rounded-full border border-white/20 bg-black/65 px-3 py-2 text-[11px] font-bold text-white shadow-lg backdrop-blur-md"
          aria-label="إظهار أدوات البث"
        >
          إظهار أدوات البث
        </button>
      )}

      {/* Drawers & Modals */}
      <LiveViewersDrawer
        isOpen={isViewersDrawerOpen}
        onClose={() => setIsViewersDrawerOpen(false)}
      />
      <GiftDrawer />
      <InviteCoHostDrawer />
      <EndStreamModal />
    </div>
  );
};
