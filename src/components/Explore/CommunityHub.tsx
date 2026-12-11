import React, { useEffect, useState } from 'react';
import { Users, Plus, Loader2, Search, MessageCircle, Send, ArrowRight, UsersRound } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  CommunityGroup, CommunityPost, CommunityPostComment, createCommunityGroup, joinCommunityGroup,
  subscribeToPublicGroups, subscribeToUserCommunityMemberships,
  subscribeToCommunityPosts, createCommunityPost,
  subscribeToCommunityPostComments, addCommunityPostComment,
} from '../../services/groupService';

export const CommunityHub: React.FC = () => {
  const { currentUser, userProfile, showToast } = useApp();
  const [groups, setGroups] = useState<CommunityGroup[]>([]);
  const [joined, setJoined] = useState<string[]>([]);
  const [search, setSearch] = useState('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [creating, setCreating] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [activeGroup, setActiveGroup] = useState<CommunityGroup | null>(null);
  const [posts, setPosts] = useState<CommunityPost[]>([]);
  const [postText, setPostText] = useState('');
  const [activePost, setActivePost] = useState<string | null>(null);
  const [comments, setComments] = useState<CommunityPostComment[]>([]);
  const [commentText, setCommentText] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => subscribeToPublicGroups(setGroups), []);
  useEffect(() => {
    if (!currentUser?.uid) {
      setJoined([]);
      return;
    }
    return subscribeToUserCommunityMemberships(currentUser.uid, setJoined);
  }, [currentUser?.uid]);
  useEffect(() => {
    if (!activeGroup) { setPosts([]); return; }
    return subscribeToCommunityPosts(activeGroup.id, setPosts);
  }, [activeGroup?.id]);
  useEffect(() => {
    if (!activeGroup || !activePost) { setComments([]); return; }
    return subscribeToCommunityPostComments(activeGroup.id, activePost, setComments);
  }, [activeGroup?.id, activePost]);

  const visibleGroups = groups.filter((group) => (group.name + ' ' + group.description).toLowerCase().includes(search.toLowerCase()));
  const isMember = (group: CommunityGroup) => joined.includes(group.id) || group.ownerId === currentUser?.uid;

  const handleCreate = async () => {
    if (!currentUser) { showToast('سجّل الدخول لإنشاء مجتمع.'); return; }
    setCreating(true);
    try {
      await createCommunityGroup({ ownerId: currentUser.uid, name, description });
      setName(''); setDescription(''); setShowCreate(false);
      showToast('تم إنشاء المجتمع وإضافتك كمسؤول.');
    } catch (error) { showToast(error instanceof Error ? error.message : 'تعذر إنشاء المجتمع.'); }
    finally { setCreating(false); }
  };

  const handleJoin = async (group: CommunityGroup) => {
    if (!currentUser) { showToast('سجّل الدخول للانضمام إلى المجتمعات.'); return; }
    try {
      const added = await joinCommunityGroup(group.id, currentUser.uid);
      setJoined((previous) => previous.includes(group.id) ? previous : [...previous, group.id]);
      showToast(added ? 'أصبحت عضواً في المجتمع.' : 'أنت عضو بالفعل.');
    } catch (error) { showToast(error instanceof Error ? error.message : 'تعذر الانضمام حالياً.'); }
  };

  const handlePost = async () => {
    if (!currentUser || !activeGroup || !isMember(activeGroup)) { showToast('انضم إلى المجتمع أولاً لنشر المحتوى.'); return; }
    setBusy(true);
    try {
      await createCommunityPost({
        groupId: activeGroup.id, userId: currentUser.uid,
        displayName: userProfile?.name || currentUser.displayName || 'عضو Tokfxe',
        username: userProfile?.username || currentUser.uid.slice(0, 12),
        avatar: userProfile?.avatar || currentUser.photoURL || '', text: postText,
      });
      setPostText(''); showToast('تم نشر منشورك في المجتمع.');
    } catch (error) { showToast(error instanceof Error ? error.message : 'تعذر نشر المنشور.'); }
    finally { setBusy(false); }
  };

  const handleComment = async () => {
    if (!currentUser || !activeGroup || !activePost) return;
    setBusy(true);
    try {
      await addCommunityPostComment({
        groupId: activeGroup.id, postId: activePost, userId: currentUser.uid,
        displayName: userProfile?.name || currentUser.displayName || 'عضو Tokfxe',
        username: userProfile?.username || currentUser.uid.slice(0, 12), text: commentText,
      });
      setCommentText('');
    } catch (error) { showToast(error instanceof Error ? error.message : 'تعذر إضافة التعليق.'); }
    finally { setBusy(false); }
  };

  return (
    <section className="rounded-2xl border border-white/10 bg-white/[0.035] p-3 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2"><Users className="w-4 h-4 text-cyan-300" /><h3 className="text-sm font-bold">مجتمعات Tokfxe</h3></div>
        {!activeGroup && <button onClick={() => setShowCreate((value) => !value)} className="text-xs rounded-full bg-cyan-400/15 text-cyan-200 px-3 py-2 flex items-center gap-1"><Plus className="w-3 h-3" /> إنشاء مجتمع</button>}
      </div>
      {activeGroup ? (
        <div className="space-y-3">
          <button onClick={() => { setActiveGroup(null); setActivePost(null); }} className="text-xs text-cyan-200 flex items-center gap-1"><ArrowRight className="w-3 h-3" /> العودة إلى المجتمعات</button>
          <div className="rounded-xl bg-cyan-500/10 border border-cyan-400/20 p-3">
            <div className="flex items-center gap-2"><UsersRound className="w-5 h-5 text-cyan-200" /><h4 className="font-bold text-sm">{activeGroup.name}</h4></div>
            <p className="text-xs text-slate-300 mt-1">{activeGroup.description || 'مجتمع لمشاركة الاهتمامات والمحتوى.'}</p>
          </div>
          {isMember(activeGroup) ? (
            <div className="flex gap-2">
              <textarea value={postText} onChange={(event) => setPostText(event.target.value)} maxLength={2000} rows={2} placeholder="شارك فكرة أو منشوراً مع أعضاء المجتمع..." className="flex-1 rounded-xl bg-white/5 border border-white/10 p-2 text-xs resize-none outline-none" />
              <button disabled={busy || !postText.trim()} onClick={() => void handlePost()} className="rounded-xl bg-cyan-500 text-black px-3 disabled:opacity-40"><Send className="w-4 h-4" /></button>
            </div>
          ) : <button onClick={() => void handleJoin(activeGroup)} className="w-full rounded-xl bg-cyan-500/15 text-cyan-200 py-2 text-xs font-bold">انضم إلى المجتمع للمشاركة</button>}
          <div className="space-y-2">
            {posts.length === 0 && <p className="text-xs text-slate-400 text-center py-4">لا توجد منشورات بعد. ابدأ أول نقاش في المجتمع.</p>}
            {posts.map((post) => <article key={post.id} className="rounded-xl bg-black/25 border border-white/10 p-3 space-y-2">
              <div className="flex items-center gap-2"><div className="min-w-0 flex-1"><p className="text-xs font-bold">{post.displayName}</p><p className="text-[10px] text-slate-500">@{post.username}</p></div><span className="text-[9px] text-slate-500">{new Date(post.createdAt).toLocaleDateString()}</span></div>
              <p className="text-xs whitespace-pre-wrap break-words">{post.text}</p>
              <button onClick={() => setActivePost(activePost === post.id ? null : post.id)} className="text-[11px] text-cyan-200 flex items-center gap-1"><MessageCircle className="w-3 h-3" /> التعليقات</button>
              {activePost === post.id && <div className="border-t border-white/10 pt-2 space-y-2">
                {comments.map((comment) => <div key={comment.id} className="rounded-lg bg-white/5 p-2"><p className="text-[10px] font-bold">{comment.displayName} <span className="font-normal text-slate-500">@{comment.username}</span></p><p className="text-xs mt-1 break-words">{comment.text}</p></div>)}
                {isMember(activeGroup) && <div className="flex gap-2"><input value={commentText} onChange={(event) => setCommentText(event.target.value)} maxLength={500} placeholder="اكتب تعليقاً..." className="flex-1 min-w-0 rounded-full bg-white/5 border border-white/10 px-3 py-2 text-xs outline-none" /><button disabled={busy || !commentText.trim()} onClick={() => void handleComment()} className="text-cyan-200 disabled:opacity-40"><Send className="w-4 h-4" /></button></div>}
              </div>}
            </article>)}
          </div>
        </div>
      ) : (
        <>
          {showCreate && <div className="rounded-xl bg-black/30 border border-white/10 p-3 space-y-2">
            <input value={name} onChange={(event) => setName(event.target.value)} maxLength={48} placeholder="اسم المجتمع" className="w-full rounded-lg bg-white/5 p-2 text-sm outline-none border border-white/10" />
            <textarea value={description} onChange={(event) => setDescription(event.target.value)} maxLength={240} placeholder="وصف المجتمع واهتماماته" className="w-full rounded-lg bg-white/5 p-2 text-sm outline-none border border-white/10 resize-none" rows={2} />
            <div className="flex gap-2"><button disabled={creating} onClick={() => void handleCreate()} className="rounded-lg bg-cyan-500 text-black font-bold text-xs px-4 py-2 disabled:opacity-50">{creating ? <Loader2 className="w-4 h-4 animate-spin" /> : 'إنشاء'}</button><button onClick={() => setShowCreate(false)} className="rounded-lg bg-white/10 text-xs px-3 py-2">إلغاء</button></div>
          </div>}
          <div className="relative"><Search className="absolute right-3 top-2.5 w-4 h-4 text-slate-500" /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="ابحث عن مجتمع..." className="w-full rounded-full bg-white/5 border border-white/10 py-2 pr-9 pl-3 text-xs outline-none" /></div>
          <div className="space-y-2">
            {visibleGroups.length === 0 && <p className="text-xs text-slate-400 text-center py-3">لا توجد مجتمعات بعد. أنشئ أول مجتمع وابدأ جمع المهتمين.</p>}
            {visibleGroups.map((group) => <div key={group.id} className="flex items-center gap-3 rounded-xl bg-black/25 p-3">
              <div className="w-10 h-10 shrink-0 rounded-xl bg-gradient-to-br from-cyan-500/30 to-fuchsia-500/30 flex items-center justify-center"><Users className="w-5 h-5 text-cyan-200" /></div>
              <button onClick={() => setActiveGroup(group)} className="min-w-0 flex-1 text-right"><p className="text-xs font-bold truncate">{group.name}</p><p className="text-[10px] text-slate-400 line-clamp-2">{group.description || 'مجتمع لمشاركة الاهتمامات والمحتوى.'}</p></button>
              <button onClick={() => isMember(group) ? setActiveGroup(group) : void handleJoin(group)} className="shrink-0 rounded-full px-3 py-2 text-[10px] font-bold bg-white/10">{isMember(group) ? 'فتح' : 'انضمام'}</button>
            </div>)}
          </div>
        </>
      )}
    </section>
  );
};
