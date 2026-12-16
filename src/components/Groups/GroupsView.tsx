import React, { useEffect, useMemo, useState } from 'react';
import { Users, Plus, Send, MessageCircle, Lock, Sparkles } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { CommunityGroup, CommunityPost, CommunityMessage } from '../../services/groupService';
import {
  subscribeToPublicGroups,
  subscribeToUserCommunityMemberships,
  subscribeToCommunityPosts,
  subscribeToCommunityMessages,
  sendCommunityMessage,
  createCommunityGroup,
  joinCommunityGroup,
  createCommunityPost,
} from '../../services/groupService';

export const GroupsView: React.FC = () => {
  const { currentUser, userProfile, isAuthenticated, setCurrentTab, showToast } = useApp();
  const [groups, setGroups] = useState<CommunityGroup[]>([]);
  const [memberships, setMemberships] = useState<string[]>([]);
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);
  const [posts, setPosts] = useState<CommunityPost[]>([]);
  const [messages, setMessages] = useState<CommunityMessage[]>([]);
  const [chatText, setChatText] = useState('');
  const [groupName, setGroupName] = useState('');
  const [groupDescription, setGroupDescription] = useState('');
  const [postText, setPostText] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [creating, setCreating] = useState(false);
  const [posting, setPosting] = useState(false);

  useEffect(() => subscribeToPublicGroups((items) => {
    setGroups(items);
    setSelectedGroupId((current) => current && items.some((item) => item.id === current) ? current : items[0]?.id || null);
  }), []);

  useEffect(() => {
    if (!currentUser?.uid) {
      setMemberships([]);
      return;
    }
    return subscribeToUserCommunityMemberships(currentUser.uid, setMemberships);
  }, [currentUser?.uid]);

  useEffect(() => {
    if (!selectedGroupId) {
      setPosts([]);
      return;
    }
    return subscribeToCommunityPosts(selectedGroupId, setPosts);
  }, [selectedGroupId]);

  useEffect(() => {
    if (!selectedGroupId) {
      setMessages([]);
      return;
    }
    return subscribeToCommunityMessages(selectedGroupId, setMessages);
  }, [selectedGroupId]);

  const selectedGroup = useMemo(
    () => groups.find((group) => group.id === selectedGroupId) || null,
    [groups, selectedGroupId],
  );
  const isMember = Boolean(selectedGroupId && memberships.includes(selectedGroupId));

  const handleJoin = async (group: CommunityGroup) => {
    if (!isAuthenticated || !currentUser?.uid) {
      showToast('سجّل الدخول للانضمام إلى المجموعة.');
      setCurrentTab('auth');
      return;
    }
    try {
      const joined = await joinCommunityGroup(group.id, currentUser.uid);
      showToast(joined ? 'انضممت إلى المجموعة بنجاح.' : 'أنت عضو بالفعل في هذه المجموعة.');
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'تعذر الانضمام إلى المجموعة.');
    }
  };

  const handleCreateGroup = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!isAuthenticated || !currentUser?.uid) {
      setCurrentTab('auth');
      return;
    }
    setCreating(true);
    try {
      await createCommunityGroup({ ownerId: currentUser.uid, name: groupName, description: groupDescription });
      setGroupName('');
      setGroupDescription('');
      setShowCreate(false);
      showToast('تم إنشاء المجموعة العامة.');
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'تعذر إنشاء المجموعة.');
    } finally {
      setCreating(false);
    }
  };

  const handleSendMessage = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedGroup || !currentUser?.uid || !isMember || !chatText.trim()) return;
    try {
      await sendCommunityMessage({
        groupId: selectedGroup.id,
        userId: currentUser.uid,
        displayName: userProfile.name,
        username: userProfile.username,
        avatar: userProfile.avatar,
        text: chatText,
      });
      setChatText('');
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'تعذر إرسال الرسالة.');
    }
  };

  const handleCreatePost = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedGroup || !currentUser?.uid || !isMember || !postText.trim()) return;
    setPosting(true);
    try {
      await createCommunityPost({
        groupId: selectedGroup.id,
        userId: currentUser.uid,
        displayName: userProfile.name,
        username: userProfile.username,
        avatar: userProfile.avatar,
        text: postText,
      });
      setPostText('');
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'تعذر نشر المشاركة.');
    } finally {
      setPosting(false);
    }
  };

  return (
    <main dir="rtl" className="h-full w-full overflow-y-auto bg-[#080914] px-3 pb-24 pt-4 text-white sm:px-6">
      <div className="mx-auto max-w-6xl">
        <header className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-bold text-violet-200">مجتمع Tokfxe</p>
            <h1 className="mt-1 text-2xl font-black">المجموعات العامة</h1>
            <p className="mt-1 text-xs text-slate-400">انضم إلى مجتمعات الاهتمام وشارك منشورات النقاش.</p>
          </div>
          <button onClick={() => isAuthenticated ? setShowCreate((value) => !value) : setCurrentTab('auth')} className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-l from-violet-500 to-blue-500 px-4 py-3 text-xs font-bold shadow-lg shadow-violet-950/30">
            <Plus className="h-4 w-4" /> إنشاء مجموعة
          </button>
        </header>

        {showCreate && (
          <form onSubmit={handleCreateGroup} className="mb-5 grid gap-3 rounded-2xl border border-violet-300/15 bg-white/[0.035] p-4 sm:grid-cols-[1fr_1.5fr_auto]">
            <input value={groupName} onChange={(event) => setGroupName(event.target.value)} minLength={3} maxLength={48} required placeholder="اسم المجموعة" className="min-w-0 rounded-xl border border-white/10 bg-black/20 px-3 py-3 text-sm outline-none focus:border-violet-300/50" />
            <input value={groupDescription} onChange={(event) => setGroupDescription(event.target.value)} maxLength={240} placeholder="وصف مختصر للمجموعة" className="min-w-0 rounded-xl border border-white/10 bg-black/20 px-3 py-3 text-sm outline-none focus:border-violet-300/50" />
            <button disabled={creating} className="rounded-xl bg-violet-500 px-4 py-3 text-xs font-bold disabled:opacity-50">{creating ? 'جارٍ الإنشاء…' : 'إنشاء الآن'}</button>
          </form>
        )}

        <div className="grid items-start gap-4 lg:grid-cols-[minmax(260px,.8fr)_minmax(0,1.6fr)]">
          <aside className="space-y-2">
            {groups.length === 0 ? (
              <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-6 text-center">
                <Users className="mx-auto h-8 w-8 text-violet-200" />
                <p className="mt-3 text-sm font-bold">لا توجد مجموعات عامة بعد</p>
                <p className="mt-1 text-xs leading-6 text-slate-400">يمكنك إنشاء أول مجموعة وبدء مجتمع جديد.</p>
              </div>
            ) : groups.map((group) => (
              <button key={group.id} onClick={() => setSelectedGroupId(group.id)} className={`w-full rounded-2xl border p-4 text-right transition ${selectedGroupId === group.id ? 'border-violet-300/40 bg-violet-400/10' : 'border-white/10 bg-white/[0.025] hover:bg-white/[0.05]'}`}>
                <span className="flex items-center justify-between gap-2">
                  <strong className="text-sm">{group.name}</strong>
                  {memberships.includes(group.id) ? <span className="text-[10px] text-emerald-300">عضو</span> : <span className="text-[10px] text-slate-500">عامة</span>}
                </span>
                <span className="mt-2 block text-xs leading-6 text-slate-400">{group.description || 'مجموعة عامة للنقاش وتبادل الاهتمامات.'}</span>
              </button>
            ))}
          </aside>

          <section className="min-h-[420px] rounded-3xl border border-white/10 bg-gradient-to-br from-[#14172e] to-[#0d1020] p-4 sm:p-5">
            {selectedGroup ? (
              <>
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/10 pb-4">
                  <div>
                    <div className="flex items-center gap-2"><Users className="h-5 w-5 text-violet-200" /><h2 className="text-lg font-black">{selectedGroup.name}</h2></div>
                    <p className="mt-2 text-xs leading-6 text-slate-400">{selectedGroup.description}</p>
                  </div>
                  {!isMember && <button onClick={() => handleJoin(selectedGroup)} className="rounded-xl border border-violet-300/25 bg-violet-400/10 px-4 py-2 text-xs font-bold text-violet-100">انضمام للمجموعة</button>}
                </div>

                {isMember ? (
                  <form onSubmit={handleCreatePost} className="my-4 flex gap-2">
                    <input value={postText} onChange={(event) => setPostText(event.target.value)} maxLength={2000} required placeholder="اكتب مشاركة للمجموعة…" className="min-w-0 flex-1 rounded-xl border border-white/10 bg-black/20 px-3 py-3 text-sm outline-none focus:border-violet-300/50" />
                    <button disabled={posting || !postText.trim()} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-violet-500 to-blue-500 disabled:opacity-40" aria-label="نشر"><Send className="h-4 w-4" /></button>
                  </form>
                ) : (
                  <div className="my-4 flex items-center gap-2 rounded-xl border border-white/10 bg-black/20 p-3 text-xs text-slate-400"><Lock className="h-4 w-4 shrink-0" /> انضم إلى المجموعة للمشاركة في النقاش.</div>
                )}

                <div className="space-y-3">
                  {posts.length === 0 ? (
                    <div className="py-12 text-center"><MessageCircle className="mx-auto h-8 w-8 text-slate-600" /><p className="mt-3 text-sm font-bold text-slate-300">لا توجد مشاركات بعد</p><p className="mt-1 text-xs text-slate-500">كن أول من يبدأ النقاش.</p></div>
                  ) : posts.map((post) => (
                    <article key={post.id} className="rounded-2xl border border-white/10 bg-black/20 p-4">
                      <div className="flex items-center gap-2">
                        <div className="flex h-8 w-8 items-center justify-center overflow-hidden rounded-full bg-violet-400/15 text-xs font-bold text-violet-100">{post.avatar ? <img src={post.avatar} alt="" className="h-full w-full object-cover" /> : post.displayName.slice(0,1)}</div>
                        <div><p className="text-xs font-bold">{post.displayName}</p><p className="text-[10px] text-slate-500">@{post.username}</p></div>
                      </div>
                      <p className="mt-3 whitespace-pre-wrap text-sm leading-7 text-slate-200">{post.text}</p>
                      <p className="mt-3 text-[10px] text-slate-500">{new Date(post.createdAt).toLocaleString('ar-DZ')}</p>
                    </article>
                  ))}
                </div>
                <section className="mt-6 overflow-hidden rounded-2xl border border-violet-300/15 bg-black/20">
                  <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
                    <div><h3 className="text-sm font-extrabold">الدردشة العامة</h3><p className="mt-1 text-[10px] text-slate-500">رسائل المجموعة المباشرة</p></div>
                    <span className="rounded-full bg-violet-400/10 px-2 py-1 text-[10px] text-violet-200">عام</span>
                  </div>
                  <div className="max-h-72 space-y-3 overflow-y-auto p-4">
                    {messages.length === 0 ? <p className="py-8 text-center text-xs text-slate-500">لا توجد رسائل بعد. ابدأ المحادثة.</p> : messages.map((message) => (
                      <article key={message.id} className="flex items-start gap-2">
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full bg-violet-400/15 text-xs text-violet-100">{message.avatar ? <img src={message.avatar} alt="" className="h-full w-full object-cover" /> : message.displayName.slice(0,1)}</div>
                        <div className="min-w-0 flex-1 rounded-2xl bg-white/[0.045] px-3 py-2">
                          <div className="flex flex-wrap items-center justify-between gap-2"><span className="text-[11px] font-bold">{message.displayName}</span><time className="text-[9px] text-slate-500">{new Date(message.createdAt).toLocaleTimeString('ar-DZ', { hour: '2-digit', minute: '2-digit' })}</time></div>
                          <p className="mt-1 whitespace-pre-wrap break-words text-xs leading-6 text-slate-200">{message.text}</p>
                        </div>
                      </article>
                    ))}
                  </div>
                  {isMember ? (
                    <form onSubmit={handleSendMessage} className="flex gap-2 border-t border-white/10 p-3">
                      <input value={chatText} onChange={(event) => setChatText(event.target.value)} maxLength={1000} required placeholder="اكتب رسالة للمجموعة…" className="min-w-0 flex-1 rounded-xl border border-white/10 bg-[#080914] px-3 py-3 text-xs outline-none focus:border-violet-300/50" />
                      <button disabled={!chatText.trim()} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-violet-500 to-blue-500 disabled:opacity-40" aria-label="إرسال الرسالة"><Send className="h-4 w-4" /></button>
                    </form>
                  ) : <p className="border-t border-white/10 p-3 text-center text-[11px] text-slate-500">انضم إلى المجموعة لإرسال الرسائل.</p>}
                </section>
              </>
            ) : (
              <div className="flex min-h-[380px] flex-col items-center justify-center text-center">
                <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-violet-400/10 text-violet-200"><Sparkles className="h-7 w-7" /></div>
                <h2 className="mt-4 text-base font-bold">اختر مجموعة للبدء</h2>
                <p className="mt-2 max-w-xs text-xs leading-6 text-slate-400">استعرض المجموعات العامة أو أنشئ مجموعة جديدة.</p>
              </div>
            )}
          </section>
        </div>
      </div>
    </main>
  );
};
