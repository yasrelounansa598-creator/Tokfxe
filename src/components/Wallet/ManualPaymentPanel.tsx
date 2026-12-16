import React, { useEffect, useState } from 'react';
import { Coins, RefreshCw, ShieldCheck, WalletCards } from 'lucide-react';
import { useApp } from '../../context/AppContext';

type PaymentConfig = {
  enabled: boolean; currency: 'USD'; settlementCurrency: 'DZD'; usdToDzdRate?: number;
  paymentMethodLabel?: string; accountHolder?: string; accountIdentifier?: string; instructions?: string;
};
type CoinPackage = { id: string; title: string; coins: number; bonusCoins: number; priceUSD: number };
type PaymentOrder = {
  id: string; status: string; coins: number; bonusCoins: number; priceUSD: string | number;
  amountDZD: string | number; usdToDzdRate: string | number; createdAt?: string;
  paymentMethodLabel?: string; accountHolder?: string; accountIdentifier?: string; instructions?: string;
};

const apiBase = (): string => {
  const value = import.meta.env.VITE_TOKFXE_API_URL?.trim();
  return value ? value.replace(/\/+$/, '') : '';
};
const money = (value: number): string => value.toLocaleString('ar-DZ', { maximumFractionDigits: 2 });

export const ManualPaymentPanel: React.FC = () => {
  const { currentUser } = useApp();
  const [config, setConfig] = useState<PaymentConfig | null>(null);
  const [packages, setPackages] = useState<CoinPackage[]>([]);
  const [orders, setOrders] = useState<PaymentOrder[]>([]);
  const [selectedPackage, setSelectedPackage] = useState('');
  const [activeOrder, setActiveOrder] = useState<PaymentOrder | null>(null);
  const [senderName, setSenderName] = useState('');
  const [transferReference, setTransferReference] = useState('');
  const [transferDate, setTransferDate] = useState(new Date().toISOString().slice(0, 10));
  const [proofUrl, setProofUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const request = async (path: string, method = 'GET', body?: unknown) => {
    if (!currentUser) throw new Error('سجّل الدخول أولاً.');
    const token = await currentUser.getIdToken();
    const response = await fetch(apiBase() + '/api/manual-payments' + path, {
      method, headers: { Authorization: 'Bearer ' + token, Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const payload = await response.json().catch(() => null) as { error?: { message?: string }; [key: string]: any } | null;
    if (!response.ok) throw new Error(payload?.error?.message || 'تعذر الاتصال بخدمة الدفع.');
    return payload;
  };

  const refresh = async () => {
    setLoading(true); setError('');
    try {
      const [c, p, o] = await Promise.all([request('/config'), request('/packages'), request('/orders/mine')]);
      setConfig(c as PaymentConfig); setPackages((p?.packages || []) as CoinPackage[]); setOrders((o?.orders || []) as PaymentOrder[]);
      if (!selectedPackage && p?.packages?.[0]) setSelectedPackage(p.packages[0].id);
    } catch (e) { setError(e instanceof Error ? e.message : 'تعذر تحميل بيانات الدفع.'); }
    finally { setLoading(false); }
  };
  useEffect(() => { if (currentUser) void refresh(); }, [currentUser?.uid]);

  const createOrder = async () => {
    if (!selectedPackage) return;
    setLoading(true); setError(''); setNotice('');
    try {
      const result = await request('/orders', 'POST', { packageId: selectedPackage });
      const order = result?.order as PaymentOrder;
      setActiveOrder(order); setOrders((old) => [order, ...old]);
      setSenderName(''); setTransferReference(''); setProofUrl('');
      setNotice('تم إنشاء طلب الدفع. حوّل المبلغ المحدد ثم أدخل بيانات التحويل.');
    } catch (e) { setError(e instanceof Error ? e.message : 'تعذر إنشاء الطلب.'); }
    finally { setLoading(false); }
  };

  const submitTransfer = async () => {
    if (!activeOrder) return;
    setLoading(true); setError(''); setNotice('');
    try {
      const result = await request('/orders/' + encodeURIComponent(activeOrder.id) + '/submit', 'POST', {
        senderName, transferReference, transferDate, proofUrl,
      });
      const updated = result?.order as PaymentOrder;
      setActiveOrder({ ...activeOrder, ...updated });
      setOrders((old) => old.map((o) => o.id === activeOrder.id ? { ...o, ...updated } : o));
      setNotice('تم إرسال بيانات التحويل للمراجعة. لن تُضاف العملات حتى تتحقق الإدارة من وصول المبلغ.');
    } catch (e) { setError(e instanceof Error ? e.message : 'تعذر إرسال بيانات التحويل.'); }
    finally { setLoading(false); }
  };

  if (!currentUser) return <div className="mt-5 rounded-2xl border border-amber-300/20 bg-amber-300/5 p-5 text-sm text-amber-100">سجّل الدخول لشراء باقات العملات.</div>;

  return (
    <section className="mt-5 space-y-4" dir="rtl">
      <div className="rounded-3xl border border-cyan-300/15 bg-gradient-to-br from-cyan-300/10 to-violet-500/10 p-5">
        <div className="flex items-center gap-2 text-cyan-100"><WalletCards className="h-5 w-5" /><h3 className="font-black">شحن العملات • CCP / BaridiMob</h3></div>
        <p className="mt-2 text-xs leading-6 text-slate-300">الدفع بتحويل بريدي مباشر إلى حساب CCP عبر BaridiMob. لا تحتاج إلى بطاقة بنكية أو بوابة دفع وسيطة. تُعرض الباقات بالدولار ويُحسب المبلغ المطلوب بالدينار وفق سعر الإدارة عند إنشاء الطلب.</p>
        {config?.enabled && <p className="mt-2 text-xs text-cyan-100">سعر الصرف الحالي: 1 USD = {money(Number(config.usdToDzdRate))} DZD</p>}
      </div>

      {error && <div role="alert" className="rounded-xl border border-rose-300/20 bg-rose-300/5 p-3 text-xs text-rose-100">{error}</div>}
      {notice && <div role="status" className="rounded-xl border border-emerald-300/20 bg-emerald-300/5 p-3 text-xs leading-6 text-emerald-100">{notice}</div>}

      {loading && <div className="flex items-center gap-2 text-xs text-slate-400"><RefreshCw className="h-4 w-4 animate-spin" /> جارٍ تحميل البيانات...</div>}

      {!loading && config && !config.enabled && <div className="rounded-2xl border border-amber-300/20 bg-amber-300/5 p-4 text-sm text-amber-100">خدمة الشحن اليدوي غير مفعّلة حالياً. ستظهر الباقات عند إعداد بيانات الدفع من الإدارة.</div>}

      {config?.enabled && (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            {packages.map((pack) => (
              <button key={pack.id} type="button" onClick={() => setSelectedPackage(pack.id)} aria-pressed={selectedPackage === pack.id}
                className={'rounded-2xl border p-4 text-right transition ' + (selectedPackage === pack.id ? 'border-cyan-200/60 bg-cyan-200/10' : 'border-white/10 bg-white/[0.03] hover:bg-white/[0.06]')}>
                <p className="font-black text-white">{pack.title}</p>
                <p className="mt-1 text-sm text-cyan-100">{money(pack.coins + pack.bonusCoins)} عملة</p>
                <p className="mt-2 text-xs text-slate-300">{money(pack.priceUSD)} USD</p><p className="mt-1 text-[11px] text-cyan-100/80">حوالي {money(pack.priceUSD * Number(config?.usdToDzdRate || 0))} DZD</p>
              </button>
            ))}
          </div>
          <button type="button" onClick={() => void createOrder()} disabled={loading || !selectedPackage}
            className="w-full rounded-xl bg-cyan-200 px-4 py-3 text-sm font-black text-slate-950 disabled:opacity-50">إنشاء طلب ودفع بالدينار</button>
        </>
      )}

      {activeOrder && (
        <div className="space-y-3 rounded-3xl border border-white/10 bg-white/[0.035] p-4">
          <div className="flex items-center gap-2 text-sm font-black text-white"><Coins className="h-4 w-4 text-cyan-200" /> طلب الدفع الخاص بك</div>
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="rounded-xl bg-black/20 p-3"><span className="text-slate-400">المبلغ بالدولار</span><p className="mt-1 font-black text-white">{money(Number(activeOrder.priceUSD))} USD</p></div>
            <div className="rounded-xl bg-black/20 p-3"><span className="text-slate-400">المبلغ المطلوب</span><p className="mt-1 font-black text-cyan-100">{money(Number(activeOrder.amountDZD))} DZD</p></div>
          </div>
          <div className="rounded-xl border border-white/10 bg-black/20 p-3 text-xs leading-6 text-slate-200">
            <p>الوسيلة: {activeOrder.paymentMethodLabel || config?.paymentMethodLabel}</p><p>صاحب الحساب: {activeOrder.accountHolder || config?.accountHolder || 'غير محدد'}</p><p>بيانات حساب CCP / RIP: <b dir="ltr">{activeOrder.accountIdentifier || config?.accountIdentifier || 'غير محدد'}</b></p><p className="mt-2 whitespace-pre-wrap text-slate-400">{activeOrder.instructions || config?.instructions}</p>
          </div>
          {activeOrder.status === 'pending_payment' && (
            <div className="space-y-2">
              <input value={senderName} onChange={(e) => setSenderName(e.target.value)} placeholder="اسم صاحب التحويل" className="w-full rounded-xl border border-white/10 bg-black/20 p-3 text-sm text-white" />
              <input value={transferReference} onChange={(e) => setTransferReference(e.target.value)} placeholder="رقم/مرجع عملية التحويل" className="w-full rounded-xl border border-white/10 bg-black/20 p-3 text-sm text-white" />
              <label className="block text-xs text-slate-400">تاريخ التحويل</label>
              <input type="date" value={transferDate} onChange={(e) => setTransferDate(e.target.value)} className="w-full rounded-xl border border-white/10 bg-black/20 p-3 text-sm text-white" />
              <input value={proofUrl} onChange={(e) => setProofUrl(e.target.value)} placeholder="رابط صورة الوصل (اختياري)" className="w-full rounded-xl border border-white/10 bg-black/20 p-3 text-sm text-white" />
              <button type="button" disabled={loading || senderName.trim().length < 2 || transferReference.trim().length < 3} onClick={() => void submitTransfer()} className="w-full rounded-xl bg-violet-300 px-4 py-3 text-sm font-black text-slate-950 disabled:opacity-50">إرسال بيانات التحويل للمراجعة</button>
            </div>
          )}
          {activeOrder.status !== 'pending_payment' && <p className="text-xs text-cyan-100">حالة الطلب: {activeOrder.status} — لا تعتمد على صورة الوصل وحدها؛ تتم مراجعة التحويل الفعلي.</p>}
        </div>
      )}

      <div className="rounded-2xl border border-emerald-300/10 bg-emerald-300/[0.04] p-3 text-[11px] leading-6 text-emerald-100/90">
        <ShieldCheck className="mb-1 inline h-4 w-4" /> حماية الرصيد: لا تُضاف العملات عند إنشاء الطلب أو رفع صورة الوصل. تتم الإضافة مرة واحدة فقط بعد اعتماد الإدارة من الخادم.
      </div>
      <div className="space-y-2">
        <div className="flex items-center justify-between"><h4 className="text-sm font-black text-white">طلباتك السابقة</h4><button onClick={() => void refresh()} className="text-xs text-cyan-100">تحديث</button></div>
        {orders.map((order) => <button key={order.id} onClick={() => setActiveOrder(order)} className="flex w-full items-center justify-between rounded-xl border border-white/10 bg-white/[0.025] p-3 text-right text-xs"><span className="text-slate-300">{order.id.slice(0, 8)} · {order.status}</span><b className="text-white">{money(Number(order.amountDZD))} DZD</b></button>)}
      </div>
    </section>
  );
};
