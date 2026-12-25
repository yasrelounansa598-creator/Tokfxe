import React, { useEffect, useRef, useState } from 'react';
import { Search, Mic, QrCode, Flame, TrendingUp, Sparkles, Play, Users, Check, Plus, Radio } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { TRENDING_TAGS } from '../../data/mockData';
import { CommunityHub } from './CommunityHub';

interface SpeechRecognitionResultLike {
  0?: { transcript?: string };
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

interface BarcodeDetectorLike {
  detect(source: HTMLVideoElement): Promise<Array<{ rawValue?: string }>>;
}

type BarcodeDetectorConstructor = new (options: { formats: string[] }) => BarcodeDetectorLike;

export const ExploreView: React.FC = () => {
  const {
    videos,
    setActiveVideoIndex,
    setCurrentTab,
    showToast,
    toggleFollow,
    requestFollow,
    openUserProfile,
    liveRooms,
    joinLiveRoom,
    setIsSetupLiveModalOpen,
  } = useApp();
  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState<string>('all');
  const [showAllTrending, setShowAllTrending] = useState(false);
  const [isVoiceSearchActive, setIsVoiceSearchActive] = useState(false);
  const [isQrScannerOpen, setIsQrScannerOpen] = useState(false);
  const [qrScanError, setQrScanError] = useState<string | null>(null);
  const qrVideoRef = useRef<HTMLVideoElement>(null);
  const speechRecognitionRef = useRef<SpeechRecognitionLike | null>(null);

  useEffect(() => () => {
    speechRecognitionRef.current?.stop();
    speechRecognitionRef.current = null;
  }, []);

  useEffect(() => {
    if (!isQrScannerOpen) return;

    let cancelled = false;
    let scanTimer: number | null = null;
    let cameraStream: MediaStream | null = null;

    const stopCamera = () => {
      cameraStream?.getTracks().forEach((track) => track.stop());
      cameraStream = null;
      if (qrVideoRef.current) {
        qrVideoRef.current.pause();
        qrVideoRef.current.srcObject = null;
      }
    };

    const startScanner = async () => {
      const detectorWindow = window as Window & {
        BarcodeDetector?: BarcodeDetectorConstructor;
      };
      const Detector = detectorWindow.BarcodeDetector;

      if (!Detector) {
        setQrScanError('قارئ QR غير مدعوم في هذا المتصفح. يمكنك فتح الكاميرا في متصفح يدعم Barcode Detection.');
        return;
      }
      if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
        setQrScanError('مسح QR يتطلب HTTPS وإذن استخدام الكاميرا.');
        return;
      }

      try {
        cameraStream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        });
        if (cancelled) {
          stopCamera();
          return;
        }

        const video = qrVideoRef.current;
        if (!video) {
          setQrScanError('تعذر تجهيز معاينة الكاميرا. أغلق الماسح وأعد فتحه.');
          stopCamera();
          return;
        }

        video.srcObject = cameraStream;
        await video.play();
        const detector = new Detector({ formats: ['qr_code'] });

        const scan = async () => {
          if (cancelled || !qrVideoRef.current) return;
          try {
            const codes = await detector.detect(qrVideoRef.current);
            const value = codes.find((code) => code.rawValue?.trim())?.rawValue?.trim();
            if (value) {
              setSearchQuery(value);
              setActiveCategory('all');
              setIsQrScannerOpen(false);
              showToast('تمت قراءة رمز QR وإضافة محتواه إلى البحث.');
              return;
            }
          } catch {
            setQrScanError('تعذر قراءة الرمز. ثبّت الكاميرا على الرمز وحاول مرة أخرى.');
          }
          if (!cancelled) scanTimer = window.setTimeout(() => void scan(), 350);
        };

        void scan();
      } catch (error) {
        const name = error instanceof Error ? error.name : '';
        setQrScanError(name === 'NotAllowedError'
          ? 'لم تسمح للمتصفح باستخدام الكاميرا. غيّر إذن الكاميرا ثم أعد المحاولة.'
          : 'تعذر تشغيل الكاميرا. تحقق من أنها غير مستخدمة في تطبيق آخر.');
        stopCamera();
      }
    };

