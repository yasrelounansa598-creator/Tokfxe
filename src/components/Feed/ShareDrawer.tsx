import React from 'react';
import { X, Copy, Share2, Bookmark, Download, Flag } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { createRepost } from '../../services/repostService';

export const ShareDrawer: React.FC = () => {
  const {
    activeDrawer,
    setActiveDrawer,
    showToast,
    openReportModal,
    videos,
    activeVideoIndex,
    downloadVideo,
    toggleBookmark,
    currentUser,
    userProfile,
  } = useApp();

  if (activeDrawer !== 'share') return null;
  const currentVideo = videos[activeVideoIndex];
  if (!currentVideo) return null;

  const getShareUrl = () => {
    const url = new URL(window.location.href);
    url.searchParams.set('video', currentVideo.id);
    return url.toString();
  };

  const close = () => setActiveDrawer('none');

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(getShareUrl());
      showToast('تم نسخ رابط هذا الفيديو.');
      close();
    } catch {
      showToast('تعذر النسخ تلقائياً. انسخ رابط الصفحة من شريط المتصفح.');
    }
  };

  const handleExternalShare = (target: 'whatsapp' | 'telegram' | 'native') => {
    const url = getShareUrl();
    const text = currentVideo.caption || 'شاهد هذا الفيديو على Tok Fxe';
    if (target === 'whatsapp') {
      window.open(`https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}`, '_blank', 'noopener,noreferrer');
      close();
      return;
    }
    if (target === 'telegram') {
      window.open(`https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');
      close();
      return;
    }
    if (navigator.share) {
      void navigator.share({ title: 'Tok Fxe', text, url }).then(close).catch((error: unknown) => {
        if (error instanceof Error && error.name !== 'AbortError') {
          showToast('تعذرت مشاركة الرابط من هذا الجهاز.');
        }
      });
      return;
    }
    if (!navigator.clipboard?.writeText) {
      showToast('المشاركة غير مدعومة هنا؛ انسخ رابط الصفحة من شريط المتصفح.');
      return;
    }
    void navigator.clipboard.writeText(url).then(() => {
      showToast('تم نسخ رابط الفيديو. يمكنك لصقه في القصة أو الرسالة.');
      close();
    }).catch(() => showToast('تعذر نسخ الرابط تلقائياً.'));
  };

  const handleRepost = async () => {
    if (!currentUser) {
      showToast('سجّل الدخول لإعادة نشر المحتوى.');
      return;
    }
    try {
      const created = await createRepost({
        userId: currentUser.uid,
        displayName: userProfile.name,
        username: userProfile.username,
        avatar: userProfile.avatar,
        originalPostId: currentVideo.originalPostId || currentVideo.id,
        originalAuthorId: currentVideo.creator.id,
        caption: currentVideo.caption,
      });
      showToast(created ? 'تمت إعادة النشر بنجاح.' : 'سبق أن أعدت نشر هذا المحتوى.');
      close();
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'تعذرت إعادة النشر.');
    }
  };

  const handleReport = () => {
    close();
    openReportModal('video', currentVideo.id);
  };

  const shareTargets = [
    { id: 'whatsapp', label: 'واتساب', icon: '💬', color: 'bg-[#25D366]/20 text-[#25D366] border-[#25D366]/40' },
    { id: 'telegram', label: 'تيليجرام', icon: '✈️', color: 'bg-[#0088cc]/20 text-[#0088cc] border-[#0088cc]/40' },
    { id: 'native', label: 'قصة / رسالة', icon: '🌟', color: 'bg-[#FE2C55]/20 text-[#FE2C55] border-[#FE2C55]/40' },
  ];

  const quickActions = [
    { label: 'نسخ الرابط', icon: <Copy className="w-5 h-5 text-slate-200" />, action: handleCopyLink },
    { label: 'حفظ الفيديو', icon: <Download className="w-5 h-5 text-slate-200" />, action: async () => { await downloadVideo(currentVideo); close(); } },
    { label: 'إعادة نشر', icon: <Share2 className="w-5 h-5 text-slate-200" />, action: handleRepost },
    { label: 'إضافة للمفضلة', icon: <Bookmark className="w-5 h-5 text-slate-200" />, action: () => { toggleBookmark(currentVideo.id); close(); } },
    { label: 'إبلاغ عن محتوى', icon: <Flag className="w-5 h-5 text-rose-400" />, action: handleReport },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-xs animate-in fade-in duration-200">
      <div className="absolute inset-0" onClick={close} />
      <div className="relative w-full max-w-lg bg-[#0E131F] border-t border-white/10 rounded-t-3xl p-5 shadow-2xl z-10 animate-in slide-in-from-bottom duration-250 mx-auto">
        <div className="w-12 h-1.5 bg-slate-600/60 rounded-full mx-auto mb-4" />
        <div className="flex items-center justify-between pb-3 border-b border-white/10 mb-4">
          <div className="w-6" />
          <h3 className="text-sm font-bold text-white font-heading">مشاركة مع الأصدقاء</h3>
          <button onClick={close} className="w-8 h-8 rounded-full flex items-center justify-center text-slate-400 hover:text-white" aria-label="إغلاق">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="grid grid-cols-3 gap-3 mb-6">
          {shareTargets.map((target) => (
            <button key={target.id} onClick={() => handleExternalShare(target.id as 'whatsapp' | 'telegram' | 'native')} className="flex flex-col items-center gap-1.5 group min-h-[44px]">
              <div className={`w-12 h-12 rounded-full flex items-center justify-center text-xl border transition-transform group-hover:scale-105 active:scale-95 ${target.color}`}>{target.icon}</div>
              <span className="text-[11px] text-slate-300 font-medium">{target.label}</span>
            </button>
          ))}
        </div>

        <div className="grid grid-cols-5 gap-2 pt-4 border-t border-white/10">
          {quickActions.map((action) => (
            <button key={action.label} onClick={() => void action.action()} className="flex flex-col items-center gap-1.5 group min-h-[44px]">
              <div className="w-11 h-11 rounded-full bg-white/5 border border-white/10 flex items-center justify-center transition-transform group-hover:scale-105 active:scale-95">{action.icon}</div>
              <span className="text-[11px] text-slate-400 font-medium truncate max-w-[65px]">{action.label}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
