import React, { useEffect, useState } from 'react';
import { X, Disc, Play, Bookmark, Music, Sparkles } from 'lucide-react';
import { useApp } from '../../context/AppContext';

interface FavoriteSound {
  title: string;
  author: string;
}

export const SoundDrawer: React.FC = () => {
  const {
    activeDrawer,
    setActiveDrawer,
    videos,
    activeVideoIndex,
    showToast,
    isMuted,
    toggleMute,
    setCurrentTab,
    setSelectedSound,
    currentUser,
  } = useApp();

  const currentVideo = videos[activeVideoIndex];
  const storageKey = `tokfxe_favorite_sounds_${currentUser?.uid || 'guest'}`;
  const [favoriteSounds, setFavoriteSounds] = useState<FavoriteSound[]>([]);
  const [loadedStorageKey, setLoadedStorageKey] = useState<string | null>(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      const parsed = saved ? JSON.parse(saved) : [];
      setFavoriteSounds(Array.isArray(parsed) ? parsed.filter(
        (item): item is FavoriteSound => item && typeof item.title === 'string' && typeof item.author === 'string',
      ) : []);
    } catch {
      setFavoriteSounds([]);
    } finally {
      setLoadedStorageKey(storageKey);
    }
  }, [storageKey]);

  useEffect(() => {
    if (loadedStorageKey !== storageKey) return;
    try {
      localStorage.setItem(storageKey, JSON.stringify(favoriteSounds));
    } catch {
      // Keep the in-memory favorites usable when browser storage is unavailable.
    }
  }, [favoriteSounds, loadedStorageKey, storageKey]);

  if (activeDrawer !== 'sound' || !currentVideo) return null;

  const sound = { title: currentVideo.musicTitle, author: currentVideo.musicAuthor };
  const isFavorite = favoriteSounds.some((item) => item.title === sound.title && item.author === sound.author);

  const handleUseSound = () => {
    setSelectedSound(sound);
    setActiveDrawer('none');
    setCurrentTab('create');
    showToast(`تم اختيار الصوت «${sound.title}». أضف الفيديو ثم انشره لاستخدامه.`);
  };

  const toggleFavoriteSound = () => {
    setFavoriteSounds((previous) => isFavorite
      ? previous.filter((item) => item.title !== sound.title || item.author !== sound.author)
      : [...previous, sound]);
    showToast(isFavorite ? 'تمت إزالة الصوت من المفضلة.' : 'تم حفظ الصوت في المفضلة على هذا الجهاز.');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-xs animate-in fade-in duration-200">
      <div className="absolute inset-0" onClick={() => setActiveDrawer('none')} />
      <div className="relative w-full max-w-lg bg-[#0E131F] border-t border-white/10 rounded-t-3xl p-5 shadow-2xl z-10 animate-in slide-in-from-bottom duration-250 mx-auto">
        <div className="w-12 h-1.5 bg-slate-600/60 rounded-full mx-auto mb-4" />
        <div className="flex items-center justify-between pb-3 border-b border-white/10 mb-4">
          <div className="w-6" />
          <h3 className="text-sm font-bold text-white font-heading">تفاصيل الصوت والموسيقى</h3>
          <button onClick={() => setActiveDrawer('none')} className="w-8 h-8 rounded-full flex items-center justify-center text-slate-400 hover:text-white" aria-label="إغلاق">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex items-center gap-4 p-3 bg-white/5 rounded-2xl border border-white/10 mb-5">
          <div className="relative w-16 h-16 rounded-full bg-slate-900 border-2 border-white/20 flex items-center justify-center shrink-0 shadow-lg">
            <Disc className="w-12 h-12 text-[#00F2FE] animate-spin-slow" />
            <div className="absolute w-4 h-4 rounded-full bg-[#FE2C55]" />
          </div>
          <div className="flex-1 min-w-0">
            <h4 className="text-sm font-bold text-white truncate">{sound.title}</h4>
            <p className="text-xs text-slate-400 truncate mt-0.5">{sound.author}</p>
            <div className="flex items-center gap-2 mt-2 text-[11px] text-[#00F2FE]">
              <span>الصوت المستخدم في هذا المنشور</span>
            </div>
          </div>
          <button onClick={toggleMute} className="p-2.5 rounded-full bg-white/10 text-white hover:bg-white/20 transition-colors shrink-0" title={isMuted ? 'تشغيل' : 'كتم'} aria-label={isMuted ? 'تشغيل الصوت' : 'كتم الصوت'}>
            {isMuted ? <Play className="w-4 h-4 fill-white" /> : <Music className="w-4 h-4 text-[#00F2FE]" />}
          </button>
        </div>

        <button onClick={handleUseSound} className="w-full py-3 rounded-xl bg-neon-gradient text-white font-bold text-xs flex items-center justify-center gap-2 shadow-neon-glow active:scale-98 transition-transform mb-3">
          <Sparkles className="w-4 h-4" />
          <span>استخدام هذا الصوت في فيديو جديد</span>
        </button>

        <button onClick={toggleFavoriteSound} className="w-full py-2.5 rounded-xl bg-white/5 border border-white/10 text-slate-300 font-medium text-xs flex items-center justify-center gap-2 hover:bg-white/10 transition-colors" aria-pressed={isFavorite}>
          <Bookmark className={`w-4 h-4 ${isFavorite ? 'fill-[#00F2FE] text-[#00F2FE]' : 'text-[#00F2FE]'}`} />
          <span>{isFavorite ? 'إزالة من الأصوات المفضلة' : 'إضافة إلى الأصوات المفضلة'}</span>
        </button>
      </div>
    </div>
  );
};
