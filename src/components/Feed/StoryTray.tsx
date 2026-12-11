import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Camera, Plus, X, ChevronLeft, ChevronRight, Loader2 } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { uploadMediaToStorage } from '../../services/storageService';
import { createStory, StoryItem, subscribeToActiveStories } from '../../services/storyService';

export const StoryTray: React.FC = () => {
  const { currentUser, userProfile, isAuthenticated, showToast } = useApp();
  const [stories, setStories] = useState<StoryItem[]>([]);
  const [activeStory, setActiveStory] = useState<StoryItem | null>(null);
  const [uploading, setUploading] = useState(false);
  const [caption, setCaption] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => subscribeToActiveStories(setStories), []);

  const groupedStories = useMemo(() => {
    const groups = new Map<string, StoryItem[]>();
    stories.forEach((story) => {
      const group = groups.get(story.userId) || [];
      group.push(story);
      groups.set(story.userId, group);
    });
    return Array.from(groups.values()).map((items) => items[items.length - 1]);
  }, [stories]);

  const handleCreate = async (file?: File) => {
    if (!file || !currentUser || !userProfile) return;
    const isVideo = file.type.startsWith('video/');
    if (!isVideo && !file.type.startsWith('image/')) {
      showToast('اختر صورة أو فيديو للقصة.');
      return;
    }
    setUploading(true);
    try {
      const uploaded = await uploadMediaToStorage(file, isVideo ? 'videos' : 'photos', currentUser.uid);
      await createStory({
        userId: currentUser.uid,
        displayName: userProfile.name || currentUser.displayName || 'مستخدم Tokfxe',
        username: userProfile.username || '',
        avatar: userProfile.avatar || '',
        mediaUrl: uploaded.downloadUrl,
        mediaType: isVideo ? 'video' : 'image',
        caption,
      });
      setCaption('');
      showToast('تم نشر قصتك، وستختفي تلقائياً بعد 24 ساعة.');
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'تعذر نشر القصة.');
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const openNext = (direction: number) => {
    if (!activeStory) return;
    const index = stories.findIndex((story) => story.id === activeStory.id);
    const next = stories[index + direction];
    if (next) setActiveStory(next);
    else setActiveStory(null);
  };

  return (
    <>
      <section className="absolute top-[4.25rem] left-0 right-0 z-20 px-3 py-2 bg-gradient-to-b from-black/45 to-transparent">
        <div className="flex items-center gap-3 overflow-x-auto no-scrollbar">
          <button
            onClick={() => isAuthenticated ? fileRef.current?.click() : showToast('سجّل الدخول لنشر قصة.')}
            disabled={uploading}
            className="shrink-0 flex flex-col items-center gap-1 w-16 text-[10px] text-white"
          >
            <span className="relative w-12 h-12 rounded-full p-[2px] bg-gradient-to-tr from-cyan-400 to-fuchsia-500">
              <span className="w-full h-full rounded-full bg-[#101522] flex items-center justify-center overflow-hidden">
                {userProfile?.avatar ? <img src={userProfile.avatar} alt="" className="w-full h-full object-cover" /> : <Camera className="w-5 h-5" />}
              </span>
              <span className="absolute -bottom-0.5 -right-0.5 w-5 h-5 rounded-full bg-cyan-400 border-2 border-[#080b12] flex items-center justify-center"><Plus className="w-3 h-3 text-black" /></span>
            </span>
            <span>{uploading ? 'جارٍ الرفع' : 'قصتك'}</span>
          </button>
          <input value={caption} onChange={(event) => setCaption(event.target.value)} maxLength={180} placeholder="تعليق قصير للقصة" className="shrink-0 w-28 bg-black/35 border border-white/15 rounded-full px-3 py-2 text-[10px] text-white placeholder:text-white/50 outline-none" aria-label="تعليق القصة" />
          {groupedStories.filter((story) => story.userId !== currentUser?.uid).map((story) => (
            <button key={story.userId} onClick={() => setActiveStory(stories.find((item) => item.userId === story.userId) || story)} className="shrink-0 flex flex-col items-center gap-1 w-16 text-[10px] text-white">
              <span className="w-12 h-12 rounded-full p-[2px] bg-gradient-to-tr from-amber-400 via-fuchsia-500 to-cyan-400">
                <img src={story.avatar || '/images/default-avatar.png'} alt="" className="w-full h-full rounded-full object-cover border-2 border-[#080b12]" />
              </span>
              <span className="w-full truncate">{story.displayName}</span>
            </button>
          ))}
          {uploading && <Loader2 className="w-5 h-5 animate-spin text-cyan-300 shrink-0" />}
        </div>
        <input ref={fileRef} type="file" accept="image/*,video/*" className="hidden" onChange={(event) => { const file = event.target.files?.[0]; if (file) void handleCreate(file); }} />
      </section>

      {activeStory && (
        <div className="fixed inset-0 z-[100] bg-black/95 flex items-center justify-center p-3" role="dialog" aria-modal="true" aria-label="عرض القصة">
          <button onClick={() => setActiveStory(null)} className="absolute top-5 right-5 z-10 p-2 rounded-full bg-black/50"><X className="w-6 h-6" /></button>
          <div className="relative w-full max-w-md h-[82vh] rounded-3xl overflow-hidden bg-slate-950">
            <div className="absolute top-0 left-0 right-0 z-10 p-4 bg-gradient-to-b from-black/70 to-transparent flex items-center gap-2">
              <img src={activeStory.avatar || '/images/default-avatar.png'} alt="" className="w-9 h-9 rounded-full object-cover" />
              <div className="min-w-0"><p className="text-sm font-bold">{activeStory.displayName}</p><p className="text-[10px] text-white/70">@{activeStory.username}</p></div>
            </div>
            {activeStory.mediaType === 'video'
              ? <video src={activeStory.mediaUrl} autoPlay playsInline controls className="w-full h-full object-contain" />
              : <img src={activeStory.mediaUrl} alt={activeStory.caption || 'قصة'} className="w-full h-full object-contain" />}
            {activeStory.caption && <p className="absolute bottom-5 inset-x-4 text-center text-sm font-semibold bg-black/50 rounded-xl p-3">{activeStory.caption}</p>}
            <button onClick={() => openNext(-1)} className="absolute left-2 top-1/2 -translate-y-1/2 p-2 rounded-full bg-black/40"><ChevronLeft /></button>
            <button onClick={() => openNext(1)} className="absolute right-2 top-1/2 -translate-y-1/2 p-2 rounded-full bg-black/40"><ChevronRight /></button>
          </div>
        </div>
      )}
    </>
  );
};
