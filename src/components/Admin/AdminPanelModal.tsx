import React, { useState } from 'react';
import { X, ShieldAlert, CheckCircle, CreditCard, Flag } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { ManualPaymentAdminPanel } from './ManualPaymentAdminPanel';

export const AdminPanelModal: React.FC = () => {
  const { isAdminPanelOpen, setIsAdminPanelOpen, reports, resolveReport, videos } = useApp();
  const [filter, setFilter] = useState<'pending' | 'resolved'>('pending');
  const [activeSection, setActiveSection] = useState<'reports' | 'payments'>('reports');

  if (!isAdminPanelOpen) return null;

  const filteredReports = reports.filter((report) =>
    filter === 'pending' ? report.status === 'pending' : report.status !== 'pending'
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-xs p-4 animate-in fade-in duration-200">
      <div className="relative w-full max-w-2xl h-[85dvh] max-h-[85vh] min-h-0 overflow-hidden bg-[#0E1424] border border-[#FE2C55]/40 rounded-3xl p-5 shadow-2xl text-right animate-in zoom-in-95 duration-200 flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-white/10 mb-4 shrink-0">
          <button
            onClick={() => setIsAdminPanelOpen(false)}
            className="w-8 h-8 rounded-full flex items-center justify-center text-slate-400 hover:text-white"
          >
            <X className="w-5 h-5" />
          </button>
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-bold text-white font-heading">لوحة الإدارة والإشراف</h3>
            <ShieldAlert className="w-4 h-4 text-[#FE2C55]" />
          </div>
        </div>

        <div className="mb-4 grid grid-cols-2 gap-2">
          <button type="button" onClick={() => setActiveSection('reports')} className={'flex items-center justify-center gap-2 rounded-xl p-3 text-xs font-bold ' + (activeSection === 'reports' ? 'bg-white text-slate-950' : 'bg-white/5 text-slate-300')}><Flag className="h-4 w-4" /> البلاغات</button>
          <button type="button" onClick={() => setActiveSection('payments')} className={'flex items-center justify-center gap-2 rounded-xl p-3 text-xs font-bold ' + (activeSection === 'payments' ? 'bg-cyan-200 text-slate-950' : 'bg-white/5 text-slate-300')}><CreditCard className="h-4 w-4" /> مدفوعات CCP</button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pr-1">
        {activeSection === 'reports' ? (
          <>
        {/* Platform Overview Strip */}
        <div className="grid grid-cols-3 gap-2 mb-4 shrink-0 text-center">
          <div className="p-2.5 rounded-xl bg-white/5 border border-white/10">
            <span className="text-[10px] text-slate-400 block">إجمالي الفيديوهات</span>
            <span className="text-sm font-black text-white font-mono">{videos.length}</span>
          </div>
          <div className="p-2.5 rounded-xl bg-white/5 border border-white/10">
            <span className="text-[10px] text-slate-400 block">البلاغات المعلقة</span>
            <span className="text-sm font-black text-amber-400 font-mono">
              {reports.filter((r) => r.status === 'pending').length}
            </span>
          </div>
          <div className="p-2.5 rounded-xl bg-white/5 border border-white/10">
            <span className="text-[10px] text-slate-400 block">البلاغات المنجزة</span>
            <span className="text-sm font-black text-emerald-400 font-mono">
              {reports.filter((r) => r.status !== 'pending').length}
            </span>
          </div>
        </div>

        {/* Tab switch */}
        <div className="flex items-center gap-2 p-1 bg-white/5 rounded-xl border border-white/10 mb-3 shrink-0">
          <button
            onClick={() => setFilter('pending')}
            className={`flex-1 py-1.5 rounded-lg text-xs font-bold transition-all ${
              filter === 'pending' ? 'bg-[#FE2C55] text-white shadow-sm' : 'text-slate-400 hover:text-white'
            }`}
          >
            البلاغات المعلقة ({reports.filter((r) => r.status === 'pending').length})
          </button>

          <button
            onClick={() => setFilter('resolved')}
            className={`flex-1 py-1.5 rounded-lg text-xs font-bold transition-all ${
              filter === 'resolved' ? 'bg-white/20 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            تمت مراجعتها ({reports.filter((r) => r.status !== 'pending').length})
          </button>
        </div>

        {/* Reports List */}
        <div className="space-y-3 no-scrollbar pr-0.5">
          {filteredReports.length === 0 ? (
            <div className="py-16 text-center text-slate-500 text-xs">
              لا توجد بلاغات في هذا القسم 👍
            </div>
          ) : (
            filteredReports.map((rep) => (
              <div
                key={rep.id}
                className="p-3.5 rounded-2xl bg-white/5 border border-white/10 space-y-2.5 text-right"
              >
                <div className="flex items-center justify-between text-[11px]">
                  <span className="px-2 py-0.5 rounded-full bg-red-500/20 text-[#FE2C55] font-bold border border-red-500/30">
                    {rep.targetType === 'video' ? 'بلاغ عن فيديو' : rep.targetType === 'comment' ? 'بلاغ عن تعليق' : 'بلاغ عن مستخدم'}
                  </span>
                  <span className="text-slate-500 font-mono text-[10px]">{rep.timestamp}</span>
                </div>

                <div className="text-xs">
                  <span className="text-slate-400 block mb-0.5">السبب المبلغ عنه:</span>
                  <p className="font-bold text-white bg-black/30 p-2 rounded-lg border border-white/5">
                    {rep.reason}
                  </p>
                  {rep.details && (
                    <p className="text-[11px] text-slate-300 mt-1 italic">"{rep.details}"</p>
                  )}
                </div>

                <div className="text-[10px] text-slate-400">
                  <span>المبلغ: {rep.reporterName}</span>
                </div>

                {rep.status === 'pending' && (
                  <div className="space-y-2 border-t border-white/10 pt-2">
                    <button
                      type="button"
                      onClick={() => void resolveReport(rep.id, 'dismiss')}
                      className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-violet-500/15 py-2 text-[10px] font-bold text-violet-100 transition-colors hover:bg-violet-500/25"
                    >
                      <CheckCircle className="h-3.5 w-3.5" />
                      <span>تأكيد مراجعة البلاغ</span>
                    </button>
                    <p className="text-[9px] leading-5 text-slate-500">
                      هذا الإجراء يسجل أن البلاغ تمت مراجعته فقط. حذف المنشور أو تعليق الحساب يحتاج إلى إجراء إداري آمن على الخادم، ولن ندّعي تنفيذه من هذه الشاشة.
                    </p>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
          </>
        ) : <ManualPaymentAdminPanel />}
        </div>
      </div>
    </div>
  );
};
