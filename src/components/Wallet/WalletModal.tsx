import React, { useEffect, useMemo, useState } from 'react';
import {
  X, Coins, ShoppingBag, History, ArrowDownLeft, ArrowUpRight,
  RefreshCw, Gem, Package, Sparkles, Crown, ShieldCheck, WalletCards,
  Star, Zap, Gift, PackageCheck, CreditCard,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { GIFTS_CATALOG } from '../../data/mockData';
import { ManualPaymentPanel } from './ManualPaymentPanel';

type WalletTab = 'store' | 'inventory' | 'history' | 'topup';
type GiftFilter = 'all' | 'starter' | 'premium' | 'legendary';

const formatNumber = (value: number): string => value.toLocaleString('ar-DZ');

const getGiftTier = (price: number): GiftFilter => {
  if (price >= 500) return 'legendary';
  if (price >= 99) return 'premium';
  return 'starter';
};

export const WalletModal: React.FC = () => {
  const {
    isWalletModalOpen, setIsWalletModalOpen, walletTransactions, walletBalance,
    walletInventory, supporterLevel, creatorLevel, supporterXp, creatorXp,
    buyGift, walletLoading, walletError, refreshWallet, currentUser,
    walletOpenOnTopUp, setWalletOpenOnTopUp,
  } = useApp();
  const [activeTab, setActiveTab] = useState<WalletTab>('store');
  useEffect(() => {
    if (isWalletModalOpen && walletOpenOnTopUp) {
      setActiveTab('topup');
      setWalletOpenOnTopUp(false);
    }
  }, [isWalletModalOpen, walletOpenOnTopUp, setWalletOpenOnTopUp]);
  const [activeFilter, setActiveFilter] = useState<GiftFilter>('all');

  const ownedGiftCount = useMemo(
    () => Object.values(walletInventory).reduce((total, count) => total + count, 0),
    [walletInventory],
  );
  const visibleGifts = useMemo(
    () => GIFTS_CATALOG.filter((gift) => activeFilter === 'all' || getGiftTier(gift.diamonds) === activeFilter),
    [activeFilter],
  );

  const supporterTitle = supporterLevel === null ? 'بانتظار البيانات' : supporterLevel >= 20 ? 'داعم أسطوري' : supporterLevel >= 10 ? 'داعم ذهبي' : supporterLevel >= 5 ? 'داعم فضي' : 'داعم جديد';
  const creatorTitle = creatorLevel === null ? 'بانتظار البيانات' : creatorLevel >= 20 ? 'مبدع أسطوري' : creatorLevel >= 10 ? 'مبدع ذهبي' : creatorLevel >= 5 ? 'مبدع مميز' : 'مبدع صاعد';

  if (!isWalletModalOpen) return null;

  const tabs: Array<{ id: WalletTab; label: string; icon: React.ReactNode }> = [
    { id: 'store', label: 'المتجر', icon: <ShoppingBag className="h-4 w-4" /> },
    { id: 'inventory', label: 'مخزوني', icon: <Package className="h-4 w-4" /> },
    { id: 'history', label: 'العمليات', icon: <History className="h-4 w-4" /> },
    { id: 'topup', label: 'شحن العملات', icon: <CreditCard className="h-4 w-4" /> },
  ];

  return (
    <div className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-[#02040A]/85 p-0 sm:p-4 backdrop-blur-xl animate-in fade-in duration-200">
      <button type="button" aria-label="إغلاق المحفظة" onClick={() => setIsWalletModalOpen(false)} className="absolute inset-0 cursor-default" />
      <section dir="rtl" aria-label="متجر ومحفظة Tokfxe" className="relative flex max-h-[94dvh] w-full max-w-5xl flex-col overflow-hidden rounded-t-[30px] border border-white/10 bg-[#090D18] text-right shadow-[0_30px_120px_rgba(0,0,0,0.65)] sm:max-h-[90dvh] sm:rounded-[32px]">
        <div className="pointer-events-none absolute -right-28 -top-36 h-80 w-80 rounded-full bg-cyan-500/10 blur-[100px]" />
        <div className="pointer-events-none absolute -left-28 top-52 h-80 w-80 rounded-full bg-violet-600/10 blur-[110px]" />

        <header className="relative flex shrink-0 items-center justify-between border-b border-white/[0.07] px-4 py-4 sm:px-7">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-cyan-300/20 bg-gradient-to-br from-cyan-300/20 to-violet-500/20 text-cyan-200 shadow-[0_0_28px_rgba(34,211,238,0.12)]">
              <WalletCards className="h-5 w-5" />
            </div>
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.24em] text-cyan-200/70">TOKFXE • SOCIAL VALUE</p>
              <h2 className="mt-0.5 text-lg font-black text-white sm:text-xl">المتجر والمحفظة</h2>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => void refreshWallet()} disabled={walletLoading} className="flex h-10 items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-3 text-xs font-bold text-slate-300 transition hover:border-cyan-300/30 hover:text-white disabled:opacity-40">
              <RefreshCw className={walletLoading ? 'h-4 w-4 animate-spin' : 'h-4 w-4'} />
              <span className="hidden sm:inline">تحديث البيانات</span>
            </button>
            <button type="button" onClick={() => setIsWalletModalOpen(false)} aria-label="إغلاق" className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-slate-400 transition hover:border-rose-400/30 hover:text-white">
              <X className="h-5 w-5" />
            </button>
          </div>
        </header>

        <div className="relative flex-1 overflow-y-auto overscroll-contain px-4 pb-6 pt-4 sm:px-7 sm:pt-6">
          <div className="grid gap-3 lg:grid-cols-[1.35fr_0.9fr]">
            <div className="relative overflow-hidden rounded-[26px] border border-cyan-200/15 bg-[linear-gradient(125deg,rgba(13,148,166,0.22),rgba(91,33,182,0.20)_52%,rgba(12,18,34,0.96))] p-5 sm:p-6">
              <div className="pointer-events-none absolute -left-10 -top-16 h-48 w-48 rounded-full bg-fuchsia-500/15 blur-3xl" />
              <div className="relative flex items-start justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 text-xs font-bold text-cyan-100/80">
                    <Gem className="h-4 w-4 text-cyan-200" />
                    رصيد Tokfxe
                  </div>
                  <p className="mt-3 text-3xl font-black tracking-tight text-white sm:text-4xl">
                    {walletBalance === null ? '—' : formatNumber(walletBalance)}
                    <span className="mr-2 text-sm font-bold text-cyan-100/70">عملة</span>
                  </p>
                  <p className="mt-2 max-w-sm text-[11px] leading-5 text-slate-300/80">رصيدك داخل Tokfxe لاقتناء الهدايا الرقمية والاحتفاظ بها أو إهدائها لمجتمعك.</p>
                </div>
                <div className="hidden h-16 w-16 shrink-0 items-center justify-center rounded-[22px] border border-white/15 bg-white/[0.08] text-3xl shadow-xl sm:flex">✦</div>
              </div>
              <div className="relative mt-5 flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-black/20 px-3 py-1.5 text-[10px] font-bold text-slate-200">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-300" /> رصيد موثّق من الخادم
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-black/20 px-3 py-1.5 text-[10px] font-bold text-slate-200">
                  <PackageCheck className="h-3.5 w-3.5 text-cyan-200" /> {formatNumber(ownedGiftCount)} هدية في المخزون
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-[24px] border border-cyan-300/15 bg-cyan-300/[0.055] p-4">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold text-slate-400">مستوى الداعم</span>
                  <Star className="h-4 w-4 text-cyan-200" />
                </div>
                <p className="mt-3 text-2xl font-black text-cyan-100">Lv. {supporterLevel ?? '—'}</p>
                <p className="mt-1 text-[10px] font-bold text-slate-300">{supporterTitle}</p>
                <p className="mt-3 text-[10px] text-slate-500">{formatNumber(supporterXp ?? 0)} نقطة دعم</p>
              </div>
              <div className="rounded-[24px] border border-violet-300/15 bg-violet-300/[0.055] p-4">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold text-slate-400">مستوى المبدع</span>
                  <Crown className="h-4 w-4 text-violet-200" />
                </div>
                <p className="mt-3 text-2xl font-black text-violet-100">Lv. {creatorLevel ?? '—'}</p>
                <p className="mt-1 text-[10px] font-bold text-slate-300">{creatorTitle}</p>
                <p className="mt-3 text-[10px] text-slate-500">{formatNumber(creatorXp ?? 0)} نقطة إبداع</p>
              </div>
            </div>
          </div>

          {walletLoading && (
            <div className="mt-4 flex items-center gap-3 rounded-2xl border border-cyan-300/15 bg-cyan-300/[0.06] p-3 text-xs text-cyan-100" role="status">
              <RefreshCw className="h-4 w-4 animate-spin" /> جارٍ تحديث بيانات المحفظة من الخادم...
            </div>
          )}
          {!walletLoading && walletError && (
            <div className="mt-4 flex flex-col gap-2 rounded-2xl border border-amber-300/20 bg-amber-300/[0.07] p-4 text-xs leading-6 text-amber-100" role="alert">
              <p>{walletError}</p>
              {currentUser && <button type="button" onClick={() => void refreshWallet()} className="w-fit rounded-xl border border-amber-200/20 bg-amber-200/10 px-4 py-2 font-bold text-amber-100">إعادة المحاولة</button>}
            </div>
          )}

          <nav className="mt-5 flex gap-2 overflow-x-auto rounded-2xl border border-white/[0.07] bg-white/[0.025] p-1.5" aria-label="أقسام المحفظة">
            {tabs.map((tab) => (
              <button key={tab.id} type="button" onClick={() => setActiveTab(tab.id)} aria-pressed={activeTab === tab.id} className={'flex min-w-0 flex-1 items-center justify-center gap-2 rounded-xl px-3 py-3 text-xs font-extrabold transition-all ' + (activeTab === tab.id ? 'bg-white text-slate-950 shadow-lg' : 'text-slate-400 hover:bg-white/[0.06] hover:text-white')}>
                {tab.icon}
                {tab.label}
                {tab.id === 'inventory' && <span className={'rounded-full px-1.5 py-0.5 text-[9px] ' + (activeTab === tab.id ? 'bg-slate-900/10 text-slate-800' : 'bg-white/10 text-slate-300')}>{ownedGiftCount}</span>}
              </button>
            ))}
          </nav>

          {activeTab === 'store' && (
            <section className="mt-5">
              <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 text-cyan-200"><Sparkles className="h-4 w-4" /><span className="text-[10px] font-black tracking-[0.18em]">GIFT COLLECTION</span></div>
                  <h3 className="mt-1 text-lg font-black text-white">اختر هديتك القادمة</h3>
                  <p className="mt-1 text-[11px] text-slate-500">اقتَنِ الهدية مرة واحدة واحتفظ بها في مخزونك.</p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {([
                    ['all', 'الكل'],
                    ['starter', 'بسيطة'],
                    ['premium', 'مميزة'],
                    ['legendary', 'أسطورية'],
                  ] as Array<[GiftFilter, string]>).map(([id, label]) => (
                    <button key={id} type="button" onClick={() => setActiveFilter(id)} className={'rounded-full border px-3 py-1.5 text-[10px] font-bold transition ' + (activeFilter === id ? 'border-cyan-200/50 bg-cyan-200/15 text-cyan-100' : 'border-white/10 bg-white/[0.025] text-slate-400 hover:text-white')}>{label}</button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
                {visibleGifts.map((gift, index) => {
                  const owned = walletInventory[gift.id] || 0;
                  const canBuy = Boolean(currentUser) && walletBalance !== null && walletBalance >= gift.diamonds && !walletLoading;
                  return (
                    <article key={gift.id} className="group relative overflow-hidden rounded-[24px] border border-white/[0.09] bg-[linear-gradient(155deg,rgba(255,255,255,0.07),rgba(255,255,255,0.018))] p-3 transition duration-300 hover:-translate-y-1 hover:border-cyan-200/30 hover:bg-white/[0.07] sm:p-4">
                      <div className="pointer-events-none absolute -left-8 -top-8 h-24 w-24 rounded-full blur-3xl opacity-0 transition group-hover:opacity-100" style={{ backgroundColor: gift.color }} />
                      <div className="relative flex items-start justify-between">
                        <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-white/10 bg-black/20 text-3xl shadow-inner transition group-hover:scale-105 sm:h-16 sm:w-16 sm:text-4xl">{gift.icon}</div>
                        {index === 0 && activeFilter === 'all' && <span className="rounded-full border border-amber-200/20 bg-amber-200/10 px-2 py-1 text-[9px] font-bold text-amber-100">اختيار مميز</span>}
                      </div>
                      <h4 className="relative mt-4 min-h-10 text-sm font-black text-white">{gift.nameAr}</h4>
                      <p className="relative mt-1 text-[10px] text-slate-500">في مخزونك: {formatNumber(owned)}</p>
                      <div className="relative mt-3 flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1 text-xs font-black text-amber-200"><Gem className="h-3.5 w-3.5" />{formatNumber(gift.diamonds)}</span>
                        <span className="text-[9px] text-slate-500">عملة</span>
                      </div>
                      <button type="button" onClick={() => void buyGift(gift.id)} disabled={!canBuy} className="relative mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-l from-cyan-300 to-violet-300 px-3 py-2.5 text-[11px] font-black text-slate-950 shadow-[0_8px_25px_rgba(34,211,238,0.12)] transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-35">
                        <ShoppingBag className="h-3.5 w-3.5" />
                        {!currentUser ? 'سجّل الدخول' : walletBalance !== null && walletBalance < gift.diamonds ? 'رصيد غير كافٍ' : 'اقتناء الهدية'}
                      </button>
                    </article>
                  );
                })}
              </div>
              <p className="mt-4 rounded-2xl border border-white/[0.07] bg-white/[0.025] px-4 py-3 text-[10px] leading-6 text-slate-500">
                تشتري الهدية لتصبح ملكاً لك داخل Tokfxe. يمكنك الاحتفاظ بها أو إهداؤها لمستخدم آخر. العملات والهدايا مزايا رقمية داخل المنصة وليست أموالاً قابلة للسحب، ولا توجد رهانات أو صناديق حظ. يمكنك شحن العملات من تبويب «شحن العملات» عبر CCP/BaridiMob عند تفعيل الخدمة.
              </p>
            </section>
          )}

          {activeTab === 'inventory' && (
            <section className="mt-5">
              <div className="mb-4">
                <div className="flex items-center gap-2 text-violet-200"><PackageCheck className="h-4 w-4" /><span className="text-[10px] font-black tracking-[0.18em]">YOUR COLLECTION</span></div>
                <h3 className="mt-1 text-lg font-black text-white">مخزون هداياك</h3>
                <p className="mt-1 text-[11px] text-slate-500">الهدايا التي اقتنيتها محفوظة في حسابك.</p>
              </div>
              {ownedGiftCount === 0 ? (
                <div className="rounded-[24px] border border-dashed border-white/15 bg-white/[0.025] px-5 py-10 text-center">
                  <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-violet-300/10 text-violet-200"><Gift className="h-7 w-7" /></div>
                  <h4 className="mt-4 text-sm font-black text-white">مخزونك ينتظر أول هدية</h4>
                  <p className="mx-auto mt-2 max-w-xs text-[11px] leading-6 text-slate-500">تصفّح المتجر واقتنِ هدية لتظهر هنا، ثم يمكنك إهداؤها أثناء البث المباشر.</p>
                  <button type="button" onClick={() => setActiveTab('store')} className="mt-4 rounded-xl bg-white px-5 py-2.5 text-xs font-black text-slate-950">اكتشف المتجر</button>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
                  {GIFTS_CATALOG.filter((gift) => (walletInventory[gift.id] || 0) > 0).map((gift) => (
                    <article key={gift.id} className="rounded-[22px] border border-white/10 bg-white/[0.035] p-4">
                      <div className="flex items-center justify-between">
                        <span className="text-3xl">{gift.icon}</span>
                        <span className="rounded-full border border-emerald-300/20 bg-emerald-300/10 px-2 py-1 text-[10px] font-black text-emerald-200">×{formatNumber(walletInventory[gift.id])}</span>
                      </div>
                      <h4 className="mt-3 text-xs font-black text-white">{gift.nameAr}</h4>
                      <p className="mt-1 text-[10px] text-slate-500">جاهزة للإهداء في البث المباشر</p>
                    </article>
                  ))}
                </div>
              )}
            </section>
          )}

          {activeTab === 'topup' && <ManualPaymentPanel />}

          {activeTab === 'history' && (
            <section className="mt-5">
              <div className="mb-4">
                <div className="flex items-center gap-2 text-emerald-200"><History className="h-4 w-4" /><span className="text-[10px] font-black tracking-[0.18em]">ACTIVITY LOG</span></div>
                <h3 className="mt-1 text-lg font-black text-white">سجل عملياتك</h3>
                <p className="mt-1 text-[11px] text-slate-500">كل عمليات المحفظة المسجلة على الخادم.</p>
              </div>
              {!walletLoading && !walletError && walletTransactions.length === 0 && (
                <div className="rounded-[22px] border border-white/10 bg-white/[0.025] p-8 text-center text-xs text-slate-500">لا توجد معاملات مسجلة حتى الآن.</div>
              )}
              <div className="space-y-2">
                {walletTransactions.map((tx) => (
                  <article key={tx.id} className="flex items-center justify-between gap-3 rounded-2xl border border-white/[0.07] bg-white/[0.025] p-3.5 transition hover:bg-white/[0.05] sm:p-4">
                    <div className="flex min-w-0 items-center gap-3">
                      <div className={'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ' + (tx.amount > 0 ? 'bg-emerald-300/10 text-emerald-200' : 'bg-rose-300/10 text-rose-200')}>
                        {tx.amount > 0 ? <ArrowDownLeft className="h-4 w-4" /> : <ArrowUpRight className="h-4 w-4" />}
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold text-white">{tx.description}</p>
                        <p className="mt-1 text-[10px] text-slate-500">{tx.timestamp}</p>
                      </div>
                    </div>
                    <span className={'shrink-0 text-xs font-black tabular-nums ' + (tx.amount > 0 ? 'text-emerald-200' : 'text-rose-200')}>
                      {tx.amount > 0 ? '+' : ''}{formatNumber(tx.amount)} <span className="text-[9px] font-bold text-slate-500">{tx.currency === 'gifts' ? 'هدية' : tx.currency === 'diamonds' ? 'ماسة' : 'عملة'}</span>
                    </span>
                  </article>
                ))}
              </div>
            </section>
          )}
        </div>

        <footer className="relative flex shrink-0 items-center justify-between border-t border-white/[0.07] bg-[#090D18]/95 px-4 py-3 text-[10px] text-slate-500 sm:px-7">
          <span className="flex items-center gap-1.5"><Zap className="h-3.5 w-3.5 text-cyan-200" /> تجربة اجتماعية آمنة</span>
          <span>Tokfxe • 2027</span>
        </footer>
      </section>
    </div>
  );
};