    void startScanner();

    return () => {
      cancelled = true;
      if (scanTimer !== null) window.clearTimeout(scanTimer);
      stopCamera();
    };
  }, [isQrScannerOpen]);

  const toggleVoiceSearch = () => {
    if (speechRecognitionRef.current) {
      speechRecognitionRef.current.stop();
      return;
    }

    const speechWindow = window as Window & {
      SpeechRecognition?: SpeechRecognitionConstructor;
      webkitSpeechRecognition?: SpeechRecognitionConstructor;
    };
    const Recognition = speechWindow.SpeechRecognition || speechWindow.webkitSpeechRecognition;

    if (!Recognition) {
      showToast('البحث الصوتي غير مدعوم في هذا المتصفح. استخدم حقل البحث النصي.');
      return;
    }

    try {
      const recognition = new Recognition();
      recognition.lang = 'ar-DZ';
      recognition.interimResults = false;
      recognition.maxAlternatives = 1;
      recognition.onresult = (event) => {
        const transcript = Array.from(event.results)
          .map((result) => result[0]?.transcript || '')
          .join(' ')
          .trim();
        if (transcript) {
          setSearchQuery(transcript);
          setActiveCategory('all');
        }
      };
      recognition.onerror = (event) => {
        const message = event.error === 'not-allowed'
          ? 'اسمح للمتصفح باستخدام الميكروفون للبحث الصوتي.'
          : 'تعذر فهم البحث الصوتي. حاول مرة أخرى.';
        showToast(message);
      };
      recognition.onend = () => {
        speechRecognitionRef.current = null;
        setIsVoiceSearchActive(false);
      };
      speechRecognitionRef.current = recognition;
      setIsVoiceSearchActive(true);
      recognition.start();
    } catch {
      speechRecognitionRef.current = null;
      setIsVoiceSearchActive(false);
      showToast('تعذر تشغيل البحث الصوتي. تحقق من إذن الميكروفون.');
    }
  };

  const categories = [
    { label: 'الكل', key: 'all' },
    { label: 'شائع 🔥', key: 'trending' },
    { label: 'بث مباشر 🔴', key: 'live' },
    { label: 'تقنية ⚡', key: 'tech' },
    { label: 'طبخ 🍳', key: 'cooking' },
    { label: 'موسيقى 🎵', key: 'music' },
    { label: 'ألعاب 🎮', key: 'gaming' },
  ];

  const normalizedQuery = searchQuery.trim().toLocaleLowerCase();

  const filteredVideos = videos.filter((v) => {
    const searchableText = [
      v.caption,
      v.creator.name,
      v.creator.username,
      ...v.hashtags,
    ];
    const matchesSearch = !normalizedQuery || searchableText.some((value) =>
      String(value || '').toLocaleLowerCase().includes(normalizedQuery)
    );

    // Live streams are shown in the dedicated LIVE carousel above.
    const matchesCategory = activeCategory === 'all'
      || (activeCategory !== 'live' && v.category === activeCategory);

    return matchesSearch && matchesCategory;
  });

  // Recommend each real creator once, even when they have multiple posts.
  const suggestedCreators = Array.from(
    new Map(videos.map((video) => [video.creator.id, video.creator])).values()
  ).slice(0, 8);

  const handleSelectVideo = (videoId: string) => {
    const idx = videos.findIndex((v) => v.id === videoId);
    if (idx !== -1) {
      setActiveVideoIndex(idx);
      setCurrentTab('feed');
    }
  };

  return (
    <div className="w-full h-full bg-[#07090E] text-white overflow-y-auto pb-20 no-scrollbar">
      {/* Search Header */}
      <div className="sticky top-0 z-30 bg-[#07090E]/95 backdrop-blur-md px-4 pt-3 pb-2 border-b border-white/10 space-y-3">
        <div className="relative flex items-center gap-2">
          {/* Search Input Box */}
          <div className="relative flex-1 flex items-center bg-white/5 border border-white/15 rounded-full px-3.5 py-2 focus-within:border-[#00F2FE] focus-within:shadow-[0_0_12px_rgba(0,242,254,0.3)] transition-all">
            <Search className="w-4 h-4 text-slate-400 shrink-0 ml-2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ابحث عن فيديوهات، مبدعين، أو أصوات..."
              className="w-full bg-transparent text-xs text-white placeholder-slate-400 focus:outline-none"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="text-xs text-slate-400 hover:text-white px-1"
              >
                ✕
              </button>
            )}
          </div>

          {/* Voice Search */}
          <button
            onClick={toggleVoiceSearch}
            aria-pressed={isVoiceSearchActive}
            className={`w-9 h-9 rounded-full border flex items-center justify-center transition-colors shrink-0 cursor-pointer ${
              isVoiceSearchActive
                ? 'bg-violet-500/20 border-violet-400 text-violet-200'
                : 'bg-white/5 border-white/10 text-slate-300 hover:text-[#00F2FE]'
            }`}
            title={isVoiceSearchActive ? 'إيقاف البحث الصوتي' : 'بحث صوتي'}
          >
            <Mic className="w-4 h-4" />
          </button>

          {/* QR Scan */}
          <button
            onClick={() => {
              setQrScanError(null);
              setIsQrScannerOpen(true);
            }}
            className="w-9 h-9 rounded-full bg-white/5 border border-white/10 flex items-center justify-center text-slate-300 hover:text-[#FE2C55] transition-colors shrink-0 cursor-pointer"
            title="مسح QR"
          >
            <QrCode className="w-4 h-4" />
          </button>
        </div>

        {/* Category Tabs */}
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
          {categories.map((cat) => (
            <button
              key={cat.key}
              onClick={() => setActiveCategory(cat.key)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
                activeCategory === cat.key
                  ? 'bg-neon-gradient text-white shadow-neon-glow'
                  : 'bg-white/5 text-slate-400 hover:text-white border border-white/10'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>
      </div>

      <div className="p-4 space-y-6">
        <CommunityHub />
        {/* Featured Challenge Hero Banner */}
        <div
          className="relative rounded-2xl overflow-hidden border border-[#00F2FE]/40 shadow-neon-glow group cursor-pointer"
          onClick={() => {
            setSearchQuery('#تحدي_توك_فيكس_2026');
            setActiveCategory('trending');
            showToast('تعرض الآن المنشورات المطابقة لهاشتاج التحدي.');
          }}
        >
          <img
            src="/src/assets/images/fextok_explore_banner_1793478781984.jpg"
            alt="Tok Fxe Creator Challenge"
            className="w-full h-44 object-cover group-hover:scale-102 transition-transform duration-300"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#07090E] via-[#07090E]/40 to-transparent flex flex-col justify-end p-4">
            <span className="text-[10px] font-bold text-[#00F2FE] uppercase tracking-wider mb-1 flex items-center gap-1">
              <Sparkles className="w-3.5 h-3.5 text-[#FE2C55]" />
              التحدي الأسبوعي المميز
            </span>
            <h2 className="text-base font-extrabold text-white font-heading">
              #تحدي_توك_فيكس_2026
            </h2>
            <p className="text-xs text-slate-300 mt-0.5 line-clamp-1">
              شارك موهبتك واصنع فيديو أو محتوى مميز للفوز بجوائز مجتمع Tok Fxe
            </p>
          </div>
        </div>

        {/* Dedicated Live Streams Section (قسم البث المباشر) */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-red-500 animate-ping" />
              <h3 className="text-sm font-bold text-white font-heading">البث المباشر الآن (LIVE)</h3>
            </div>
            <button
              onClick={() => setIsSetupLiveModalOpen(true)}
              className="text-xs text-[#00F2FE] hover:underline font-bold flex items-center gap-1 cursor-pointer"
            >
              <Radio className="w-3.5 h-3.5" />
              <span>ابدأ بثك</span>
            </button>
          </div>

          {/* Horizontal Live Cards Carousel */}
          <div className="flex items-center gap-3 overflow-x-auto no-scrollbar pb-1">
            {liveRooms.map((room) => (
              <div
                key={room.id}
                onClick={() => joinLiveRoom(room.id)}
                className="min-w-[200px] w-[200px] aspect-9/14 rounded-2xl overflow-hidden bg-slate-900 border border-white/10 hover:border-[#00F2FE]/50 transition-all relative group cursor-pointer shrink-0 shadow-lg"
              >
                <img
                  src={room.coverUrl}
                  alt={room.title}
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/20 to-black/30 flex flex-col justify-between p-3 text-right">
                  {/* LIVE Badge */}
                  <div className="flex items-center justify-between">
                    <span className="px-2 py-0.5 rounded-full bg-red-600 text-white text-[9px] font-black flex items-center gap-1 shadow-md">
                      <Radio className="w-2.5 h-2.5 animate-pulse" />
                      LIVE
                    </span>

                    <span className="flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-black/60 backdrop-blur-md text-[9px] font-mono text-emerald-400">
                      <Users className="w-2.5 h-2.5" />
                      {room.viewersCount}
                    </span>
                  </div>

                  {/* Room Details */}
                  <div>
                    <h4 className="text-[11px] font-bold text-white line-clamp-2 leading-tight mb-1.5">
                      {room.title}
                    </h4>
                    <div className="flex items-center gap-1.5">
                      <img
                        src={room.host.avatar}
                        alt=""
                        className="w-5 h-5 rounded-full object-cover border border-[#00F2FE]"
                      />
                      <span className="text-[10px] text-slate-300 font-bold truncate">
                        {room.host.name}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {TRENDING_TAGS.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-[#FE2C55]" />
              <h3 className="text-sm font-bold text-white font-heading">الهاشتاجات الأكثر رواجاً</h3>
            </div>
            <span
              className="text-xs text-[#00F2FE] hover:underline cursor-pointer"
              onClick={() => setShowAllTrending((previous) => !previous)}
            >
              {showAllTrending ? 'عرض الأقل' : 'عرض الكل'}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            {TRENDING_TAGS.slice(0, showAllTrending ? TRENDING_TAGS.length : 4).map((t, idx) => (
              <div
                key={idx}
                onClick={() => setSearchQuery(t.tag)}
                className="p-3 rounded-xl bg-white/5 border border-white/10 hover:border-[#00F2FE]/50 transition-all cursor-pointer group"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-white group-hover:text-[#00F2FE] transition-colors truncate">
                    {t.tag}
                  </span>
                  <Flame className="w-3.5 h-3.5 text-[#FE2C55]" />
                </div>
                <div className="text-[10px] text-slate-400 mt-1 font-mono tabular-nums">
                  {t.views} مشاهدة
                </div>
              </div>
            ))}
          </div>
        </div>
        )}

        {/* Suggested Creators Carousel */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-[#00F2FE]" />
              <h3 className="text-sm font-bold text-white font-heading">صناع محتوى مقترحون</h3>
            </div>
          </div>

          <div className="flex items-center gap-3 overflow-x-auto no-scrollbar pb-1">
            {suggestedCreators.length === 0 ? (
              <div className="w-full rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-5 text-center text-xs text-slate-400">
                لا توجد حسابات نشطة مقترحة بعد. ستظهر هنا الحسابات الحقيقية عندما تنشر محتواها.
              </div>
            ) : suggestedCreators.map((creator) => (
              <div
                key={creator.id}
                className="min-w-[130px] p-3 rounded-2xl bg-white/5 border border-white/10 flex flex-col items-center text-center shrink-0"
              >
                <div
                  onClick={() => openUserProfile(creator)}
                  className="relative w-14 h-14 rounded-full p-0.5 bg-neon-gradient mb-2 shadow-md cursor-pointer hover:scale-105 transition-transform"
                >
                  <img
                    src={creator.avatar}
                    alt={creator.name}
                    className="w-full h-full rounded-full object-cover border border-[#07090E]"
                  />
                  {creator.isLive && (
                    <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 px-1.5 py-0.2 bg-[#FE2C55] text-white text-[8px] font-black rounded-full shadow-sm">
                      LIVE
                    </span>
                  )}
                </div>
                <span
                  onClick={() => openUserProfile(creator)}
                  className="text-xs font-bold text-white truncate max-w-[110px] cursor-pointer hover:text-[#00F2FE]"
                >
                  {creator.name}
                </span>
                <span
                  onClick={() => openUserProfile(creator)}
                  className="text-[10px] text-slate-400 font-mono truncate max-w-[110px] cursor-pointer hover:underline"
                >
                  @{creator.username}
                </span>

                <button
                  onClick={() => requestFollow(creator.id)}
                  className={`mt-2.5 w-full py-1.5 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1 cursor-pointer ${
                    creator.isFollowed
                      ? 'bg-white/10 text-slate-300'
                      : 'bg-neon-gradient text-white shadow-sm active:scale-95'
                  }`}
                >
                  {creator.isFollowed ? (
                    <>
                      <Check className="w-3 h-3 text-emerald-400" />
                      <span>أتابعه</span>
                    </>
                  ) : (
                    <>
                      <Plus className="w-3 h-3" />
                      <span>متابعة</span>
                    </>
                  )}
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* Video Discovery Grid */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#00F2FE]" />
              <h3 className="text-sm font-bold text-white font-heading">استكشف الفيديوهات</h3>
            </div>
            <span className="text-xs text-slate-400">{filteredVideos.length} فيديو</span>
          </div>

          <div className="grid grid-cols-2 gap-3">
            {filteredVideos.length === 0 ? (
              <div className="col-span-2 rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-10 text-center">
                <p className="text-sm font-semibold text-slate-200">
                  {activeCategory === 'live'
                    ? 'تظهر البثوث المتاحة في القسم المباشر أعلاه.'
                    : 'لا توجد نتائج مطابقة لهذا البحث أو التصنيف.'}
                </p>
                <p className="mt-2 text-xs text-slate-500">
                  جرّب كلمة بحث أخرى أو اختر تصنيفاً مختلفاً.
                </p>
              </div>
            ) : filteredVideos.map((video) => (
              <div
                key={video.id}
                onClick={() => handleSelectVideo(video.id)}
                className="relative aspect-9/14 rounded-xl overflow-hidden bg-slate-900 border border-white/10 group cursor-pointer shadow-lg"
              >
                <img
                  src={video.posterUrl}
                  alt={video.caption}
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/20 to-transparent flex flex-col justify-end p-2.5">
                  <p className="text-[11px] font-medium text-white line-clamp-2 leading-snug">
                    {video.caption}
                  </p>
                  <div className="flex items-center justify-between mt-2 pt-1 border-t border-white/10 text-[10px] text-slate-300">
                    <span className="truncate max-w-[80px]">@{video.creator.username}</span>
                    <span className="flex items-center gap-1 font-mono text-[#00F2FE]">
                      <Play className="w-3 h-3 fill-current" />
                      {video.viewsCount > 0
                        ? video.viewsCount >= 1000
                          ? `${(video.viewsCount / 1000).toFixed(1)}k`
                          : video.viewsCount.toLocaleString('ar-DZ')
                        : 'جديد'}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
      {isQrScannerOpen && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/90 p-4">
          <div className="w-full max-w-sm overflow-hidden rounded-3xl border border-violet-300/20 bg-[#101326] p-4 shadow-2xl">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-bold text-white">مسح رمز QR</h3>
              <button
                type="button"
                onClick={() => setIsQrScannerOpen(false)}
                className="rounded-full bg-white/10 px-3 py-1.5 text-xs text-slate-200"
              >
                إغلاق
              </button>
            </div>
            {qrScanError ? (
              <p className="rounded-xl border border-amber-300/20 bg-amber-300/5 p-4 text-center text-xs leading-6 text-amber-100">
                {qrScanError}
              </p>
            ) : (
              <>
                <video
                  ref={qrVideoRef}
                  autoPlay
                  muted
                  playsInline
                  className="aspect-square w-full rounded-2xl bg-black object-cover"
                />
                <p className="mt-3 text-center text-xs text-slate-400">
                  وجّه كاميرا الجهاز نحو رمز QR. سيضاف النص المقروء إلى البحث دون فتح أي رابط.
                </p>
              </>
            )}
            <button
              type="button"
              onClick={() => setIsQrScannerOpen(false)}
              className="mt-4 w-full rounded-xl bg-gradient-to-r from-violet-500 to-blue-500 py-2.5 text-xs font-bold text-white"
            >
              تم
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
