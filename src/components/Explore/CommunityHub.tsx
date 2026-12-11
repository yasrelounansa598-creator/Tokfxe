import React, { useEffect, useState } from 'react';
import { Users, Plus, X, Loader2, Search } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { CommunityGroup, createCommunityGroup, joinCommunityGroup, subscribeToPublicGroups } from '../../services/groupService';

export const CommunityHub: React.FC = () => {
  const { currentUser, userProfile, isAuthenticated, showToast } = useApp();
  const [groups, setGroups] = useState<CommunityGroup[]>([]);
  const [joined, setJoined] = useState<string[]>([]);
  const [search, setSearch] = useState('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [creating, setCreating] = useState(false);
  const [showCreate, setShowCreate] = useState(false);

  useEffect(() => subscribeToPublicGroups(setGroups), []);
  const visibleGroups = groups.filter((group) => (group.name + ' ' + group.description).toLowerCase().includes(search.toLowerCase()));

  const handleCreate = async () => {
    if (!currentUser) { showToast('سجّل الدخول لإنشاء مجتمع.'); return; }
    setCreating(true);
    try {
      await createCommunityGroup({ ownerId: currentUser.uid, name, description });
      setName(''); setDescription(''); setShowCreate(false);
      showToast('تم إنشاء المجتمع بنجاح.');
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'تعذر إنشاء المجتمع.');
    } finally { setCreating(false); }
  };

  const handleJoin = async (group: CommunityGroup) => {
    if (!currentUser) { showToast('سجّل الدخول للانضمام إلى المجتمعات.'); return; }
    try {
      const added = await joinCommunityGroup(group.id, currentUser.uid);
      setJoined((previous) => previous.includes(group.id) ? previous : [...previous, group.id]);
      showToast(added ? 'أصبحت عضواً في المجتمع.' : 'أنت عضو بالفعل.');
    } catch (error) { showToast(error instanceof Error ? error.message : 'تعذر الانضمام حالياً.'); }
  };

  return (
    <section className="rounded-2xl border border-white/10 bg-white/[0.035] p-3 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2"><Users className="w-4 h-4 text-cyan-300" /><h3 className="text-sm font-bold">مجتمعات Tokfxe</h3></div>
        <button onClick={() => setShowCreate((value) => !value)} className="text-xs rounded-full bg-cyan-400/15 text-cyan-200 px-3 py-2 flex items-center gap-1"><Plus className="w-3 h-3" /> إنشاء مجتمع</button>
      </div>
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
          <div className="min-w-0 flex-1"><p className="text-xs font-bold truncate">{group.name}</p><p className="text-[10px] text-slate-400 line-clamp-2">{group.description || 'مجتمع لمشاركة الاهتمامات والمحتوى.'}</p></div>
          <button onClick={() => void handleJoin(group)} disabled={joined.includes(group.id)} className="shrink-0 rounded-full px-3 py-2 text-[10px] font-bold bg-white/10 disabled:text-emerald-300 disabled:opacity-70">{joined.includes(group.id) ? 'منضم' : 'انضمام'}</button>
        </div>)}
      </div>
    </section>
  );
};
