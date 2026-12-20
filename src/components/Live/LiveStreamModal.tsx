import React, { useEffect, useRef, useState } from 'react';
import { X, Radio, Sparkles, Image, ShieldCheck, MessageSquare, Camera, RefreshCw, Users, Lightbulb, Settings, Share2, Vote } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { uploadMediaToStorage } from '../../services/storageService';

export const LiveStreamModal: React.FC = () => {
  const { isSetupLiveModalOpen, setIsSetupLiveModalOpen, startBroadcasting, setIsInviteGuestDrawerOpen, userProfile, currentUser, showToast } = useApp();

  const [title, setTitle] = useState('سهرة وسوالف مع المتابعين وتحديات نيون 🌟');
  const [category, setCategory] = useState('سوالف ومواهب');
  const [allowComments, setAllowComments] = useState(true);
  const [inviteGuestAfterStart, setInviteGuestAfterStart] = useState(false);
  const [showTips, setShowTips] = useState(false);
  const [showAdvancedSettings, setShowAdvancedSettings] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [coverUrl, setCoverUrl] = useState(userProfile.avatar);
  const [coverCameraStream, setCoverCameraStream] = useState<MediaStream | null>(null);
  const [coverFacingMode, setCoverFacingMode] = useState<'user' | 'environment'>('user');
  const coverVideoRef = useRef<HTMLVideoElement>(null);
  const coverCameraRequestRef = useRef(0);
  const isSetupLiveModalOpenRef = useRef(isSetupLiveModalOpen);
  isSetupLiveModalOpenRef.current = isSetupLiveModalOpen;

  // Open the front-camera preview as soon as the user opens the live setup.
  // The live stream itself is still started only after the user confirms.
  useEffect(() => {
    if (isSetupLiveModalOpen) {
      if (!coverCameraStream) void startCoverCamera('user');
    } else {
      stopCoverCamera();
    }
    // Camera is intentionally requested only on modal open/close transitions.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isSetupLiveModalOpen]);

  useEffect(() => {
    const video = coverVideoRef.current;
    if (!video || !coverCameraStream) return;
    video.srcObject = coverCameraStream;
    void video.play().catch((error) => {
      console.warn('[Tok Fxe Live] Cover camera preview failed:', error);
    });
    return () => {
      video.pause();
      video.srcObject = null;
    };
  }, [coverCameraStream]);

  useEffect(() => () => {
    coverCameraStream?.getTracks().forEach((track) => track.stop());
  }, [coverCameraStream]);

  const stopCoverCamera = () => {
    // Invalidate any getUserMedia request that is still pending.
    coverCameraRequestRef.current += 1;
    coverCameraStream?.getTracks().forEach((track) => track.stop());
    setCoverCameraStream(null);
  };

  const startCoverCamera = async (facing: 'user' | 'environment' = coverFacingMode) => {
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      showToast('يلزم HTTPS ومتصفح يدعم الكاميرا لالتقاط غلاف البث.');
      return;
    }
    const requestId = ++coverCameraRequestRef.current;
    const previousDeviceId = coverCameraStream?.getVideoTracks()[0]?.getSettings().deviceId;
    try {
      // Enumerate while the previous stream is still active so Android exposes
      // camera labels/device IDs, then release the lens before opening the next.
      const devices = await navigator.mediaDevices.enumerateDevices().catch(() => []);
      const cameras = devices.filter((device) => device.kind === 'videoinput');
      const labelPattern = facing === 'user'
        ? /front|user|fac(e|ing)/i
        : /back|rear|environment|world/i;
      const selectedCamera = cameras.find((device) => labelPattern.test(device.label))
        || cameras.find((device) => device.deviceId !== previousDeviceId);
      coverCameraStream?.getTracks().forEach((track) => track.stop());
      setCoverCameraStream(null);
      await new Promise((resolve) => window.setTimeout(resolve, 400));

      let stream: MediaStream | null = null;
      if (selectedCamera?.deviceId) {
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: { deviceId: { exact: selectedCamera.deviceId }, width: { ideal: 640 }, height: { ideal: 480 } },
            audio: false,
          });
        } catch (deviceError) {
          console.warn('[Tok Fxe Live] Exact cover camera unavailable; enforcing facingMode:', deviceError);
        }
      }
      if (!stream) {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { exact: facing }, width: { ideal: 640 }, height: { ideal: 480 } },
          audio: false,
        });
      }
      if (!stream.getVideoTracks().length) {
        stream.getTracks().forEach((track) => track.stop());
        throw new Error('NO_VIDEO_TRACK');
      }
      // Closing the dialog or switching lenses while permission is pending must
      // not leave a newly acquired camera stream running in the background.
      if (
        requestId !== coverCameraRequestRef.current
        || !isSetupLiveModalOpenRef.current
      ) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      setCoverFacingMode(facing);
      setCoverCameraStream(stream);
    } catch (error) {
      console.error('[Tok Fxe Live] Cover camera failed:', error);
      const name = error instanceof Error ? error.name : '';
      showToast(name === 'NotAllowedError'
        ? 'اسمح لـ Tokfxe باستخدام الكاميرا من أذونات المتصفح.'
        : 'تعذر تشغيل كاميرا غلاف البث. تحقق من الأذونات ثم حاول مجدداً.');
    }
  };

  const captureCoverPhoto = () => {
    const video = coverVideoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) {
      showToast('انتظر ظهور معاينة الكاميرا ثم التقط الصورة.');
      return;
    }
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const context = canvas.getContext('2d');
    if (!context) {
      showToast('تعذر تجهيز صورة الغلاف.');
      return;
    }
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    setCoverUrl(canvas.toDataURL('image/jpeg', 0.9));
    stopCoverCamera();
    showToast('تم التقاط صورة غلاف البث.');
  };

  if (!isSetupLiveModalOpen) return null;

  const categories = [
    'سوالف ومواهب',
    'ألعاب وجيمنج',
    'طبخ ومشروبات',
    'موسيقى وغناء',
    'تقنية وتصميم',
  ];

  const handleClose = () => {
    stopCoverCamera();
    setIsSetupLiveModalOpen(false);
  };

  const handleStart = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    stopCoverCamera();
    try {
      let persistentCoverUrl = coverUrl || userProfile.avatar;
      if (persistentCoverUrl.startsWith('data:image/') && currentUser?.uid) {
        const imageBlob = await fetch(persistentCoverUrl).then((response) => response.blob());
        const uploaded = await uploadMediaToStorage(
          new File([imageBlob], `live-cover-${Date.now()}.jpg`, { type: 'image/jpeg' }),
          'photos',
          currentUser.uid,
        );
        persistentCoverUrl = uploaded.downloadUrl;
      }
      // The broadcast must use the same physical lens selected in the preview.
      await startBroadcasting({
        title,
        category,
        coverUrl: persistentCoverUrl,
        allowComments,
        facingMode: coverFacingMode,
      });
      if (inviteGuestAfterStart) {
        setIsSetupLiveModalOpen(false);
        setIsInviteGuestDrawerOpen(true);
      }
    } catch (error) {
      console.error('[Tok Fxe Live] Cover upload failed:', error);
      showToast(error instanceof Error ? error.message : 'تعذر حفظ صورة غلاف البث.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center overflow-y-auto bg-black/10 p-0 animate-in fade-in duration-200">
      <div className="relative isolate flex min-h-[100dvh] w-full max-w-none flex-col justify-between overflow-y-auto bg-transparent px-3 pb-[max(1rem,env(safe-area-inset-bottom))] pt-[max(1rem,env(safe-area-inset-top))] text-right animate-in fade-in duration-200">
        {coverCameraStream && <video ref={coverVideoRef} autoPlay playsInline muted className="fixed inset-0 z-0 h-full w-full object-cover" aria-label="معاينة كاميرا البث" />}
        <div className="pointer-events-none fixed inset-0 z-[1] bg-gradient-to-b from-black/35 via-transparent to-black/65" />
        <div className="relative z-10 flex flex-1 flex-col justify-between gap-4">
        {/* Header */}
        <div className="flex items-center justify-between rounded-2xl border border-white/10 bg-black/25 px-3 py-2 backdrop-blur-md">
          <button
            onClick={handleClose}
            className="w-8 h-8 rounded-full flex items-center justify-center text-slate-400 hover:text-white"
          >
            <X className="w-5 h-5" />
          </button>
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-bold text-white font-heading">إعداد البث المباشر</h3>
            <span className="w-2.5 h-2.5 rounded-full bg-red-500 animate-ping" />
          </div>
        </div>

        <form onSubmit={handleStart} className="flex flex-1 flex-col justify-end gap-3 pb-2">
          {/* Cover & Title Block */}
          <div className="flex items-start gap-3 rounded-2xl border border-white/15 bg-black/35 p-3 shadow-lg backdrop-blur-xl">
            <div className="relative w-16 h-20 rounded-xl overflow-hidden bg-slate-800 shrink-0 border border-white/20">
              <button
                type="button"
                onClick={() => void startCoverCamera()}
                className="absolute inset-0 z-10 flex items-center justify-center bg-black/30 text-white/90"
                aria-label="التقاط صورة غلاف البث بالكاميرا"
                title="التقاط صورة غلاف البث"
              >
                <Camera className="h-5 w-5" />
              </button>
              <img
                src={coverUrl || userProfile.avatar}
                alt="غلاف البث"
                className="h-full w-full object-cover"
              />
            </div>

            <div className="flex-1">
              <label className="text-[11px] font-bold text-slate-300 block mb-1">
                عنوان البث المباشر
              </label>
              <textarea
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                rows={2}
                placeholder="اكتب عنواناً جذاباً لمشاهديك..."
                className="w-full bg-black/40 border border-white/15 rounded-xl px-2.5 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-[#00F2FE] resize-none"
                required
              />
            </div>
          </div>

          <div className="space-y-2 rounded-2xl border border-white/10 bg-black/25 p-2 backdrop-blur-md">
            <div className="flex items-center justify-between text-xs font-bold text-slate-200">
              <span>معاينة الكاميرا قبل بدء البث</span>
              <span className={coverCameraStream ? 'text-emerald-400' : 'text-amber-300'}>
                {coverCameraStream ? 'الكاميرا تعمل' : 'بانتظار إذن الكاميرا'}
              </span>
            </div>
            {!coverCameraStream && (
              <div className="flex min-h-12 items-center justify-center rounded-xl bg-black/25 text-xs text-white/80 backdrop-blur-sm">
                ستظهر معاينة الكاميرا هنا بعد السماح بالوصول إليها.
              </div>
            )}
            <div className="flex gap-2">
              <button type="button" disabled={!coverCameraStream} onClick={captureCoverPhoto} className="flex-1 rounded-xl bg-[#FE2C55] px-3 py-2 text-xs font-bold text-white disabled:opacity-40">
                التقاط الغلاف
              </button>
              <button type="button" onClick={() => void startCoverCamera(coverFacingMode === 'user' ? 'environment' : 'user')} className="flex-1 rounded-xl bg-white/10 px-3 py-2 text-xs font-bold text-white">
                تبديل الكاميرا
              </button>
              <button type="button" onClick={stopCoverCamera} className="rounded-xl bg-white/10 px-3 py-2 text-xs font-bold text-white">
                إيقاف
              </button>
            </div>
          </div>

          {/* TikTok-style live tools */}
          <div className="space-y-2">
            <div className="text-[11px] font-bold text-slate-300">أدوات البث المباشر</div>
            <div className="grid grid-cols-4 gap-2">
              <button type="button" onClick={() => void startCoverCamera(coverFacingMode === 'user' ? 'environment' : 'user')} className="flex flex-col items-center gap-1 rounded-xl border border-white/15 bg-black/30 px-1 py-3 text-white shadow-md backdrop-blur-lg active:scale-95">
                <RefreshCw className="h-5 w-5 text-cyan-300" /><span className="text-[10px]">قلب الكاميرا</span>
              </button>
              <button type="button" onClick={() => setShowAdvancedSettings((value) => !value)} className="flex flex-col items-center gap-1 rounded-xl border border-white/15 bg-black/30 px-1 py-3 text-white shadow-md backdrop-blur-lg active:scale-95">
                <Vote className="h-5 w-5 text-amber-300" /><span className="text-[10px]">التصويت</span>
              </button>
              <button type="button" onClick={() => setInviteGuestAfterStart((value) => !value)} className={`flex flex-col items-center gap-1 rounded-xl border px-1 py-3 text-white active:scale-95 ${inviteGuestAfterStart ? 'border-[#FE2C55] bg-[#FE2C55]/20' : 'border-white/10 bg-white/5'}`}>
                <Users className="h-5 w-5 text-pink-300" /><span className="text-[10px]">العب معنا</span>
              </button>
              <button type="button" onClick={() => setShowTips((value) => !value)} className={`flex flex-col items-center gap-1 rounded-xl border px-1 py-3 text-white active:scale-95 ${showTips ? 'border-amber-400 bg-amber-400/10' : 'border-white/10 bg-white/5'}`}>
                <Lightbulb className="h-5 w-5 text-amber-300" /><span className="text-[10px]">نصائح</span>
              </button>
              <button type="button" onClick={() => setShowAdvancedSettings((value) => !value)} className="flex flex-col items-center gap-1 rounded-xl border border-white/15 bg-black/30 px-1 py-3 text-white shadow-md backdrop-blur-lg active:scale-95">
                <Settings className="h-5 w-5 text-slate-200" /><span className="text-[10px]">الإعدادات</span>
              </button>
              <button type="button" onClick={() => {
                const shareData = { title: 'Tok Fxe', text: title, url: window.location.href };
                if (navigator.share) void navigator.share(shareData).catch(() => undefined);
                else if (navigator.clipboard?.writeText) void navigator.clipboard.writeText(window.location.href).then(() => showToast('تم نسخ رابط دعوة البث.'));
                else showToast('يمكنك نسخ رابط الصفحة من المتصفح لمشاركة البث.');
              }} className="flex flex-col items-center gap-1 rounded-xl border border-white/15 bg-black/30 px-1 py-3 text-white shadow-md backdrop-blur-lg active:scale-95">
                <Share2 className="h-5 w-5 text-cyan-300" /><span className="text-[10px]">مشاركة</span>
              </button>
              <button type="button" onClick={() => setInviteGuestAfterStart(true)} className="flex flex-col items-center gap-1 rounded-xl border border-white/15 bg-black/30 px-1 py-3 text-white shadow-md backdrop-blur-lg active:scale-95">
                <Camera className="h-5 w-5 text-violet-300" /><span className="text-[10px]">كاميرا ضيف</span>
              </button>
              <button type="button" onClick={() => showToast('بث الشاشة يحتاج دعماً من المتصفح والجهاز؛ سنفعّله بعد ربط مسار مشاركة الشاشة بالبث المباشر.')} className="flex flex-col items-center gap-1 rounded-xl border border-white/15 bg-black/30 px-1 py-3 text-white shadow-md backdrop-blur-lg active:scale-95">
                <Image className="h-5 w-5 text-emerald-300" /><span className="text-[10px]">بث الشاشة</span>
              </button>
            </div>
            {showTips && (
              <div className="rounded-xl border border-amber-400/25 bg-black/55 p-3 text-[11px] leading-6 text-amber-100 backdrop-blur-xl">
                استخدم إضاءة أمامية جيدة، اختبر الصوت قبل البدء، اختر عنواناً واضحاً، وادعُ ضيفاً لزيادة التفاعل. لا تشارك معلوماتك الخاصة أثناء البث.
              </div>
            )}
            {showAdvancedSettings && (
              <div className="rounded-xl border border-white/15 bg-black/55 p-3 text-[11px] text-slate-200 backdrop-blur-xl">
                <div className="mb-2 font-bold">إعدادات وتفاعل البث</div>
                <label className="flex items-center justify-between py-1">
                  <span>السماح بتعليقات المشاهدين</span>
                  <input type="checkbox" checked={allowComments} onChange={(event) => setAllowComments(event.target.checked)} className="h-4 w-4 accent-[#FE2C55]" />
                </label>
                <label className="flex items-center justify-between py-1">
                  <span>فتح دعوة الضيوف بعد بدء البث</span>
                  <input type="checkbox" checked={inviteGuestAfterStart} onChange={(event) => setInviteGuestAfterStart(event.target.checked)} className="h-4 w-4 accent-[#FE2C55]" />
                </label>
                <p className="mt-2 text-[10px] text-slate-400">التصويت يظهر كخيار إعداد هنا؛ نشر تصويت تفاعلي مباشر لكل المشاهدين يحتاج مزامنة تصويت عبر خادم البث، ولم أفعّله كواجهة وهمية.</p>
              </div>
            )}
          </div>

          {/* Category Selector */}
          <div>
            <label className="text-[11px] font-bold text-slate-300 block mb-1.5">
              تصنيف البث
            </label>
            <div className="flex flex-wrap gap-1.5 rounded-2xl bg-black/25 p-2 backdrop-blur-md">
              {categories.map((cat) => (
                <button
                  type="button"
                  key={cat}
                  onClick={() => setCategory(cat)}
                  className={`px-3 py-1.5 rounded-full text-[11px] font-bold transition-all ${
                    category === cat
                      ? 'bg-neon-gradient text-white shadow-neon-glow'
                      : 'bg-white/5 text-slate-400 hover:text-white border border-white/10'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          {/* Privacy & Comments Options */}
          <div className="space-y-2 rounded-2xl border border-white/10 bg-black/30 p-3 backdrop-blur-lg">
            <div className="flex items-center justify-between text-xs text-slate-300">
              <div className="flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-[#00F2FE]" />
                <span>خصوصية البث</span>
              </div>
<span className="px-3 py-1 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-400 border border-emerald-500/40">
                عام للجميع 🌍
              </span>
            </div>

            <div className="flex items-center justify-between text-xs text-slate-300">
              <div className="flex items-center gap-1.5">
                <MessageSquare className="w-4 h-4 text-[#FE2C55]" />
                <span>السماح بتعليقات المشاهدين</span>
              </div>
              <input
                type="checkbox"
                checked={allowComments}
                onChange={(e) => setAllowComments(e.target.checked)}
                className="w-4 h-4 accent-[#00F2FE] cursor-pointer"
              />
            </div>
          </div>

          {/* Action Button */}
          <button
            type="submit"
            disabled={isLoading}
            className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-red-600 via-[#FE2C55] to-pink-600 text-white font-extrabold text-sm flex items-center justify-center gap-2 shadow-[0_0_20px_rgba(254,44,85,0.5)] active:scale-98 transition-all cursor-pointer"
          >
            <Radio className="w-5 h-5 animate-pulse" />
            <span>{isLoading ? 'جارِ تهيئة البث...' : 'ابدأ البث المباشر الآن 🔴'}</span>
          </button>
        </form>
        </div>
      </div>
    </div>
  );
};
