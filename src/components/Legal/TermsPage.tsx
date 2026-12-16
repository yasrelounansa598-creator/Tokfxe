import React from 'react';
import { ArrowRight, ShieldCheck, Users, Lock, AlertTriangle, Gift } from 'lucide-react';

interface TermsPageProps { onBack: () => void; }

const sections = [
  { icon: Users, title: '1. استخدام المنصة', body: 'يجب استخدام Tokfxe باحترام ووفق القوانين المعمول بها. يمنع انتحال الشخصية أو نشر محتوى ينتهك حقوق الآخرين أو يعرّض المستخدمين للخطر.' },
  { icon: ShieldCheck, title: '2. المحتوى والسلوك', body: 'يتحمل العضو مسؤولية المحتوى الذي ينشره. يمنع التحرش والتهديد وخطاب الكراهية والاحتيال والمحتوى غير القانوني. يمكن الإبلاغ عن المحتوى المخالف ومراجعته وفق إجراءات الإشراف.' },
  { icon: Lock, title: '3. الحساب والخصوصية', body: 'حافظ على سرية بيانات الدخول، واستخدم معلومات صحيحة. لا تشارك بياناتك الخاصة في المنشورات أو المحادثات العامة. إعدادات الخصوصية تتحكم في نطاق ظهور بعض معلوماتك ومحتواك.' },
  { icon: Gift, title: '4. النقاط والهدايا والمدفوعات', body: 'النقاط والهدايا الرقمية أرصدة داخل المنصة وليست نقوداً ولا تمثل وعداً بقيمة نقدية. تخضع عمليات الشحن والهدايا والاسترداد للسياسات المعروضة قبل تأكيد العملية، ولا يتم تسليم أي رصيد مدفوع قبل التحقق من الدفع.' },
  { icon: AlertTriangle, title: '5. الإشراف والإجراءات', body: 'يجوز تقييد المحتوى أو الحساب عند الاشتباه بمخالفة هذه القواعد، مع مراعاة المراجعة وآليات الاعتراض التي توفرها المنصة.' },
];

export const TermsPage: React.FC<TermsPageProps> = ({ onBack }) => (
  <main dir="rtl" className="min-h-full w-full overflow-y-auto bg-[#080914] px-4 py-8 text-white sm:px-8">
    <div className="mx-auto max-w-3xl">
      <button onClick={onBack} className="mb-7 inline-flex items-center gap-2 rounded-xl border border-white/10 px-4 py-2 text-sm text-slate-300 hover:bg-white/5"><ArrowRight className="h-4 w-4" /> العودة</button>
      <div className="mb-6 flex items-center gap-3">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-violet-500/15 text-violet-200"><ShieldCheck className="h-6 w-6" /></div>
        <div><p className="text-xs text-violet-200">TOKFXE</p><h1 className="text-2xl font-black sm:text-3xl">شروط الاستخدام وإرشادات المجتمع</h1></div>
      </div>
      <p className="mb-7 rounded-2xl border border-amber-300/20 bg-amber-300/[0.06] p-4 text-xs leading-7 text-amber-100/90">
        مسودة تشغيلية أولية. يجب مراجعتها قانونياً وتحديد سياسة الخصوصية والاحتفاظ بالبيانات وحقوق المستهلك وفق قوانين البلدان المستهدفة قبل الإطلاق العام.
      </p>
      <div className="space-y-4">
        {sections.map(({ icon: Icon, title, body }) => (
          <section key={title} className="rounded-2xl border border-white/10 bg-white/[0.035] p-5">
            <h2 className="mb-3 flex items-center gap-2 text-base font-extrabold"><Icon className="h-5 w-5 text-violet-200" />{title}</h2>
            <p className="text-sm leading-8 text-slate-300">{body}</p>
          </section>
        ))}
      </div>
      <p className="mt-6 text-xs leading-7 text-slate-500">تاريخ آخر تحديث: {new Date().toLocaleDateString('ar-DZ')} · يجب إظهار النسخة المعتمدة ورقمها وتاريخ سريانها قبل تفعيل التسجيل العام.</p>
    </div>
  </main>
);
