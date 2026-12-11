import React, { useState } from 'react';
import { X, Gem, Send, ShoppingBag, Package, RefreshCw } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { GIFTS_CATALOG } from '../../data/mockData';
import { LiveGift } from '../../types';

export const GiftDrawer: React.FC = () => {
  const { isGiftDrawerOpen, setIsGiftDrawerOpen, sendLiveGift, buyGift, walletBalance, walletInventory, supporterLevel, creatorLevel, walletLoading, refreshWallet, currentUser } = useApp();
  const [selectedGift, setSelectedGift] = useState<LiveGift>(GIFTS_CATALOG[0]);
  const [activeTab, setActiveTab] = useState<'inventory' | 'shop'>('inventory');

  if (!isGiftDrawerOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-xs animate-in fade-in duration-200">
      <div className="absolute inset-0" onClick={() => setIsGiftDrawerOpen(false)} />

      <div className="relative w-full max-w-lg bg-[#0E1424] border-t border-white/10 rounded-t-3xl p-5 shadow-2xl z-10 animate-in slide-in-from-bottom duration-250 text-right mx-auto">
        {/* Grab bar */}
        <div className="w-12 h-1.5 bg-slate-600/60 rounded-full mx-auto mb-4" />

        {/* Header: wallet balance and non-cash progression */}
        <div className="flex items-center justify-between pb-3 border-b border-white/10 mb-4">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5 bg-amber-400/10 px-3 py-1 rounded-full border border-amber-400/20">
              <span className="text-xs font-bold text-amber-200 font-mono">{walletBalance === null ? '—' : walletBalance.toLocaleString('ar-DZ')}</span>
              <span className="text-[10px] text-amber-200">عملة</span>
            </div>
            <span className="text-[10px] text-cyan-200">مستوى الداعم {supporterLevel ?? '—'}</span>
            <span className="text-[10px] text-purple-200">مستوى المبدع {creatorLevel ?? '—'}</span>
          </div>

          <div className="flex items-center gap-2">
            <h3 className="text-sm font-bold text-white font-heading">مخزون الهدايا</h3>
            <button onClick={() => void refreshWallet()} disabled={walletLoading} aria-label="تحديث مخزون الهدايا" className="text-slate-400 disabled:opacity-40">
              <RefreshCw className={`h-3.5 w-3.5 ${walletLoading ? 'animate-spin' : ''}`} />
            </button>
          </div>

          <button
            onClick={() => setIsGiftDrawerOpen(false)}
            className="w-7 h-7 rounded-full flex items-center justify-center text-slate-400 hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2 mb-3 rounded-xl bg-white/5 p-1">
          <button onClick={() => setActiveTab('inventory')} className={`rounded-lg py-2 text-xs font-bold flex items-center justify-center gap-2 ${activeTab === 'inventory' ? 'bg-cyan-400/20 text-cyan-100' : 'text-slate-400'}`}>
            <Package className="w-3.5 h-3.5" /> هداياي ({Object.values(walletInventory).reduce((sum, count) => sum + count, 0)})
          </button>
          <button onClick={() => setActiveTab('shop')} className={`rounded-lg py-2 text-xs font-bold flex items-center justify-center gap-2 ${activeTab === 'shop' ? 'bg-amber-400/20 text-amber-100' : 'text-slate-400'}`}>
            <ShoppingBag className="w-3.5 h-3.5" /> متجر الهدايا
          </button>
        </div>
        {/* Gifts Grid */}
        <div className="grid grid-cols-3 gap-3 mb-5">
          {GIFTS_CATALOG.map((gift) => {
            const isSelected = selectedGift.id === gift.id;
            return (
              <button
                key={gift.id}
                onClick={() => setSelectedGift(gift)}
                className={`relative flex flex-col items-center p-3 rounded-2xl border transition-all cursor-pointer ${
                  isSelected
                    ? 'bg-white/15 border-[#00F2FE] shadow-[0_0_15px_rgba(0,242,254,0.3)] scale-105'
                    : 'bg-white/5 border-white/10 hover:bg-white/10'
                }`}
              >
                <span className="text-3xl mb-1 filter drop-shadow-md">{gift.icon}</span>
                <span className="text-xs font-bold text-white">{gift.nameAr}</span>
                <div className="flex items-center gap-1 mt-1 text-[11px] text-amber-400 font-mono">
                  {activeTab === 'inventory' ? <span>في المخزون: {walletInventory[gift.id] || 0}</span> : <><Gem className="w-3 h-3 text-[#00F2FE]" /><span>{gift.diamonds} عملة</span></>}
                </div>
              </button>
            );
          })}
        </div>

        <div className="flex items-center justify-between pt-3 border-t border-white/10">
          <div className="flex items-center gap-2">
            <span className="text-2xl">{selectedGift.icon}</span>
            <div>
              <span className="text-xs font-bold text-white block">{selectedGift.nameAr}</span>
              <span className="text-[10px] text-slate-400 font-mono">{activeTab === 'shop' ? `${selectedGift.diamonds} عملة` : `المتوفر: ${walletInventory[selectedGift.id] || 0}`}</span>
            </div>
          </div>
          {activeTab === 'shop' ? (
            <button onClick={() => void buyGift(selectedGift.id)} disabled={!currentUser || walletBalance === null || walletLoading || walletBalance < selectedGift.diamonds} className="px-5 py-2.5 rounded-full bg-amber-400 text-slate-950 text-xs font-extrabold flex items-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed">
              <ShoppingBag className="w-3.5 h-3.5" /><span>شراء وحفظ</span>
            </button>
          ) : (
            <button onClick={() => void sendLiveGift(selectedGift.id)} disabled={!currentUser || walletLoading || (walletInventory[selectedGift.id] || 0) < 1} className="px-5 py-2.5 rounded-full bg-neon-gradient text-white text-xs font-extrabold flex items-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed">
              <Send className="w-3.5 h-3.5 rotate-180" /><span>إهداء للمستخدم</span>
            </button>
          )}
        </div>
        <p className="mt-3 text-[10px] leading-5 text-slate-500">الهدية التي تشتريها تصبح ملكاً لك داخل مخزون Tokfxe. يمكنك الاحتفاظ بها أو نقلها إلى مستخدم آخر. لا تتحول إلى نقود ولا توجد رهانات أو جوائز حظ.</p>
      </div>
    </div>
  );
};
