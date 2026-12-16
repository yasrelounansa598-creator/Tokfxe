import React, { useState } from 'react';
import { Radio, Search, Tv, ChevronUp, ChevronDown, Flame, Play, Users } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { VideoCard } from './VideoCard';
import { CommentDrawer } from './CommentDrawer';
import { ShareDrawer } from './ShareDrawer';
import { SoundDrawer } from './SoundDrawer';
import { FeedSubTab } from '../../types';
import { TokFxeLogo } from '../Common/TokFxeLogo';
import { BrandIdentityModal } from '../Common/BrandIdentityModal';
import { StoryTray } from './StoryTray';

export const FeedView: React.FC = () => {
  const {
    videos,
    activeVideoIndex,
    setActiveVideoIndex,
    feedSubTab,
    setFeedSubTab,
    setCurrentTab,
    setIsSetupLiveModalOpen,
    liveRooms,
    joinLiveRoom,
    showToast,
    userProfile,
    isAuthenticated,
  } = useApp();

  const [isBrandModalOpen, setIsBrandModalOpen] = useState(false);

  // Filter videos based on active tab, privacy rules, and blocked users
  const displayedVideos = videos.filter((v) => {
    // Exclude blocked creators
    const isBlocked = userProfile?.securitySettings?.blockedUsers?.some(
      (b) =>
        b.id === v.creator.id ||
        b.username === v.creator.username ||
        b.id === v.repostedBy?.id ||
        b.username === v.repostedBy?.username
    );
    if (isBlocked) return false;

    // Privacy rules
    const isMine = v.creator.id === userProfile.id || v.creator.id === 'me';
    if (!isMine) {
      if (v.privacy === 'private') return false;
      if (v.privacy === 'followers' && !v.creator.isFollowed) return false;
    }

    if (feedSubTab === 'following') {
      return v.creator.isFollowed || v.repostedBy?.isFollowed === true;
    }
    if (feedSubTab === 'friends') return v.isFriend;
    return true; // 'foryou'
  });

  // Lightweight, explainable "For You" ranking: engagement and followed-network
  // signals influence order; it is not presented as an AI or watch-time model.
  const rankingTime = Date.now();
  const feedVideos = feedSubTab === 'foryou'
    ? [...displayedVideos].sort((a, b) => {
        const score = (video: typeof displayedVideos[number]) => {
          const createdAt = Date.parse(video.feedCreatedAt || '');
          const ageHours = Number.isFinite(createdAt)
            ? Math.max(0, (rankingTime - createdAt) / 3_600_000)
            : 168;
          const engagement = Math.log1p(
            Math.max(0, video.likesCount) * 2 +
            Math.max(0, video.commentsCount) * 3 +
            Math.max(0, video.sharesCount) * 4
          );
          const networkAffinity =
            (video.creator.isFollowed ? 1.25 : 0) +
            (video.repostedBy?.isFollowed ? 2 : 0);
          const freshness = 2 / (1 + ageHours / 24);
          return engagement + networkAffinity + freshness;
        };
        const scoreDifference = score(b) - score(a);
        if (scoreDifference !== 0) return scoreDifference;
        return Date.parse(b.feedCreatedAt || '') - Date.parse(a.feedCreatedAt || '');
      })
    : displayedVideos;

  const handleNext = () => {
    if (feedVideos.length === 0) return;
    if (activeVideoIndex < feedVideos.length - 1) {
      setActiveVideoIndex(activeVideoIndex + 1);
    } else {
      setActiveVideoIndex(0);
    }
  };

  const handlePrev = () => {
    if (feedVideos.length === 0) return;
    if (activeVideoIndex > 0) {
      setActiveVideoIndex(activeVideoIndex - 1);
    } else {
      setActiveVideoIndex(feedVideos.length - 1);
    }
  };

  // Touch swipe support for mobile
  const [touchStart, setTouchStart] = useState<number | null>(null);

  const handleTouchStart = (e: React.TouchEvent) => {
    setTouchStart(e.targetTouches[0].clientY);
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (!touchStart) return;
    const touchEnd = e.changedTouches[0].clientY;
    const diff = touchStart - touchEnd;

    if (diff > 50) {
      handleNext();
    } else if (diff < -50) {
      handlePrev();
    }
    setTouchStart(null);
  };

  const currentVideo = feedVideos[activeVideoIndex] || feedVideos[0];

  const tabs: { id: FeedSubTab; label: string }[] = [
    { id: 'foryou', label: 'لك' },
    { id: 'following', label: 'المتابعون' },
    { id: 'friends', label: 'الأصدقاء' },
    { id: 'live', label: 'مباشر 🔴' },
  ];

  return (
    <div
      className="relative w-full h-full bg-[#07090E] overflow-hidden"
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      {/* Top Header Bar with Tok Fxe Brand, 4 Tabs, and Go Live button */}
      <header className="absolute top-0 left-0 right-0 z-30 flex items-center justify-between px-3 pt-3 pb-2 bg-gradient-to-b from-black/80 via-black/40 to-transparent">
        {/* Right side in RTL: Tok Fxe Neon Logo */}
        <div className="shrink-0 flex items-center">
          <TokFxeLogo
            size="sm"
            onClick={() => setIsBrandModalOpen(true)}
            className="cursor-pointer"
          />
        </div>

        {/* Center Tabs: لك | المتابعون | الأصدقاء | مباشر */}
        <div className="flex items-center gap-2.5 sm:gap-3.5">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              onClick={() => {
                setFeedSubTab(tab.id);
                setActiveVideoIndex(0);
              }}
              className={`text-xs sm:text-sm font-bold transition-all relative py-1 cursor-pointer whitespace-nowrap ${
                feedSubTab === tab.id
                  ? 'text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <span>{tab.label}</span>
              {feedSubTab === tab.id && (
                <span className="absolute bottom-0 left-1/2 -translate-x-1/2 w-5 h-0.5 bg-neon-gradient rounded-full shadow-[0_0_8px_#FE2C55]" />
              )}
            </button>
          ))}
        </div>

        {/* Left Action: Start Live Stream / Search */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            onClick={() => {
              if (!isAuthenticated) {
                showToast('يجب تسجيل الدخول أو إنشاء حساب لبدء بث مباشر 🔴');
                setCurrentTab('auth');
                return;
              }
              setIsSetupLiveModalOpen(true);
            }}
            className="flex items-center gap-1 rounded-full border border-violet-300/25 bg-gradient-to-r from-violet-500/25 to-blue-500/20 px-3 py-1.5 text-[11px] font-bold text-white shadow-[0_8px_22px_rgba(83,109,254,.18)] transition-all active:scale-95 cursor-pointer"
            title="بدء بث مباشر"
          >
            <Radio className="w-3.5 h-3.5 text-red-400 animate-pulse" />
            <span className="hidden xs:inline">بث مباشر</span>
          </button>

          <button
            onClick={() => setCurrentTab('groups')}
            className="w-8 h-8 rounded-full flex items-center justify-center text-white/90 hover:text-violet-200 hover:bg-white/10 transition-colors cursor-pointer"
            aria-label="المجموعات العامة"
            title="المجموعات العامة"
          >
            <Users className="w-4 h-4" />
          </button>
          <button
            onClick={() => setCurrentTab('explore')}
            className="w-8 h-8 rounded-full flex items-center justify-center text-white/90 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            aria-label="البحث"
          >
            <Search className="w-4 h-4" />
          </button>
        </div>
      </header>

      {feedSubTab !== 'live' && <StoryTray />}

      {/* Main Content: If "مباشر" tab is selected, show Active Live Streams Directory */}
      {feedSubTab === 'live' ? (
        <div className="w-full h-full pt-16 pb-16 px-4 overflow-y-auto no-scrollbar bg-[#07090E]">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <span className="w-3 h-3 rounded-full bg-red-500 animate-ping" />
              <h3 className="text-sm font-bold text-white font-heading">
                البثوث المباشرة الآن ({liveRooms.length})
              </h3>
            </div>
            <button
              onClick={() => {
                if (!isAuthenticated) {
                  showToast('سجّل الدخول قبل بدء البث المباشر.');
                  setCurrentTab('auth');
                  return;
                }
                setIsSetupLiveModalOpen(true);
              }}
              className="rounded-full border border-violet-300/20 bg-violet-500/10 px-3 py-2 text-xs font-bold text-violet-100 transition-colors hover:bg-violet-500/20"
            >
              + ابدأ بثك الخاص
            </button>
          </div>

          {liveRooms.length === 0 ? (
            <div className="mx-auto flex w-full max-w-md flex-col items-center rounded-3xl border border-violet-300/15 bg-gradient-to-br from-[#171831] via-[#11152b] to-[#0b1020] px-6 py-10 text-center shadow-[0_18px_50px_rgba(0,0,0,.25)]">
              <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl border border-violet-300/20 bg-gradient-to-br from-violet-500/20 to-blue-500/15 text-violet-200">
                <Radio className="h-7 w-7" />
              </div>
              <h4 className="text-base font-bold text-white">لا توجد بثوث مباشرة الآن</h4>
              <p className="mt-2 max-w-xs text-xs leading-6 text-slate-400">
                ابدأ بثاً جديداً وشارك مجتمع Tokfxe لحظاتك مباشرة.
              </p>
              <button
                onClick={() => {
                  if (!isAuthenticated) {
                    showToast('سجّل الدخول قبل بدء البث المباشر.');
                    setCurrentTab('auth');
                    return;
                  }
                  setIsSetupLiveModalOpen(true);
                }}
                className="mt-5 rounded-xl bg-gradient-to-r from-violet-500 to-blue-500 px-5 py-3 text-xs font-bold text-white shadow-lg shadow-violet-950/40 transition-transform active:scale-95"
              >
                {isAuthenticated ? 'إعداد بث مباشر' : 'تسجيل الدخول لبدء البث'}
              </button>
            </div>
          ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {liveRooms.map((room) => (
              <div
                key={room.id}
                onClick={() => joinLiveRoom(room.id)}
                className="relative aspect-9/14 rounded-2xl overflow-hidden bg-slate-900 border border-white/10 group cursor-pointer shadow-lg hover:border-[#00F2FE]/50 transition-all"
              >
                <img
                  src={room.coverUrl}
                  alt={room.title}
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/30 to-black/40 flex flex-col justify-between p-3.5 text-right">
                  {/* Top Badges */}
                  <div className="flex items-center justify-between">
                    <span className="px-2.5 py-0.5 rounded-full bg-red-600 text-white text-[10px] font-extrabold flex items-center gap-1 shadow-md">
                      <Radio className="w-3 h-3 animate-pulse" />
                      LIVE
                    </span>

                    <span className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-black/60 backdrop-blur-md text-[10px] font-mono text-emerald-400">
                      <Users className="w-3 h-3" />
                      {room.viewersCount}
                    </span>
                  </div>

                  {/* Bottom Info */}
                  <div>
                    <h4 className="text-xs font-bold text-white line-clamp-2 leading-relaxed mb-2">
                      {room.title}
                    </h4>

                    <div className="flex items-center justify-between pt-2 border-t border-white/15">
                      <div className="flex items-center gap-2">
                        <img
                          src={room.host.avatar}
                          alt=""
                          className="w-7 h-7 rounded-full object-cover border border-[#00F2FE]"
                        />
                        <span className="text-[11px] font-bold text-slate-200">
                          {room.host.name}
                        </span>
                      </div>

                      <span className="text-[10px] text-amber-400 font-bold px-2 py-0.5 rounded-full bg-amber-500/10 border border-amber-500/20">
                        {room.category}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
          )}
        </div>
      ) : (
        /* Full-screen Vertical Video View */
        <div className="w-full h-full">
          {currentVideo ? (
            <VideoCard video={currentVideo} isActive={true} />
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-center bg-[radial-gradient(ellipse_at_top,rgba(91,79,210,.16),transparent_55%)] px-6 pb-24 text-center">
              <div className="mb-5 flex h-20 w-20 items-center justify-center rounded-3xl border border-violet-300/20 bg-gradient-to-br from-violet-500/15 to-blue-500/10 text-violet-200 shadow-[0_16px_44px_rgba(0,0,0,.25)]">
                <Play className="h-8 w-8 translate-x-0.5" />
              </div>
              <h3 className="text-base font-bold text-white">بداية مجتمع Tokfxe تبدأ منك</h3>
              <p className="mt-2 max-w-xs text-xs leading-6 text-slate-400">
                لا توجد مقاطع منشورة في هذا التبويب بعد. شارك أول فيديو أو صورة أو فكرة مع المجتمع.
              </p>
              <button
                onClick={() => {
                  if (!isAuthenticated) {
                    showToast('سجّل الدخول لإنشاء أول منشور.');
                    setCurrentTab('auth');
                    return;
                  }
                  setCurrentTab('create');
                }}
                className="mt-5 rounded-xl bg-gradient-to-r from-violet-500 to-blue-500 px-6 py-3 text-xs font-bold text-white shadow-lg shadow-violet-950/40 transition-transform active:scale-95"
              >
                {isAuthenticated ? 'أنشئ أول منشور' : 'تسجيل الدخول للنشر'}
              </button>
            </div>
          )}
        </div>
      )}

      {/* Vertical Navigation Pill Helpers for Desktop */}
      {feedSubTab !== 'live' && feedVideos.length > 1 && (
        <div className="hidden md:flex flex-col gap-2 absolute left-4 top-1/2 -translate-y-1/2 z-30">
          <button
            onClick={handlePrev}
            className="w-10 h-10 rounded-full bg-black/50 backdrop-blur-md border border-white/20 text-white flex items-center justify-center hover:bg-white/20 transition-all active:scale-95 shadow-lg cursor-pointer"
            title="الفيديو السابق"
          >
            <ChevronUp className="w-5 h-5" />
          </button>
          <button
            onClick={handleNext}
            className="w-10 h-10 rounded-full bg-black/50 backdrop-blur-md border border-white/20 text-white flex items-center justify-center hover:bg-white/20 transition-all active:scale-95 shadow-lg cursor-pointer"
            title="الفيديو التالي"
          >
            <ChevronDown className="w-5 h-5" />
          </button>
        </div>
      )}

      {/* Slide-Up Drawers & Modals */}
      <CommentDrawer />
      <ShareDrawer />
      <SoundDrawer />
      <BrandIdentityModal
        isOpen={isBrandModalOpen}
        onClose={() => setIsBrandModalOpen(false)}
      />
    </div>
  );
};
