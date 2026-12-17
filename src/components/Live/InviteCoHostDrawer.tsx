import React from 'react';
import { X, Users, UserPlus, UserCheck, UserMinus, Clock } from 'lucide-react';
import { useApp } from '../../context/AppContext';

export const InviteCoHostDrawer: React.FC = () => {
  const {
    isInviteGuestDrawerOpen,
    setIsInviteGuestDrawerOpen,
    liveGuests,
    liveViewers,
    currentUser,
    inviteGuestSlot,
    acceptGuestSlot,
    removeGuestSlot,
  } = useApp();

  if (!isInviteGuestDrawerOpen) return null;

  const acceptedGuests = liveGuests.filter((g) => g.status === 'accepted');
  const pendingRequests = liveGuests.filter((g) => g.status === 'pending' && g.direction === 'request');
  const pendingInvites = liveGuests.filter((g) => g.status === 'pending' && g.direction === 'invite');

  const excludedUids = new Set<string>([
    ...(currentUser?.uid ? [currentUser.uid] : []),
    ...liveGuests.map((g) => g.uid),
  ]);

  const viewerCandidates = liveViewers.filter(
    (v) => v.role === 'viewer' && !excludedUids.has(v.uid),
  );

  return (
    <div
      dir="rtl"
      onClick={(e) => e.stopPropagation()}
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/65 backdrop-blur-xs animate-in fade-in duration-200"
    >
      <div className="absolute inset-0" onClick={() => setIsInviteGuestDrawerOpen(false)} />

      <div className="relative w-full max-w-lg bg-[#0E1424] border-t border-white/10 rounded-t-3xl p-5 shadow-2xl z-10 animate-in slide-in-from-bottom duration-250 text-right mx-auto">
        <div className="w-12 h-1.5 bg-slate-600/60 rounded-full mx-auto mb-4" />

        <div className="flex items-center justify-between pb-3 border-b border-white/10 mb-4">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-[#00F2FE]" />
            <h3 className="text-sm font-bold text-white font-heading">إدارة الضيوف والبث المشترك</h3>
          </div>
          <button
            type="button"
            onClick={() => setIsInviteGuestDrawerOpen(false)}
            className="w-7 h-7 rounded-full flex items-center justify-center text-slate-400 hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-4 max-h-80 overflow-y-auto no-scrollbar">
          {/* Active Guests */}
          {acceptedGuests.length > 0 && (
            <div className="space-y-2">
              <p className="text-[11px] font-extrabold text-emerald-300">الضيوف على المنصة الآن ({acceptedGuests.length})</p>
              {acceptedGuests.map((guest) => (
                <div
                  key={guest.uid}
                  className="flex items-center justify-between p-3 rounded-2xl bg-emerald-500/10 border border-emerald-500/30"
                >
                  <div className="flex items-center gap-3">
                    <img
                      src={guest.photoUrl}
                      alt={guest.displayName}
                      className="w-10 h-10 rounded-full object-cover border border-emerald-400/40"
                    />
                    <div>
                      <span className="text-xs font-bold text-white block">{guest.displayName}</span>
                      <span className="text-[10px] text-slate-400 font-mono">@{guest.username}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void removeGuestSlot(guest.uid)}
                    className="px-3 py-1.5 rounded-full bg-rose-500/20 border border-rose-400/40 text-rose-200 text-xs font-bold flex items-center gap-1"
                  >
                    <UserMinus className="w-3.5 h-3.5" />
                    <span>إزالة</span>
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Pending Requests from Viewers */}
          {pendingRequests.length > 0 && (
            <div className="space-y-2">
              <p className="text-[11px] font-extrabold text-amber-300">طلبات الانضمام من المشاهدين ({pendingRequests.length})</p>
              {pendingRequests.map((req) => (
                <div
                  key={req.uid}
                  className="flex items-center justify-between p-3 rounded-2xl bg-amber-500/10 border border-amber-500/25"
                >
                  <div className="flex items-center gap-3">
                    <img
                      src={req.photoUrl}
                      alt={req.displayName}
                      className="w-10 h-10 rounded-full object-cover border border-amber-400/40"
                    />
                    <div>
                      <span className="text-xs font-bold text-white block">{req.displayName}</span>
                      <span className="text-[10px] text-slate-400 font-mono">@{req.username}</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void acceptGuestSlot(req.uid)}
                      className="px-3 py-1.5 rounded-full bg-neon-gradient text-white text-xs font-bold flex items-center gap-1"
                    >
                      <UserCheck className="w-3.5 h-3.5" />
                      <span>قبول</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void removeGuestSlot(req.uid)}
                      className="px-2.5 py-1.5 rounded-full bg-white/10 text-slate-300 text-xs font-bold"
                    >
                      رفض
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Pending Host Invites */}
          {pendingInvites.length > 0 && (
            <div className="space-y-2">
              <p className="text-[11px] font-extrabold text-cyan-300">دعوات بانتظار موافقة الضيف ({pendingInvites.length})</p>
              {pendingInvites.map((inv) => (
                <div
                  key={inv.uid}
                  className="flex items-center justify-between p-3 rounded-2xl bg-white/5 border border-white/10"
                >
                  <div className="flex items-center gap-3">
                    <img
                      src={inv.photoUrl}
                      alt={inv.displayName}
                      className="w-10 h-10 rounded-full object-cover"
                    />
                    <div>
                      <span className="text-xs font-bold text-white block">{inv.displayName}</span>
                      <span className="text-[10px] text-cyan-300 flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        بانتظار القبول
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void removeGuestSlot(inv.uid)}
                    className="px-3 py-1.5 rounded-full bg-white/10 text-slate-300 text-xs font-bold"
                  >
                    إلغاء الدعوة
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Live Room Viewers Eligible for Invite */}
          <div className="space-y-2">
            <p className="text-[11px] font-extrabold text-slate-300">دعوة مشاهد متصل الآن ({viewerCandidates.length})</p>
            {viewerCandidates.length === 0 ? (
              <p className="text-xs text-slate-400 rounded-2xl border border-dashed border-white/10 p-4 text-center">
                لا يوجد مشاهدون إضافيون متاحون للدعوة حالياً. عند دخول المشاهدين للبث يمكنك دعوتهم هنا أو قبول طلباتهم.
              </p>
            ) : (
              viewerCandidates.map((viewer) => (
                <div
                  key={viewer.identity}
                  className="flex items-center justify-between p-3 rounded-2xl bg-white/5 border border-white/10 hover:border-[#00F2FE]/40 transition-colors"
                >
                  <div className="flex items-center gap-3">
                    <img
                      src={viewer.photoUrl}
                      alt={viewer.name}
                      className="w-10 h-10 rounded-full object-cover border border-white/10"
                    />
                    <div>
                      <span className="text-xs font-bold text-white block">{viewer.name}</span>
                      <span className="text-[10px] text-slate-400 font-mono">@{viewer.username}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void inviteGuestSlot(viewer.uid)}
                    className="px-4 py-1.5 rounded-full bg-neon-gradient text-white text-xs font-bold flex items-center gap-1 shadow-sm active:scale-95 transition-transform"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>دعوة</span>
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
