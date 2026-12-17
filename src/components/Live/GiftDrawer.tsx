import React, { useEffect, useMemo, useState } from 'react';
import {
  X, Gem, Send, ShoppingBag, Package, RefreshCw, Sparkles,
  Crown, Gift, ShieldCheck, PackageCheck,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { GIFTS_CATALOG } from '../../data/mockData';
import { LiveGift } from '../../types';

type GiftTab = 'inventory' | 'shop';

export const GiftDrawer: React.FC = () => {
  const {
    isGiftDrawerOpen, setIsGiftDrawerOpen, sendLiveGift, buyGift, walletBalance,
    walletInventory, supporterLevel, creatorLevel, walletLoading, refreshWallet,
    currentUser, setIsWalletModalOpen, setWalletOpenOnTopUp,
  } = useApp();
  const [selectedGift, setSelectedGift] = useState<LiveGift>(GIFTS_CATALOG[0]);
  const [activeTab, setActiveTab] = useState<GiftTab>('inventory');

  const inventoryGifts = useMemo(
    () => GIFTS_CATALOG.filter((gift) => (walletInventory[gift.id] || 0) > 0),
    [walletInventory],
  );
  const inventoryCount = useMemo(
    () => Object.values(walletInventory).reduce((total, count) => total + count, 0),
    [walletInventory],
  );
  const selectedCount = walletInventory[selectedGift.id] || 0;
  const visibleGifts = activeTab === 'inventory' ? inventoryGifts : GIFTS_CATALOG;

  useEffect(() => {
    if (
      activeTab === 'inventory' &&
      inventoryGifts.length > 0 &&
      !inventoryGifts.some((gift) => gift.id === selectedGift.id)
    ) {
      setSelectedGift(inventoryGifts[0]);
    }
  }, [activeTab, inventoryGifts, selectedGift.id]);

  if (!isGiftDrawerOpen) return null;

  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center bg-[#02040A]/75 backdrop-blur-md animate-in fade-in duration-200">
      <button type="button" aria-label="إغلاق مخزون الهدايا" onClick={() => setIsGiftDrawerOpen(false)} className="absolute inset-0 cursor-default" />
      <section dir="rtl" aria-label="مخزون ومتجر الهدايا" className="relative z-10 flex max-h-[93dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-[30px] border border-white/10 bg-[#090D18] text-right shadow-[0_-24px_90px_rgba(0,0,0,0.6)] animate-in slide-in-from-bottom duration-300 sm:rounded-t-[34px]">
        <div className="pointer-events-none absolute -right-20 -top-24 h-64 w-64 rounded-full bg-cyan-400/10 blur-[90px]" />
        <div className="pointer-events-none absolute -left-20 top-36 h-56 w-56 rounded-full bg-violet-500/10 blur-[90px]" />

        <div className="relative shrink-0 px-4 pt-3 sm:px-6">
          <div className="mx-auto mb-4 h-1.5 w-12 rounded-full bg-white/20" />
          <header className="flex items-center justify-between gap-3 border-b border-white/[0.07] pb-4">
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-violet-200/20 bg-gradient-to-br from-cyan-300/15 to-violet-400/20 text-2xl">🎁</div>
              <div className="min-w-0">
                <p className="text-[9px] font-black tracking-[0.2em] text-cyan-200/70">TOKFXE • GIFT ROOM</p>
                <h2 className="mt-0.5 truncate text-base font-black text-white">هدايا مجتمعك</h2>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <div className="rounded-xl border border-amber-200/15 bg-amber-200/[0.07] px-3 py-2 text-left">
                <p className="text-[9px] font-bold text-amber-100/60">رصيدك</p>
                <p className="mt-0.5 flex items-center gap-1 text-xs font-black text-amber-100"><Gem className="h-3 w-3" />{walletBalance === null ? '—' : walletBalance.toLocaleString('ar-DZ')}</p>
              </div>
              <button type="button" onClick={() => void refreshWallet()} disabled={walletLoading} aria-label="تحديث المحفظة" className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-slate-300 transition hover:text-white disabled:opacity-40">
                <RefreshCw className={walletLoading ? 'h-4 w-4 animate-spin' : 'h-4 w-4'} />
              </button>
              <button type="button" onClick={() => setIsGiftDrawerOpen(false)} aria-label="إغلاق" className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-slate-400 transition hover:text-white">
                <X className="h-4 w-4" />
              </button>
            </div>
          </header>

          <div className="mt-3 grid grid-cols-2 gap-2">
            <div className="flex items-center gap-2 rounded-2xl border border-cyan-200/10 bg-cyan-200/[0.045] px-3 py-2.5">
              <ShieldCheck className="h-4 w-4 shrink-0 text-cyan-200" />
              <div><p className="text-[9px] text-slate-500">مستوى الداعم</p><p className="text-[11px] font-black text-cyan-100">Lv. {supporterLevel ?? '—'}</p></div>
            </div>
            <div className="flex items-center gap-2 rounded-2xl border border-violet-200/10 bg-violet-200/[0.045] px-3 py-2.5">
              <Crown className="h-4 w-4 shrink-0 text-violet-200" />
              <div><p className="text-[9px] text-slate-500">مستوى المبدع</p><p className="text-[11px] font-black text-violet-100">Lv. {creatorLevel ?? '—'}</p></div>
            </div>
          </div>

          <nav className="mt-4 grid grid-cols-2 gap-2 rounded-2xl border border-white/[0.07] bg-white/[0.025] p-1.5" aria-label="أقسام الهدايا">
            <button type="button" onClick={() => { setActiveTab('inventory'); if (inventoryGifts[0]) setSelectedGift(inventoryGifts[0]); }} aria-pressed={activeTab === 'inventory'} className={'flex items-center justify-center gap-2 rounded-xl py-3 text-xs font-black transition ' + (activeTab === 'inventory' ? 'bg-white text-slate-950 shadow-lg' : 'text-slate-400 hover:text-white')}>
              <Package className="h-4 w-4" /> مخزوني <span className="rounded-full bg-black/10 px-1.5 py-0.5 text-[9px]">{inventoryCount}</span>
            </button>
            <button type="button" onClick={() => setActiveTab('shop')} aria-pressed={activeTab === 'shop'} className={'flex items-center justify-center gap-2 rounded-xl py-3 text-xs font-black transition ' + (activeTab === 'shop' ? 'bg-white text-slate-950 shadow-lg' : 'text-slate-400 hover:text-white')}>
              <ShoppingBag className="h-4 w-4" /> متجر الهدايا
            </button>
          </nav>
        </div>

        <div className="relative flex-1 overflow-y-auto overscroll-contain px-4 py-4 sm:px-6">
          <div className="mb-3 flex items-end justify-between gap-3">
            <div>
              <div className="flex items-center gap-1.5 text-cyan-200"><Sparkles className="h-3.5 w-3.5" /><span className="text-[9px] font-black tracking-[0.18em]">{activeTab === 'shop' ? 'GIFT STORE' : 'YOUR COLLECTION'}</span></div>
              <h3 className="mt-1 text-sm font-black text-white">{activeTab === 'shop' ? 'اختر هدية تعبّر عنك' : 'هداياك المحفوظة'}</h3>
            </div>
            <span className="text-[10px] text-slate-500">{activeTab === 'shop' ? 'اقتناء مرة واحدة • إهداء في أي وقت' : inventoryCount + ' هدية محفوظة'}</span>
          </div>

          {activeTab === 'inventory' && inventoryGifts.length === 0 ? (
            <div className="rounded-[24px] border border-dashed border-white/15 bg-white/[0.025] px-5 py-9 text-center">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-violet-300/10 text-violet-200"><Gift className="h-6 w-6" /></div>
              <h4 className="mt-3 text-sm font-black text-white">لا توجد هدايا في مخزونك بعد</h4>
              <p className="mx-auto mt-2 max-w-xs text-[10px] leading-6 text-slate-500">اقتَنِ هدية من المتجر، وستظهر هنا لتتمكن من إرسالها إلى صاحب البث.</p>
              <button type="button" onClick={() => setActiveTab('shop')} className="mt-4 rounded-xl bg-white px-5 py-2.5 text-[11px] font-black text-slate-950">تصفّح المتجر</button>
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4 sm:gap-3">
              {visibleGifts.map((gift) => {
                const isSelected = selectedGift.id === gift.id;
                const count = walletInventory[gift.id] || 0;
                const unavailable = activeTab === 'inventory' && count < 1;
                return (
                  <button
                    key={gift.id}
                    type="button"
                    onClick={() => setSelectedGift(gift)}
                    disabled={unavailable}
                    aria-pressed={isSelected}
                    className={'relative flex min-h-[132px] flex-col items-center rounded-[21px] border p-3 text-center transition duration-200 disabled:cursor-not-allowed disabled:opacity-35 ' + (isSelected ? 'border-cyan-200/60 bg-cyan-200/[0.10] shadow-[0_0_24px_rgba(34,211,238,0.10)]' : 'border-white/[0.08] bg-white/[0.035] hover:border-white/20 hover:bg-white/[0.07]')}
                  >
                    {isSelected && <span className="absolute left-2 top-2 h-1.5 w-1.5 rounded-full bg-cyan-200 shadow-[0_0_10px_rgba(34,211,238,0.9)]" />}
                    <span className="text-3xl drop-shadow-lg sm:text-4xl">{gift.icon}</span>
                    <span className="mt-2 line-clamp-2 text-[10px] font-black leading-4 text-white">{gift.nameAr}</span>
                    <span className="mt-1.5 inline-flex items-center gap-1 text-[9px] font-bold text-amber-200">
                      {activeTab === 'shop' ? <><Gem className="h-3 w-3" />{gift.diamonds.toLocaleString('ar-DZ')} عملة</> : 'المخزون: ' + count}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {walletLoading && <div className="mt-3 flex items-center gap-2 rounded-xl border border-cyan-200/10 bg-cyan-200/[0.05] p-3 text-[10px] text-cyan-100"><RefreshCw className="h-3.5 w-3.5 animate-spin" /> جارٍ تحديث بيانات المخزون...</div>}
        </div>

        <footer className="relative shrink-0 border-t border-white/[0.08] bg-[#090D18]/95 px-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-3 sm:px-6">
          <div className="mb-3 flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.05] text-3xl">{selectedGift.icon}</div>
              <div className="min-w-0">
                <p className="truncate text-xs font-black text-white">{selectedGift.nameAr}</p>
                <p className="mt-1 text-[10px] text-slate-500">{activeTab === 'shop' ? selectedGift.diamonds.toLocaleString('ar-DZ') + ' عملة' : 'المتاح للإهداء: ' + selectedCount}</p>
              </div>
            </div>
            {activeTab === 'shop' && <span className="shrink-0 text-[10px] font-bold text-amber-200">شراء وحفظ</span>}
            {activeTab === 'inventory' && <span className="shrink-0 text-[10px] font-bold text-cyan-200">إرسال هدية</span>}
          </div>
          {activeTab === 'shop' ? (
            <button type="button" onClick={() => {
              if (walletBalance !== null && walletBalance < selectedGift.diamonds) {
                setIsGiftDrawerOpen(false);
                setWalletOpenOnTopUp(true);
                setIsWalletModalOpen(true);
                return;
              }
              void buyGift(selectedGift.id);
            }} disabled={!currentUser || walletBalance === null || walletLoading} className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-l from-cyan-300 to-violet-300 px-5 py-3.5 text-xs font-black text-slate-950 shadow-[0_10px_35px_rgba(34,211,238,0.12)] transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-35">
              <ShoppingBag className="h-4 w-4" />
              {!currentUser ? 'سجّل الدخول للشراء' : walletBalance !== null && walletBalance < selectedGift.diamonds ? 'شحن العملات لشراء الهدية' : 'اقتناء الهدية وحفظها'}
            </button>
          ) : (
            <button type="button" onClick={() => void sendLiveGift(selectedGift.id)} disabled={!currentUser || walletLoading || selectedCount < 1} className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-l from-cyan-300 to-violet-300 px-5 py-3.5 text-xs font-black text-slate-950 shadow-[0_10px_35px_rgba(34,211,238,0.12)] transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-35">
              <Send className="h-4 w-4 rotate-180" /> إرسال الهدية إلى صاحب البث
            </button>
          )}
          <p className="mt-2 text-center text-[9px] leading-5 text-slate-500">الهدايا رقمية ومحفوظة داخل Tokfxe. لا تتحول إلى نقود ولا توجد رهانات أو جوائز حظ.</p>
        </footer>
      </section>
    </div>
  );
};
