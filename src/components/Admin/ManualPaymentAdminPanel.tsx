import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle, RefreshCw, Save, ShieldCheck, XCircle } from 'lucide-react';
import { useApp } from '../../context/AppContext';

type Settings = {
  usdToDzdRate: number;
  paymentMethodLabel: string;
  accountHolder: string;
  accountIdentifier: string;
  instructions: string;
  enabled: boolean;
};
type Order = {
  id: string;
  userUid: string;
  username: string;
  packageId: string;
  coins: number;
  bonusCoins: number;
  priceUSD: number | string;
  amountDZD: number | string;
  usdToDzdRate: number | string;
  status: string;
  senderName?: string;
  transferReference?: string;
  transferDate?: string;
  proofUrl?: string;
  createdAt?: string;
};

const apiBase = (): string => {
  const value = import.meta.env.VITE_TOKFXE_API_URL?.trim();
  return value ? value.replace(/\/+$/, '') : '';
};
const money = (value: number): string => value.toLocaleString('ar-DZ', { maximumFractionDigits: 2 });

export const ManualPaymentAdminPanel: React.FC = () => {
  const { currentUser } = useApp();
  const [settings, setSettings] = useState<Settings>({
    usdToDzdRate: 0, paymentMethodLabel: 'CCP / BaridiMob', accountHolder: '',
    accountIdentifier: '', instructions: '', enabled: false,
  });
  const [orders, setOrders] = useState<Order[]>([]);
  const [note, setNote] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const request = useCallback(async (path: string, method = 'GET', body?: unknown) => {
    if (!currentUser) throw new Error('سجّل الدخول أولاً.');
    const token = await currentUser.getIdToken();
    const response = await fetch(apiBase() + '/api/manual-payments' + path, {
      method,
      headers: { Authorization: 'Bearer ' + token, Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const payload = await response.json().catch(() => null) as { error?: { message?: string }; [key: string]: any } | null;
    if (!response.ok) throw new Error(payload?.error?.message || 'ليست لديك صلاحية الإدارة أو تعذر الاتصال بالخادم.');
    return payload;
  }, [currentUser]);

  const refresh = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const [config, result] = await Promise.all([request('/config'), request('/admin/orders?status=submitted')]);
      setSettings({
        usdToDzdRate: Number(config?.usdToDzdRate || 0),
        paymentMethodLabel: config?.paymentMethodLabel || 'CCP / BaridiMob',
        accountHolder: config?.accountHolder || '',
        accountIdentifier: config?.accountIdentifier || '',
        instructions: config?.instructions || '',
        enabled: Boolean(config?.enabled),
      });
      setOrders((result?.orders || []) as Order[]);
    } catch (e) { setError(e instanceof Error ? e.message : 'تعذر تحميل لوحة الدفع.'); }
    finally { setLoading(false); }
  }, [request]);

  useEffect(() => { void refresh(); }, [refresh]);

  const saveSettings = async () => {
    setLoading(true); setError(''); setNotice('');
    try {
      await request('/admin/settings', 'PUT', settings);
      setNotice('تم حفظ إعدادات الدفع. تفعيل الدفع لا يتم إلا بعد إدخال بيانات الحساب الصحيحة.');
      await refresh();
    } catch (e) { setError(e instanceof Error ? e.message : 'تعذر حفظ الإعدادات.'); }
    finally { setLoading(false); }
  };

  const review = async (order: Order, decision: 'approve' | 'reject') => {
    const prompt = decision === 'approve'
      ? 'تحققت من كشف حساب CCP/BaridiMob الرسمي ورأيت المبلغ والمرجع مطابقين؟'
      : 'هل تريد رفض طلب الدفع؟';
    if (!window.confirm(prompt)) return;
    setLoading(true); setError(''); setNotice('');
    try {
      const result = await request('/admin/orders/' + encodeURIComponent(order.id) + '/' + decision, 'POST', { note });
      setNotice(decision === 'approve'
        ? 'تم اعتماد الدفع وإضافة ' + Number(result?.creditedCoins || 0) + ' عملة إلى محفظة المستخدم.'
        : 'تم رفض طلب الدفع.');
      setNote('');
      await refresh();
    } catch (e) { setError(e instanceof Error ? e.message : 'تعذرت مراجعة الطلب.'); }
    finally { setLoading(false); }
  };

  return (
    <section dir="rtl" className="space-y-4 text-right">
      <div className="rounded-2xl border border-cyan-300/15 bg-cyan-300/[0.06] p-4">
        <div className="flex items-center gap-2 text-cyan-100"><ShieldCheck className="h-5 w-5" /><h4 className="font-black">إعدادات الدفع اليدوي</h4></div>
        <p className="mt-2 text-xs leading-6 text-slate-400">هذا نظام تحويل بريدي مباشر إلى CCP عبر BaridiMob، وليس بوابة دفع بنكية. أدخل بيانات الاستلام البريدية وتعليمات التحويل. لا تفعّل الخدمة قبل التأكد من صلاحية الحساب للاستخدام في نشاطك.</p>
      </div>
      {error && <p role="alert" className="rounded-xl bg-rose-400/10 p-3 text-xs text-rose-200">{error}</p>}
      {notice && <p role="status" className="rounded-xl bg-emerald-400/10 p-3 text-xs text-emerald-200">{notice}</p>}

      <div className="space-y-3 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
        <label className="block text-xs text-slate-300">سعر 1 دولار بالدينار الجزائري (DZD)
          <input type="number" min="0.0001" step="0.0001" value={settings.usdToDzdRate || ''} onChange={(e) => setSettings({ ...settings, usdToDzdRate: Number(e.target.value) })} className="mt-1 w-full rounded-xl border border-white/10 bg-black/20 p-3 text-sm text-white" />
        </label>
        <label className="block text-xs text-slate-300">طريقة الدفع
          <input value={settings.paymentMethodLabel} onChange={(e) => setSettings({ ...settings, paymentMethodLabel: e.target.value })} className="mt-1 w-full rounded-xl border border-white/10 bg-black/20 p-3 text-sm text-white" />
        </label>
        <label className="block text-xs text-slate-300">اسم صاحب الحساب
          <input value={settings.accountHolder} onChange={(e) => setSettings({ ...settings, accountHolder: e.target.value })} className="mt-1 w-full rounded-xl border border-white/10 bg-black/20 p-3 text-sm text-white" />
        </label>
        <label className="block text-xs text-slate-300">بيانات حساب بريد الجزائر للاستلام (CCP / RIP والمفتاح إن لزم)
          <input value={settings.accountIdentifier} onChange={(e) => setSettings({ ...settings, accountIdentifier: e.target.value })} className="mt-1 w-full rounded-xl border border-white/10 bg-black/20 p-3 text-sm text-white" />
        </label>
        <label className="block text-xs text-slate-300">تعليمات التحويل للمستخدم
          <textarea value={settings.instructions} onChange={(e) => setSettings({ ...settings, instructions: e.target.value })} rows={3} className="mt-1 w-full rounded-xl border border-white/10 bg-black/20 p-3 text-sm text-white" />
        </label>
        <label className="flex items-center gap-2 text-xs text-slate-200">
          <input type="checkbox" checked={settings.enabled} onChange={(e) => setSettings({ ...settings, enabled: e.target.checked })} />
          تفعيل استقبال طلبات الشحن
        </label>
        <button type="button" disabled={loading || settings.usdToDzdRate <= 0 || (settings.enabled && (!settings.accountHolder.trim() || !settings.accountIdentifier.trim()))} onClick={() => void saveSettings()} className="flex w-full items-center justify-center gap-2 rounded-xl bg-cyan-200 p-3 text-sm font-black text-slate-950 disabled:opacity-50">
          <Save className="h-4 w-4" /> حفظ الإعدادات
        </button>
      </div>

      <div className="flex items-center justify-between">
        <h4 className="font-black text-white">طلبات التحويل بانتظار المراجعة ({orders.length})</h4>
        <button type="button" onClick={() => void refresh()} disabled={loading} className="text-xs text-cyan-100"><RefreshCw className={'inline h-3.5 w-3.5 ' + (loading ? 'animate-spin' : '')} /> تحديث</button>
      </div>
      <label className="block text-xs text-slate-400">ملاحظة المراجعة (اختيارية)
        <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} className="mt-1 w-full rounded-xl border border-white/10 bg-black/20 p-3 text-sm text-white" />
      </label>
      {orders.length === 0 && !loading && <p className="rounded-xl border border-dashed border-white/10 p-6 text-center text-xs text-slate-500">لا توجد طلبات تنتظر المراجعة.</p>}
      {orders.map((order) => (
        <article key={order.id} className="space-y-3 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
          <div className="flex items-start justify-between gap-2">
            <div><p className="text-sm font-black text-white">@{order.username}</p><p className="mt-1 text-[10px] text-slate-500" dir="ltr">{order.id}</p></div>
            <span className="rounded-full bg-amber-300/10 px-2 py-1 text-[10px] text-amber-100">بانتظار المراجعة</span>
          </div>
          <div className="grid grid-cols-2 gap-2 text-xs">
            <p className="rounded-lg bg-black/20 p-2 text-slate-300">الباقة: {order.packageId}<br />العملات: {order.coins + order.bonusCoins}</p>
            <p className="rounded-lg bg-black/20 p-2 text-cyan-100">السعر: {money(Number(order.priceUSD))} USD<br />المطلوب: {money(Number(order.amountDZD))} DZD</p>
          </div>
          <div className="space-y-1 text-xs text-slate-300">
            <p>اسم المرسل: {order.senderName || '—'}</p>
            <p>مرجع التحويل: <b dir="ltr">{order.transferReference || '—'}</b></p>
            <p>تاريخ التحويل: {order.transferDate || '—'}</p>
            {order.proofUrl && <a href={order.proofUrl} target="_blank" rel="noreferrer" className="text-cyan-200 underline">فتح صورة/إثبات التحويل</a>}
          </div>
          <p className="rounded-lg bg-amber-300/[0.06] p-2 text-[11px] leading-5 text-amber-100">لا تضغط اعتماداً إلا بعد التأكد من ظهور المبلغ فعلياً في حساب الاستلام، ومطابقة المبلغ والمرجع والتاريخ. صورة الوصل وحدها ليست دليلاً كافياً.</p>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" disabled={loading} onClick={() => void review(order, 'approve')} className="flex items-center justify-center gap-1 rounded-xl bg-emerald-300 p-2.5 text-xs font-black text-slate-950 disabled:opacity-50"><CheckCircle className="h-4 w-4" /> تأكيد الوصول وإضافة العملات</button>
            <button type="button" disabled={loading} onClick={() => void review(order, 'reject')} className="flex items-center justify-center gap-1 rounded-xl bg-rose-400/15 p-2.5 text-xs font-black text-rose-200 disabled:opacity-50"><XCircle className="h-4 w-4" /> رفض الطلب</button>
          </div>
        </article>
      ))}
    </section>
  );
};
