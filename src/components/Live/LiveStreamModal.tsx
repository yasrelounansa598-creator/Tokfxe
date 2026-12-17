import React, { useEffect, useRef, useState } from 'react';
import {
  X,
  Radio,
  ImagePlus,
  ShieldCheck,
  MessageSquare,
  RefreshCw,
  UserPlus,
  Gamepad2,
  Share2,
  Lightbulb,
  SlidersHorizontal,
  Gift,
  BarChart3,
  MonitorUp,
  ChevronDown,
  ChevronUp,
  VideoOff,
  Check,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { PlayTogetherMode } from '../../types';

const CATEGORIES = [
  'سوالف ومواهب',
  'ألعاب وجيمنج',
  'طبخ ومشروبات',
  'موسيقى وغناء',
  'تقنية وتصميم',
];

const PLAY_TOGETHER_OPTIONS: Array<{ id: PlayTogetherMode; label: string; desc: string }> = [
  { id: 'none', label: 'بدون لعبة', desc: 'بث تفاعلي عادي' },
  { id: 'pk', label: 'تحدي PK', desc: 'منافسة مع ضيف مباشر' },
  { id: 'quiz', label: 'أسئلة للجمهور', desc: 'مسابقة سريعة مع التصويت' },
  { id: 'challenge', label: 'تحدي مباشر', desc: 'مهام تفاعلية مع المشاهدين' },
];

async function compressCoverImage(file: File): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('تعذر قراءة الصورة.'));
    reader.readAsDataURL(file);
  });

  return new Promise<string>((resolve) => {
    const img = new Image();
    img.onload = () => {
      const maxWidth = 420;
      const scale = img.width > maxWidth ? maxWidth / img.width : 1;
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(dataUrl);
        return;
      }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL('image/jpeg', 0.72));
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

export const LiveStreamModal: React.FC = () => {
  const {
    isSetupLiveModalOpen,
    setIsSetupLiveModalOpen,
    startBroadcasting,
    userProfile,
    showToast,
  } = useApp();

  const [title, setTitle] = useState('سهرة وسوالف مع المتابعين وتحديات نيون 🌟');
  const [category, setCategory] = useState(CATEGORIES[0]);
  const [coverUrl, setCoverUrl] = useState('');
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');

  // TikTok LIVE Settings
  const [allowComments, setAllowComments] = useState(true);
  const [commentsFollowersOnly, setCommentsFollowersOnly] = useState(false);
  const [slowModeSeconds, setSlowModeSeconds] = useState(0);
  const [allowGifts, setAllowGifts] = useState(true);
  const [allowGuestRequests, setAllowGuestRequests] = useState(true);
  const [allowPolls, setAllowPolls] = useState(true);
  const [allowScreenShare, setAllowScreenShare] = useState(true);
  const [playTogetherMode, setPlayTogetherMode] = useState<PlayTogetherMode>('none');
  const [openGuestDrawerOnStart, setOpenGuestDrawerOnStart] = useState(false);

  const [activeSheet, setActiveSheet] = useState<'main' | 'comments' | 'moderation' | 'tips'>('main');
  const [showTipsBanner, setShowTipsBanner] = useState(true);
  const [isLoading, setIsLoading] = useState(false);
  const [isFlipping, setIsFlipping] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [linkCopied, setLinkCopied] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const coverInputRef = useRef<HTMLInputElement | null>(null);
  const previewStreamRef = useRef<MediaStream | null>(null);
  const handedOffToBroadcastRef = useRef(false);

  const stopPreviewStream = () => {
    if (previewStreamRef.current) {
      previewStreamRef.current.getTracks().forEach((track) => track.stop());
      previewStreamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  };

  // Acquire live camera + mic preview once when setup modal opens
  useEffect(() => {
    if (!isSetupLiveModalOpen) {
      if (!handedOffToBroadcastRef.current) {
        stopPreviewStream();
      }
      handedOffToBroadcastRef.current = false;
      setCameraError(null);
      setActiveSheet('main');
      return;
    }

    let cancelled = false;
    handedOffToBroadcastRef.current = false;

    const initPreview = async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError('المتصفح لا يدعم الوصول المباشر إلى الكاميرا.');
        return;
      }
      try {
        setCameraError(null);
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: facingMode },
            width: { ideal: 1280 },
            height: { ideal: 720 },
            frameRate: { ideal: 24, max: 30 },
          },
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        previewStreamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => undefined);
        }
      } catch (err) {
        if (!cancelled) {
          const name = err instanceof Error ? err.name : '';
          setCameraError(
            name === 'NotAllowedError'
              ? 'يرجى السماح بصلاحية الكاميرا والميكروفون لبدء البث المباشر.'
              : 'تعذر تشغيل معاينة الكاميرا حالياً.',
          );
        }
      }
    };

    void initPreview();
    return () => {
      cancelled = true;
      if (!handedOffToBroadcastRef.current) {
        stopPreviewStream();
      }
    };
  }, [isSetupLiveModalOpen]);

  const handleFlipPreviewCamera = async () => {
    if (isFlipping || !navigator.mediaDevices?.getUserMedia) return;
    setIsFlipping(true);
    const nextFacing: 'user' | 'environment' = facingMode === 'user' ? 'environment' : 'user';
    try {
      let nextVidStream: MediaStream;
      try {
        nextVidStream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { exact: nextFacing }, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        });
      } catch {
        nextVidStream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: nextFacing }, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        });
      }
      const newVideoTrack = nextVidStream.getVideoTracks()[0];
      const existing = previewStreamRef.current;
      const audioTracks = existing ? existing.getAudioTracks() : [];
      existing?.getVideoTracks().forEach((t) => t.stop());
      const combined = new MediaStream([...audioTracks, ...(newVideoTrack ? [newVideoTrack] : [])]);
      previewStreamRef.current = combined;
      if (videoRef.current) {
        videoRef.current.srcObject = combined;
        await videoRef.current.play().catch(() => undefined);
      }
      setFacingMode(nextFacing);
    } catch {
      showToast('الكاميرا الأخرى غير متاحة على هذا الجهاز.');
    } finally {
      setIsFlipping(false);
    }
  };

  const handleCoverSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressCoverImage(file);
      setCoverUrl(compressed);
      showToast('تم تحديث صورة غلاف البث 🖼️');
    } catch {
      showToast('تعذر تحميل صورة الغلاف.');
    }
    e.target.value = '';
  };

  const handleSharePreLiveLink = async () => {
    const shareUrl = `${window.location.origin}/?feed=live`;
    try {
      if (navigator.share) {
        await navigator.share({
          title: title || 'بث مباشر على Tok Fxe',
          text: `انضم إلى بثي المباشر الآن على Tok Fxe: ${title}`,
          url: shareUrl,
        });
      } else if (navigator.clipboard) {
        await navigator.clipboard.writeText(shareUrl);
      }
      setLinkCopied(true);
      showToast('تم نسخ رابط البث لمشاركته مع أصدقائك 🔗');
      window.setTimeout(() => setLinkCopied(false), 2200);
    } catch {
      showToast('تعذر مشاركة الرابط.');
    }
  };

  const handleClose = () => {
    handedOffToBroadcastRef.current = false;
    stopPreviewStream();
    setIsSetupLiveModalOpen(false);
  };

  const handleStart = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLoading) return;
    setIsLoading(true);
    handedOffToBroadcastRef.current = true;
    const streamToReuse = previewStreamRef.current;
    try {
      await startBroadcasting({
        title,
        category,
        coverUrl: coverUrl || userProfile.avatar,
        facingMode,
        previewStream: streamToReuse,
        settings: {
          allowComments,
          commentsFollowersOnly,
          slowModeSeconds,
          allowGifts,
          allowGuestRequests,
          allowPolls,
          allowScreenShare,
          playTogetherMode,
        },
      });
      if (openGuestDrawerOnStart) {
        showToast('يمكنك الآن قبول أو دعوة ضيف من زر الضيوف أسفل البث.');
      }
    } finally {
      setIsLoading(false);
    }
  };

  if (!isSetupLiveModalOpen) return null;

  return (
    <div dir="rtl" className="fixed inset-0 z-50 bg-[#060811] text-white flex flex-col overflow-hidden animate-in fade-in duration-200">
      {/* Live Camera Preview Layer */}
      <div className="absolute inset-0 z-0 bg-black">
        {!cameraError ? (
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className={`w-full h-full object-cover ${facingMode === 'user' ? '-scale-x-100' : ''}`}
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center gap-3 px-6 text-center bg-slate-950">
            <VideoOff className="w-12 h-12 text-rose-400" />
            <p className="text-sm font-bold text-slate-200">{cameraError}</p>
          </div>
        )}
        <div className="absolute inset-0 bg-gradient-to-b from-black/75 via-black/20 to-black/95 pointer-events-none" />
      </div>

      {/* Top Bar */}
      <header className="relative z-10 flex items-center justify-between px-4 pt-4 pb-2">
        <button
          type="button"
          onClick={handleClose}
          className="w-9 h-9 rounded-full bg-black/55 backdrop-blur-md border border-white/15 flex items-center justify-center text-white hover:bg-white/15"
          aria-label="إغلاق إعداد البث"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-2 px-3 py-1 rounded-full bg-black/55 backdrop-blur-md border border-white/15">
          <span className="w-2 h-2 rounded-full bg-red-500 animate-ping" />
          <span className="text-xs font-extrabold">استوديو البث المباشر</span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void handleFlipPreviewCamera()}
            disabled={isFlipping}
            className="w-9 h-9 rounded-full bg-black/55 backdrop-blur-md border border-white/15 flex items-center justify-center text-[#00F2FE] hover:bg-white/15"
            title="قلب الكاميرا"
          >
            <RefreshCw className={`w-4 h-4 ${isFlipping ? 'animate-spin' : ''}`} />
          </button>

          <button
            type="button"
            onClick={() => void handleSharePreLiveLink()}
            className="w-9 h-9 rounded-full bg-black/55 backdrop-blur-md border border-white/15 flex items-center justify-center text-white hover:bg-white/15"
            title="مشاركة رابط البث"
          >
            {linkCopied ? <Check className="w-4 h-4 text-emerald-400" /> : <Share2 className="w-4 h-4" />}
          </button>
        </div>
      </header>

      {/* Main Scrollable Setup Area */}
      <form onSubmit={handleStart} className="relative z-10 flex-1 flex flex-col justify-between px-4 pb-5 overflow-y-auto no-scrollbar">
        {/* Top Pre-Live Card: Cover, Title, Category */}
        <div className="mt-2 space-y-3">
          <div className="rounded-3xl bg-[#0D1222]/80 backdrop-blur-xl border border-white/15 p-3.5 shadow-xl">
            <div className="flex items-start gap-3">
              <button
                type="button"
                onClick={() => coverInputRef.current?.click()}
                className="relative w-16 h-20 rounded-2xl overflow-hidden bg-slate-800 shrink-0 border border-white/25 group"
                title="تغيير صورة الغلاف"
              >
                <img
                  src={coverUrl || userProfile.avatar}
                  alt="غلاف البث"
                  className="w-full h-full object-cover"
                />
                <span className="absolute inset-x-0 bottom-0 py-1 bg-black/70 text-[9px] font-bold flex items-center justify-center gap-1">
                  <ImagePlus className="w-3 h-3 text-[#00F2FE]" />
                  الغلاف
                </span>
              </button>
              <input
                ref={coverInputRef}
                type="file"
                accept="image/*"
                onChange={handleCoverSelect}
                className="hidden"
              />

              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[11px] font-bold text-slate-300">عنوان البث</label>
                  {coverUrl && (
                    <button
                      type="button"
                      onClick={() => setCoverUrl('')}
                      className="text-[10px] text-rose-300 hover:underline"
                    >
                      إزالة الغلاف
                    </button>
                  )}
                </div>
                <textarea
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  rows={2}
                  maxLength={140}
                  placeholder="أضف عنواناً يجذب المشاهدين..."
                  className="w-full bg-black/45 border border-white/15 rounded-xl px-2.5 py-1.5 text-xs text-white placeholder-slate-400 focus:outline-none focus:border-[#00F2FE] resize-none"
                  required
                />
              </div>
            </div>

            {/* Category Selector */}
            <div className="mt-3 pt-2.5 border-t border-white/10">
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                {CATEGORIES.map((cat) => (
                  <button
                    type="button"
                    key={cat}
                    onClick={() => setCategory(cat)}
                    className={`px-3 py-1 rounded-full text-[11px] font-bold shrink-0 transition-all ${
                      category === cat
                        ? 'bg-neon-gradient text-white shadow-sm'
                        : 'bg-white/10 text-slate-300 hover:text-white'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Pre-Live Tips */}
          <div className="rounded-2xl bg-[#0D1222]/75 backdrop-blur-lg border border-amber-400/25 px-3.5 py-2.5">
            <button
              type="button"
              onClick={() => setShowTipsBanner((v) => !v)}
              className="w-full flex items-center justify-between text-xs font-bold text-amber-300"
            >
              <span className="flex items-center gap-1.5">
                <Lightbulb className="w-4 h-4" />
                نصائح قبل البث المباشر
              </span>
              {showTipsBanner ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>
            {showTipsBanner && (
              <ul className="mt-2 space-y-1 text-[11px] text-slate-300 list-disc pr-4">
                <li>تأكد من إضاءة واضحة أمامك واستقرار اتصال الإنترنت.</li>
                <li>تفاعَل مع التعليقات وثبّت موضوع البث أو أطلق تصويتاً لزيادة الحماس.</li>
                <li>التزم بمعايير المجتمع؛ يمكنك حظر المسيئين فوراً أثناء البث.</li>
              </ul>
            )}
          </div>
        </div>

        {/* Bottom Controls: TikTok LIVE Action Dock + Go Live Button */}
        <div className="mt-auto space-y-3 pt-4">
          {/* Play Together Strip */}
          <div className="rounded-2xl bg-[#0D1222]/85 backdrop-blur-xl border border-white/15 p-3">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-bold text-slate-200 flex items-center gap-1.5">
                <Gamepad2 className="w-4 h-4 text-[#00F2FE]" />
                اللعب معًا والتحديات
              </span>
              <span className="text-[10px] text-slate-400">
                {PLAY_TOGETHER_OPTIONS.find((o) => o.id === playTogetherMode)?.desc}
              </span>
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {PLAY_TOGETHER_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setPlayTogetherMode(opt.id)}
                  className={`py-1.5 px-1 rounded-xl text-[10px] font-bold border transition-all ${
                    playTogetherMode === opt.id
                      ? 'bg-neon-gradient border-transparent text-white shadow-sm'
                      : 'bg-white/5 border-white/10 text-slate-300 hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Expandable Settings Sub-sheets */}
          {activeSheet === 'comments' && (
            <div className="rounded-2xl bg-[#0D1222]/90 backdrop-blur-xl border border-white/15 p-3.5 space-y-2.5 text-xs">
              <div className="flex items-center justify-between font-bold text-white pb-1 border-b border-white/10">
                <span>إعدادات التعليقات</span>
                <button type="button" onClick={() => setActiveSheet('main')} className="text-[11px] text-[#00F2FE]">تم</button>
              </div>
              <label className="flex items-center justify-between">
                <span>السماح بالتعليقات المباشرة</span>
                <input type="checkbox" checked={allowComments} onChange={(e) => setAllowComments(e.target.checked)} className="w-4 h-4 accent-[#00F2FE]" />
              </label>
              <label className="flex items-center justify-between">
                <span>تفضيل تعليقات المتابعين</span>
                <input type="checkbox" checked={commentsFollowersOnly} onChange={(e) => setCommentsFollowersOnly(e.target.checked)} className="w-4 h-4 accent-[#00F2FE]" />
              </label>
              <div className="flex items-center justify-between">
                <span>الوضع البطيء بين التعليقات</span>
                <select
                  value={slowModeSeconds}
                  onChange={(e) => setSlowModeSeconds(Number(e.target.value))}
                  className="bg-black/60 border border-white/15 rounded-lg px-2 py-1 text-[11px] text-white"
                >
                  <option value={0}>بدون تأخير</option>
                  <option value={5}>كل 5 ثوانٍ</option>
                  <option value={10}>كل 10 ثوانٍ</option>
                  <option value={30}>كل 30 ثانية</option>
                </select>
              </div>
            </div>
          )}

          {activeSheet === 'moderation' && (
            <div className="rounded-2xl bg-[#0D1222]/90 backdrop-blur-xl border border-white/15 p-3.5 space-y-2.5 text-xs">
              <div className="flex items-center justify-between font-bold text-white pb-1 border-b border-white/10">
                <span>الخصوصية والإشراف والتفاعل</span>
                <button type="button" onClick={() => setActiveSheet('main')} className="text-[11px] text-[#00F2FE]">تم</button>
              </div>
              <div className="flex items-center justify-between">
                <span>ظهور البث</span>
                <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[10px] font-bold">عام للجميع 🌍</span>
              </div>
              <label className="flex items-center justify-between">
                <span className="flex items-center gap-1.5"><UserPlus className="w-3.5 h-3.5 text-amber-300" />السماح بطلبات الضيوف</span>
                <input type="checkbox" checked={allowGuestRequests} onChange={(e) => setAllowGuestRequests(e.target.checked)} className="w-4 h-4 accent-[#00F2FE]" />
              </label>
              <label className="flex items-center justify-between">
                <span className="flex items-center gap-1.5"><Gift className="w-3.5 h-3.5 text-pink-400" />السماح بالهدايا</span>
                <input type="checkbox" checked={allowGifts} onChange={(e) => setAllowGifts(e.target.checked)} className="w-4 h-4 accent-[#00F2FE]" />
              </label>
              <label className="flex items-center justify-between">
                <span className="flex items-center gap-1.5"><BarChart3 className="w-3.5 h-3.5 text-cyan-300" />التصويت المباشر للمشاهدين</span>
                <input type="checkbox" checked={allowPolls} onChange={(e) => setAllowPolls(e.target.checked)} className="w-4 h-4 accent-[#00F2FE]" />
              </label>
              <label className="flex items-center justify-between">
                <span className="flex items-center gap-1.5"><MonitorUp className="w-3.5 h-3.5 text-violet-300" />مشاركة الشاشة أثناء البث</span>
                <input type="checkbox" checked={allowScreenShare} onChange={(e) => setAllowScreenShare(e.target.checked)} className="w-4 h-4 accent-[#00F2FE]" />
              </label>
            </div>
          )}

          {/* TikTok-style Quick Tool Strip */}
          <div className="grid grid-cols-4 gap-2 text-center">
            <button
              type="button"
              onClick={() => void handleFlipPreviewCamera()}
              className="flex flex-col items-center gap-1 py-2 rounded-2xl bg-[#0D1222]/80 border border-white/10 text-[10px] font-bold text-slate-200 hover:border-white/30"
            >
              <RefreshCw className="w-4 h-4 text-[#00F2FE]" />
              <span>قلب الكاميرا</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveSheet((s) => (s === 'comments' ? 'main' : 'comments'))}
              className={`flex flex-col items-center gap-1 py-2 rounded-2xl border text-[10px] font-bold transition-colors ${
                activeSheet === 'comments'
                  ? 'bg-cyan-500/20 border-cyan-400 text-white'
                  : 'bg-[#0D1222]/80 border-white/10 text-slate-200'
              }`}
            >
              <MessageSquare className="w-4 h-4 text-pink-400" />
              <span>التعليقات</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setAllowGuestRequests(true);
                setOpenGuestDrawerOnStart((v) => !v);
                showToast(!openGuestDrawerOnStart ? 'تم تفعيل دعوة الضيوف عند بدء البث' : 'تم إلغاء الفتح التلقائي للضيوف');
              }}
              className={`flex flex-col items-center gap-1 py-2 rounded-2xl border text-[10px] font-bold transition-colors ${
                openGuestDrawerOnStart
                  ? 'bg-amber-500/20 border-amber-400 text-white'
                  : 'bg-[#0D1222]/80 border-white/10 text-slate-200'
              }`}
            >
              <UserPlus className="w-4 h-4 text-amber-300" />
              <span>دعوة ضيف</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveSheet((s) => (s === 'moderation' ? 'main' : 'moderation'))}
              className={`flex flex-col items-center gap-1 py-2 rounded-2xl border text-[10px] font-bold transition-colors ${
                activeSheet === 'moderation'
                  ? 'bg-violet-500/20 border-violet-400 text-white'
                  : 'bg-[#0D1222]/80 border-white/10 text-slate-200'
              }`}
            >
              <SlidersHorizontal className="w-4 h-4 text-emerald-300" />
              <span>الخصوصية</span>
            </button>
          </div>

          {/* Go Live CTA */}
          <button
            type="submit"
            disabled={isLoading || Boolean(cameraError)}
            className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-red-600 via-[#FE2C55] to-pink-600 text-white font-extrabold text-sm flex items-center justify-center gap-2 shadow-[0_0_24px_rgba(254,44,85,0.45)] active:scale-98 transition-all disabled:opacity-50"
          >
            <Radio className="w-5 h-5 animate-pulse" />
            <span>{isLoading ? 'جارِ الاتصال بـ LiveKit...' : 'بدء البث المباشر الآن 🔴'}</span>
          </button>

          <div className="flex items-center justify-center gap-2 text-[10px] text-slate-400">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
            <span>اتصال مشفر عبر LiveKit • تحكم كامل للمضيف</span>
          </div>
        </div>
      </form>
    </div>
  );
};
