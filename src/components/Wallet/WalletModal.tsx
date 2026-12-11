import React, { useState } from 'react';
import { X, Coins, ShoppingBag, History, ArrowDownLeft, ArrowUpRight, RefreshCw } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { GIFTS_CATALOG } from '../../data/mockData';

export const WalletModal: React.FC = () => {
  const { isWalletModalOpen, setIsWalletModalOpen, walletTransactions, walletBalance, walletInventory, supporterLevel, creatorLevel, supporterXp, creatorXp, buyGift, walletLoading, walletError, refreshWallet, currentUser } = useApp();
  const [activeTab, setActiveTab] = useState<'store' | 'history'>('store');

  const supporterTitle = supporterLevel === null ? '—' : supporterLevel >= 20 ? 'داعم أسطوري' : supporterLevel >= 10 ? 'داعم ذهبي' : supporterLevel >= 5 ? 'داعم فضي' : 'داعم جديد';
  const creatorTitle = creatorLevel === null ? '—' : creatorLevel >= 20 ? 'مبدع أسطوري' : creatorLevel >= 10 ? 'مبدع ذهبي' : creatorLevel >= 5 ? 'مبدع مميز' : 'مبدع صاعد';

  if (!isWalletModalOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-xs p-4 animate-in fade-in duration-200">
      <div className="relative w-full max-w-sm bg-[#0E1424] border border-amber-500/40 rounded-3xl p-5 shadow-2xl text-right animate-in zoom-in-95 duration-200 flex flex-col max-h-[85vh]">
        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-white/10 mb-4 shrink-0">
          <div className="flex items-center gap-2">
            <button onClick={() => void refreshWallet()} disabled={walletLoading} className="flex items-center gap-1 rounded-lg bg-white/5 px-2 py-1.5 text-[10px] text-slate-300 disabled:opacity-40">
              <RefreshCw className={`h-3 w-3 ${walletLoading ? 'animate-spin' : ''}`} /> تحديث
            </button>
            <button
              onClick={() => setIsWalletModalOpen(false)}
              className="w-8 h-8 rounded-full flex items-center justify-center text-slate-400 hover:text-white"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-bold text-white font-heading">محفظة العملات والهدايا</h3>
            <Coins className="w-4 h-4 text-amber-400" />
          </div>
        </div>

        {/* Current Balance Card */}
        <div className="p-4 rounded-2xl bg-gradient-to-r from-amber-500/20 via-yellow-500/10 to-transparent border border-amber-500/30 mb-4 shrink-0 flex items-center justify-between">
          <div>
            <span className="text-[11px] text-amber-300 font-bold block mb-0.5">رصيد العملات الداخلي</span>
            <div className="flex items-center gap-2">
              <Coins className="w-6 h-6 text-amber-400" />
              <span className="text-2xl font-black text-white font-mono">{walletBalance === null ? '—' : walletBalance.toLocaleString('ar-DZ')}</span>
              <span className="text-xs text-slate-300 font-bold">عملة</span>
            </div>
          </div>
          <div className="text-left text-[10px] text-slate-400">
            <span className="text-amber-300 font-bold block">محفظة الخادم</span>
            <span>الرصيد من خادم المحفظة فقط</span>
          </div>
        </div>
        <div className="mb-4 grid grid-cols-2 gap-2">
          <div className="rounded-xl border border-cyan-400/20 bg-cyan-400/5 px-3 py-2 text-xs">
            <span className="text-slate-300 block">مستوى الداعم</span>
            <strong className="text-cyan-300">Lv. {supporterLevel ?? '—'} · {supporterTitle}</strong>
            <span className="block text-[10px] text-slate-500">{(supporterXp ?? 0).toLocaleString('ar-DZ')} نقطة دعم</span>
          </div>
          <div className="rounded-xl border border-purple-400/20 bg-purple-400/5 px-3 py-2 text-xs">
            <span className="text-slate-300 block">مستوى المبدع</span>
            <strong className="text-purple-300">Lv. {creatorLevel ?? '—'} · {creatorTitle}</strong>
            <span className="block text-[10px] text-slate-500">{(creatorXp ?? 0).toLocaleString('ar-DZ')} نقطة إبداع</span>
          </div>
        </div>

        {walletLoading && (
          <div className="mb-3 rounded-xl border border-white/10 bg-white/5 p-3 text-xs text-slate-300" role="status">
            جارٍ تحميل رصيدك وسجل معاملاتك من الخادم...
          </div>
        )}
        {!walletLoading && walletError && (
          <div className="mb-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs leading-6 text-amber-100" role="alert">
            <p>{walletError}</p>
            {currentUser && (
              <button onClick={() => void refreshWallet()} className="mt-2 rounded-lg bg-amber-400/20 px-3 py-1.5 font-bold text-amber-200">
                إعادة المحاولة
              </button>
            )}
          </div>
        )}

        {/* Tab switch: متجر العملات / سجل المعاملات */}
        <div className="flex items-center gap-2 p-1 bg-white/5 rounded-xl border border-white/10 mb-3 shrink-0">
          <button
            onClick={() => setActiveTab('store')}
            className={`flex-1 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
              activeTab === 'store' ? 'bg-amber-500 text-black shadow-sm' : 'text-slate-400 hover:text-white'
            }`}
          >
            <ShoppingBag className="w-3.5 h-3.5" />
            <span>متجر الهدايا</span>
          </button>

          <button
            onClick={() => setActiveTab('history')}
            className={`flex-1 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
              activeTab === 'history' ? 'bg-amber-500 text-black shadow-sm' : 'text-slate-400 hover:text-white'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>سجل المعاملات</span>
          </button>
        </div>

        {/* Tab 1: Store Packages */}
        {activeTab === 'store' ? (
          <div className="flex-1 overflow-y-auto space-y-2.5 pr-0.5 no-scrollbar">
            {GIFTS_CATALOG.map((gift) => (
              <div key={gift.id} className="flex items-center justify-between p-3 rounded-2xl bg-white/5 border border-white/10">
                <div className="flex items-center gap-3">
                  <span className="text-3xl">{gift.icon}</span>
                  <div>
                    <span className="text-sm font-bold text-white block">{gift.nameAr}</span>
                    <span className="text-[10px] text-slate-400">في مخزونك: {walletInventory[gift.id] || 0}</span>
                    <span className="text-[10px] text-amber-300 block">{gift.diamonds.toLocaleString('ar-DZ')} عملة</span>
                  </div>
                </div>
                <button onClick={() => void buyGift(gift.id)} disabled={!currentUser || walletBalance === null || walletLoading || walletBalance < gift.diamonds} className="px-3 py-2 rounded-xl bg-amber-400 text-slate-950 font-extrabold text-xs disabled:opacity-40 disabled:cursor-not-allowed">
                  شراء وحفظ
                </button>
              </div>
            ))}
            <div className="p-3 rounded-xl bg-white/5 border border-white/10 text-[10px] leading-5 text-slate-400">
              تشتري الهدية مرة واحدة وتصبح ملكاً لك داخل مخزونك. يمكنك الاحتفاظ بها أو إهداؤها لمستخدم آخر. لا توجد عمليات تحويل إلى أموال أو رهانات أو صناديق حظ.
              <p className="mt-1 text-amber-200">شحن العملات بالوسائل الجزائرية وGoogle Play سيُفعّل بعد ربط بوابات الدفع والتحقق من عملياتها على الخادم.</p>
            </div>
          </div>
        ) : (
          /* Tab 2: Transaction History */
          <div className="flex-1 overflow-y-auto space-y-2 pr-0.5 no-scrollbar">
            {!walletLoading && !walletError && walletTransactions.length === 0 && (
              <div className="rounded-xl border border-white/10 bg-white/5 p-4 text-center text-xs text-slate-400">
                لا توجد معاملات مسجلة في محفظتك حتى الآن.
              </div>
            )}
            {walletTransactions.map((tx) => (
              <div
                key={tx.id}
                className="flex items-center justify-between p-3 rounded-xl bg-white/5 border border-white/10 text-right"
              >
                <div className="flex items-center gap-2.5">
                  <div
                    className={`w-8 h-8 rounded-full flex items-center justify-center ${
                      tx.amount > 0 ? 'bg-emerald-500/20 text-emerald-400' : 'bg-red-500/20 text-red-400'
                    }`}
                  >
                    {tx.amount > 0 ? <ArrowDownLeft className="w-4 h-4" /> : <ArrowUpRight className="w-4 h-4" />}
                  </div>
                  <div>
                    <span className="text-xs font-bold text-white block">{tx.description}</span>
                    <span className="text-[10px] text-slate-400 font-mono">{tx.timestamp}</span>
                  </div>
                </div>

                <span
                  className={`text-xs font-black font-mono tabular-nums ${
                    tx.amount > 0 ? 'text-emerald-400' : 'text-[#FE2C55]'
                  }`}
                >
                  {tx.amount > 0 ? `+${tx.amount}` : tx.amount} {tx.currency === 'gifts' ? 'هدية' : tx.currency === 'diamonds' ? 'ماسة' : 'عملة'}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
