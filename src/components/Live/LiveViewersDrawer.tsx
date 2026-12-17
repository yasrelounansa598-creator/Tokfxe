import React from 'react';
import { Ban, Flag, Shield, UserPlus, UserMinus, Users, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';

interface LiveViewersDrawerProps {
  isOpen: boolean;
  onClose: () => void;
}

export const LiveViewersDrawer: React.FC<LiveViewersDrawerProps> = ({ isOpen, onClose }) => {
  const {
    liveViewers,
    isBroadcasting,
    currentUser,
    inviteGuestSlot,
    removeGuestSlot,
    banUserInLive,
    reportTargetInLive,
  } = useApp();

  if (!isOpen) return null;

  return (
    <div
      dir="rtl"
      onClick={(e) => e.stopPropagation()}
      className="fixed inset-0 z-[70] flex items-end justify-center bg-black/70 backdrop-blur-xs animate-in fade-in duration-200"
    >
      <div className="absolute inset-0" onClick={onClose} />
      <div className="relative z-10 w-full max-w-lg rounded-t-3xl border-t border-white/15 bg-[#0E1424] p-5 text-right shadow-2xl animate-in slide-in-from-bottom duration-200">
        <div className="mx-auto mb-4 h-1.5 w-12 rounded-full bg-slate-600/60" />

        <div className="flex items-center justify-between pb-3 border-b border-white/10 mb-3">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-emerald-400" />
            <h3 className="text-sm font-extrabold text-white">المتواجدون في البث ({liveViewers.length})</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-7 h-7 rounded-full flex items-center justify-center text-slate-400 hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-2 max-h-72 overflow-y-auto no-scrollbar">
          {liveViewers.length === 0 ? (
            <p className="text-xs text-slate-400 text-center py-6">لا يوجد مشاركون متصلون حالياً.</p>
          ) : (
            liveViewers.map((viewer) => {
              const isSelf = viewer.uid === currentUser?.uid || viewer.isLocal;
              return (
                <div
                  key={viewer.identity}
                  className="flex items-center justify-between gap-2 rounded-2xl bg-white/5 border border-white/10 px-3 py-2.5"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <img
                      src={viewer.photoUrl}
                      alt={viewer.name}
                      className="w-10 h-10 rounded-full object-cover border border-white/15 shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-bold text-white truncate">{viewer.name}</span>
                        {viewer.role === 'host' && (
                          <span className="px-2 py-0.5 rounded-full bg-cyan-500/20 text-[#00F2FE] text-[9px] font-bold">
                            المضيف
                          </span>
                        )}
                        {viewer.role === 'guest' && (
                          <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 text-[9px] font-bold">
                            ضيف
                          </span>
                        )}
                      </div>
                      <span className="text-[10px] text-slate-400 font-mono">@{viewer.username}</span>
                    </div>
                  </div>

                  {!isSelf && (
                    <div className="flex items-center gap-1.5 shrink-0">
                      {isBroadcasting && viewer.role === 'viewer' && (
                        <button
                          type="button"
                          onClick={() => void inviteGuestSlot(viewer.uid)}
                          className="p-2 rounded-xl bg-cyan-500/15 text-[#00F2FE] hover:bg-cyan-500/25"
                          title="دعوة كضيف"
                        >
                          <UserPlus className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {isBroadcasting && viewer.role === 'guest' && (
                        <button
                          type="button"
                          onClick={() => void removeGuestSlot(viewer.uid)}
                          className="p-2 rounded-xl bg-amber-500/15 text-amber-300 hover:bg-amber-500/25"
                          title="إزالة من الضيوف"
                        >
                          <UserMinus className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {isBroadcasting && viewer.role !== 'host' && (
                        <button
                          type="button"
                          onClick={() => void banUserInLive(viewer.uid)}
                          className="p-2 rounded-xl bg-rose-500/15 text-rose-300 hover:bg-rose-500/25"
                          title="حظر وإبعاد"
                        >
                          <Ban className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {viewer.role !== 'host' && (
                        <button
                          type="button"
                          onClick={() =>
                            void reportTargetInLive({
                              targetUid: viewer.uid,
                              reason: 'سلوك مخالف أثناء البث المباشر',
                            })
                          }
                          className="p-2 rounded-xl bg-white/10 text-slate-300 hover:text-white"
                          title="إبلاغ"
                        >
                          <Flag className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        <div className="mt-3 pt-2 border-t border-white/10 flex items-center gap-1.5 text-[10px] text-slate-400">
          <Shield className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          <span>القائمة متزامنة مباشرة مع المشاركين المتصلين بغرفة LiveKit.</span>
        </div>
      </div>
    </div>
  );
};
