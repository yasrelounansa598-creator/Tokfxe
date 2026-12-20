import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Camera, Plus, X, ChevronLeft, ChevronRight, Loader2, Heart, Music2 } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { uploadMediaToStorage } from '../../services/storageService';
import { createStory, StoryItem, subscribeToActiveStories } from '../../services/storyService';
import { ensureFirestoreConversation, sendFirestoreDirectMessage } from '../../services/messageService';
import { searchOpenMusic, type OpenMusicTrack } from '../../services/musicService';

export const StoryTray: React.FC = () => {
  const { currentUser, userProfile, isAuthenticated, showToast } = useApp();
  const [stories, setStories] = useState<StoryItem[]>([]);
  const [activeStory, setActiveStory] = useState<StoryItem | null>(null);
  const [uploading, setUploading] = useState(false);
  const [caption, setCaption] = useState('');
  const [replyText, setReplyText] = useState('');
  const [sendingReply, setSendingReply] = useState(false);
  const [storyMusicFile, setStoryMusicFile] = useState<File | null>(null);
  const [storyMusicTitle, setStoryMusicTitle] = useState('');
  const [selectedStoryOpenMusic, setSelectedStoryOpenMusic] = useState<OpenMusicTrack | null>(null);
  const [isStoryMusicLibraryOpen, setIsStoryMusicLibraryOpen] = useState(false);
  const [storyMusicQuery, setStoryMusicQuery] = useState('');
  const [storyMusicResults, setStoryMusicResults] = useState<OpenMusicTrack[]>([]);
  const [storyMusicSearchError, setStoryMusicSearchError] = useState('');
  const [isStoryMusicSearching, setIsStoryMusicSearching] = useState(false);
  const storyMusicAudioRef = useRef<HTMLAudioElement>(null);
  const musicFileRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => subscribeToActiveStories(setStories), []);

  useEffect(() => {
    const audio = storyMusicAudioRef.current;
    if (!audio) return;
    if (activeStory?.musicUrl) {
      audio.src = activeStory.musicUrl;
      void audio.play().catch(() => undefined);
    } else {
      audio.pause();
      audio.removeAttribute('src');
    }
    return () => { audio.pause(); };
  }, [activeStory?.id, activeStory?.musicUrl]);

  const groupedStories = useMemo(() => {
    const groups = new Map<string, StoryItem[]>();
    stories.forEach((story) => {
      const group = groups.get(story.userId) || [];
      group.push(story);
      groups.set(story.userId, group);
    });
    return Array.from(groups.values()).map((items) => items[items.length - 1]);
  }, [stories]);

  const searchStoryMusic = async () => {
    const query = storyMusicQuery.trim();
    if (query.length < 2) { setStoryMusicSearchError('اكتب كلمتين على الأقل للبحث.'); return; }
    setIsStoryMusicSearching(true);
    setStoryMusicSearchError('');
    try {
      const results = await searchOpenMusic(query);
      setStoryMusicResults(results);
      if (!results.length) setStoryMusicSearchError('لم نعثر على مقاطع مطابقة. جرّب كلمات أخرى.');
    } catch (error) {
      setStoryMusicSearchError(error instanceof Error ? error.message : 'تعذر البحث في المكتبة.');
    } finally {
      setIsStoryMusicSearching(false);
    }
  };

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
      const uploadedMusic = storyMusicFile
        ? await uploadMediaToStorage(storyMusicFile, 'audio', currentUser.uid)
        : null;
      await createStory({
        userId: currentUser.uid,
        displayName: userProfile.name || currentUser.displayName || 'مستخدم Tokfxe',
        username: userProfile.username || '',
        avatar: userProfile.avatar || '',
        mediaUrl: uploaded.downloadUrl,
        mediaType: isVideo ? 'video' : 'image',
        caption,
        ...(() => {
          const candidateMusicUrl = selectedStoryOpenMusic?.audioUrl || uploadedMusic?.downloadUrl;
          const musicUrl = candidateMusicUrl?.startsWith('https://') ? candidateMusicUrl : undefined;
          const musicTitle = storyMusicTitle.trim();
          return {
            ...(musicUrl ? { musicUrl } : {}),
            ...(musicTitle ? { musicTitle } : {}),
            ...(selectedStoryOpenMusic?.attribution
              ? { musicAttribution: selectedStoryOpenMusic.attribution }
              : {}),
            ...(selectedStoryOpenMusic?.sourceUrl
              ? { musicSourceUrl: selectedStoryOpenMusic.sourceUrl }
              : {}),
            ...(selectedStoryOpenMusic?.license
              ? { musicLicense: selectedStoryOpenMusic.license }
              : {}),
            ...(selectedStoryOpenMusic?.licenseUrl
              ? { musicLicenseUrl: selectedStoryOpenMusic.licenseUrl }
              : {}),
          };
        })(),
      });
      setCaption('');
      setStoryMusicFile(null);
      setStoryMusicTitle('');
      setSelectedStoryOpenMusic(null);
      showToast('تم نشر قصتك، وستختفي تلقائياً بعد 24 ساعة.');
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'تعذر نشر القصة.');
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const handleStoryReply = async () => {
    const message = replyText.trim();
    if (!activeStory || !currentUser || !message || sendingReply) return;
    if (activeStory.userId === currentUser.uid) {
      showToast('لا يمكنك الرد على قصتك الخاصة.');
      return;
    }

    setSendingReply(true);
    try {
      await ensureFirestoreConversation(currentUser.uid, activeStory.userId);
      await sendFirestoreDirectMessage(
        currentUser.uid,
        activeStory.userId,
        `رد على قصتك: ${message}`,
        activeStory.mediaType,
        activeStory.mediaUrl,
      );
      setReplyText('');
      setActiveStory(null);
      showToast('تم إرسال ردك إلى الرسائل الخاصة.');
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'تعذر إرسال الرد على القصة.');
    } finally {
      setSendingReply(false);
    }
  };

  const handleStoryReaction = async () => {
    if (!activeStory || !currentUser || sendingReply) return;
    if (activeStory.userId === currentUser.uid) return;

    setSendingReply(true);
    try {
      await ensureFirestoreConversation(currentUser.uid, activeStory.userId);
      await sendFirestoreDirectMessage(
        currentUser.uid,
        activeStory.userId,
        '❤️ تفاعلت مع قصتك.',
        activeStory.mediaType,
        activeStory.mediaUrl,
      );
      showToast('تم إرسال تفاعلك في الرسائل الخاصة.');
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'تعذر إرسال التفاعل.');
    } finally {
      setSendingReply(false);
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
          <button onClick={() => musicFileRef.current?.click()} disabled={uploading} className="shrink-0 flex items-center gap-1 rounded-full border border-cyan-300/25 bg-black/35 px-3 py-2 text-[10px] text-cyan-100"><Music2 className="h-3 w-3" />{storyMusicTitle ? 'تم اختيار الصوت' : 'موسيقى الهاتف'}</button>
          <button onClick={() => setIsStoryMusicLibraryOpen(true)} disabled={uploading} className="shrink-0 rounded-full border border-fuchsia-300/25 bg-black/35 px-3 py-2 text-[10px] text-fuchsia-100">مكتبة مجانية</button>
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
        <input ref={musicFileRef} type="file" accept="audio/*,.mp3,.m4a,.wav,.aac,.ogg" className="hidden" onChange={(event) => { const file = event.target.files?.[0]; if (!file) return; if (!file.type.startsWith('audio/') || file.size > 20 * 1024 * 1024) { showToast('اختر ملفاً صوتياً لا يتجاوز 20 ميغابايت.'); return; } setStoryMusicFile(file); setSelectedStoryOpenMusic(null); setStoryMusicTitle(file.name.replace(/\\.[^.]+$/, '')); showToast('ستُرفق الموسيقى بالقصة عند نشرها.'); }} />
      </section>

      {isStoryMusicLibraryOpen && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/85 p-4" role="dialog" aria-modal="true" aria-label="مكتبة موسيقى القصص">
          <div className="w-full max-w-md rounded-2xl border border-white/15 bg-[#101522] p-4 text-white">
            <div className="mb-3 flex items-center justify-between"><div><h3 className="font-bold">موسيقى مفتوحة الترخيص</h3><p className="mt-1 text-[10px] text-slate-400">تحقق من الترخيص وصفحة المصدر قبل النشر.</p></div><button onClick={() => setIsStoryMusicLibraryOpen(false)}><X className="h-5 w-5" /></button></div>
            <form onSubmit={(event) => { event.preventDefault(); void searchStoryMusic(); }} className="mb-3 flex gap-2"><input value={storyMusicQuery} onChange={(event) => setStoryMusicQuery(event.target.value)} placeholder="ابحث عن موسيقى..." maxLength={100} className="min-w-0 flex-1 rounded-xl bg-white/10 px-3 py-2 text-xs outline-none" /><button disabled={isStoryMusicSearching} className="rounded-xl bg-cyan-400 px-3 text-xs font-bold text-black">{isStoryMusicSearching ? 'بحث...' : 'بحث'}</button></form>
            {storyMusicSearchError && <p role="status" className="mb-2 text-[10px] text-amber-300">{storyMusicSearchError}</p>}
            <div className="max-h-[48vh] space-y-2 overflow-y-auto">{storyMusicResults.map((track) => <button key={track.id} onClick={() => { setSelectedStoryOpenMusic(track); setStoryMusicFile(null); setStoryMusicTitle(track.title); setIsStoryMusicLibraryOpen(false); showToast('تم اختيار الموسيقى المفتوحة للقصة.'); }} className="w-full rounded-xl bg-white/5 p-3 text-right"><span className="block truncate text-xs font-bold">{track.title}</span><span className="mt-1 block text-[10px] text-slate-400">{track.artist} · {track.license}</span><span className="mt-1 block text-[9px] text-cyan-200">اختيار الموسيقى</span></button>)}</div>
          </div>
        </div>
      )}

      {activeStory && (
        <div className="fixed inset-0 z-[100] bg-black/95 flex items-center justify-center p-3" role="dialog" aria-modal="true" aria-label="عرض القصة">
          <button onClick={() => setActiveStory(null)} className="absolute top-5 right-5 z-10 p-2 rounded-full bg-black/50"><X className="w-6 h-6" /></button>
          <div className="relative w-full max-w-md h-[82vh] rounded-3xl overflow-hidden bg-slate-950">
            <audio ref={storyMusicAudioRef} loop />
            <div className="absolute top-0 left-0 right-0 z-10 p-4 bg-gradient-to-b from-black/70 to-transparent flex items-center gap-2">
              <img src={activeStory.avatar || '/images/default-avatar.png'} alt="" className="w-9 h-9 rounded-full object-cover" />
              <div className="min-w-0"><p className="text-sm font-bold">{activeStory.displayName}</p><p className="text-[10px] text-white/70">@{activeStory.username}</p></div>
            </div>
            {activeStory.mediaType === 'video'
              ? <video src={activeStory.mediaUrl} autoPlay playsInline controls className="w-full h-full object-contain" />
              : <img src={activeStory.mediaUrl} alt={activeStory.caption || 'قصة'} className="w-full h-full object-contain" />}
            {activeStory.caption && <p className="absolute bottom-20 inset-x-4 text-center text-sm font-semibold bg-black/50 rounded-xl p-3">{activeStory.caption}</p>}
            {activeStory.musicAttribution && <div className="absolute bottom-16 inset-x-4 z-10 rounded-lg bg-black/70 p-2 text-[9px] text-white"><p className="line-clamp-2">{activeStory.musicAttribution}</p><div className="flex gap-3">{activeStory.musicSourceUrl && <a href={activeStory.musicSourceUrl} target="_blank" rel="noreferrer" className="text-cyan-300 underline">المصدر</a>}{activeStory.musicLicenseUrl && <a href={activeStory.musicLicenseUrl} target="_blank" rel="noreferrer" className="text-cyan-300 underline">الترخيص</a>}</div></div>}
            {activeStory.userId !== currentUser?.uid && (
              <div className="absolute bottom-3 inset-x-3 z-20 flex items-center gap-2 rounded-full bg-black/75 border border-white/20 p-2 backdrop-blur">
                {isAuthenticated ? (
                  <>
                    <button
                      onClick={() => void handleStoryReaction()}
                      disabled={sendingReply}
                      className="shrink-0 rounded-full p-2 text-rose-400 disabled:opacity-40"
                      aria-label="إرسال تفاعل قلب"
                      title="إرسال تفاعل قلب"
                    >
                      <Heart className="w-5 h-5 fill-current" />
                    </button>
                    <input
                      value={replyText}
                      onChange={(event) => setReplyText(event.target.value)}
                      onKeyDown={(event) => { if (event.key === 'Enter') void handleStoryReply(); }}
                      maxLength={500}
                      placeholder="أرسل رداً على القصة..."
                      className="min-w-0 flex-1 bg-transparent px-2 text-xs text-white outline-none placeholder:text-white/60"
                      aria-label="الرد على القصة"
                      disabled={sendingReply}
                    />
                    <button
                      onClick={() => void handleStoryReply()}
                      disabled={sendingReply || !replyText.trim()}
                      className="shrink-0 rounded-full bg-cyan-400 px-3 py-2 text-xs font-bold text-black disabled:opacity-40"
                    >
                      {sendingReply ? 'إرسال...' : 'إرسال'}
                    </button>
                  </>
                ) : (
                  <button onClick={() => showToast('سجّل الدخول للرد على القصص عبر الرسائل.')} className="w-full text-xs text-cyan-200 py-2">
                    سجّل الدخول للرد على القصة
                  </button>
                )}
              </div>
            )}
            <button onClick={() => openNext(-1)} className="absolute left-2 top-1/2 -translate-y-1/2 p-2 rounded-full bg-black/40"><ChevronLeft /></button>
            <button onClick={() => openNext(1)} className="absolute right-2 top-1/2 -translate-y-1/2 p-2 rounded-full bg-black/40"><ChevronRight /></button>
          </div>
        </div>
      )}
    </>
  );
};
