import React from 'react';
import { ArrowLeft, ArrowUpRight, Radio, Users, Video, Wallet, ShieldCheck, Sparkles, MessageCircle, Compass } from 'lucide-react';
import { TokFxeLogo } from '../Common/TokFxeLogo';

interface WelcomePageProps {
  onLogin: () => void;
  onSignup: () => void;
  onExplore: () => void;
  onTerms: () => void;
}

const features = [
  { icon: Video, title: 'فيديوهات ومنشورات', description: 'اكتشف محتوى المجتمع وشارك لحظاتك وأفكارك.' },
  { icon: Radio, title: 'البث المباشر', description: 'تابع البثوث المتاحة وشارك صانعي المحتوى مباشرة.' },
  { icon: Users, title: 'مجموعات عامة', description: 'انضم إلى مجتمعات النقاش وتبادل الرسائل مع الأعضاء.' },
  { icon: MessageCircle, title: 'التواصل', description: 'تواصل مع الأصدقاء عبر الرسائل والمكالمات.' },
  { icon: Wallet, title: 'المحفظة والهدايا', description: 'تابع رصيدك وسجل معاملاتك وهدايا البث.' },
];

export const WelcomePage: React.FC<WelcomePageProps> = ({ onLogin, onSignup, onExplore, onTerms }) => (
  <main dir="rtl" className="relative min-h-full w-full overflow-y-auto bg-[#080914] px-4 py-8 text-white sm:px-8 lg:px-12">
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
      <div className="absolute -right-28 -top-32 h-80 w-80 rounded-full bg-violet-600/20 blur-3xl" />
      <div className="absolute -bottom-40 -left-20 h-96 w-96 rounded-full bg-blue-500/15 blur-3xl" />
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_10%,rgba(139,92,246,.12),transparent_45%)]" />
    </div>

    <div className="relative mx-auto flex min-h-[calc(100dvh-4rem)] w-full max-w-6xl flex-col">
      <header className="flex items-center justify-between">
        <TokFxeLogo size="md" showArabic />
        <button onClick={onExplore} className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-4 py-2 text-xs font-bold text-slate-200 transition hover:bg-white/10">
          تصفح كزائر <ArrowLeft className="h-4 w-4" />
        </button>
      </header>

      <section className="grid flex-1 items-center gap-10 py-12 lg:grid-cols-[1.05fr_.95fr] lg:gap-16">
        <div className="max-w-2xl">
          <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-violet-300/20 bg-violet-400/10 px-3 py-1.5 text-xs font-bold text-violet-200">
            <Sparkles className="h-4 w-4" /> عالمك الاجتماعي يبدأ هنا
          </div>
          <h1 className="text-4xl font-black leading-[1.25] tracking-tight sm:text-5xl lg:text-6xl">
            شارك لحظاتك،
            <span className="mt-2 block bg-gradient-to-l from-blue-300 via-violet-300 to-fuchsia-300 bg-clip-text text-transparent">واكتشف مجتمعك</span>
            في Tokfxe
          </h1>
          <p className="mt-6 max-w-xl text-sm leading-8 text-slate-300 sm:text-base">
            مساحة تجمع الفيديوهات والمنشورات والبث المباشر والتواصل والهدايا الرقمية، بتجربة عربية سهلة على الهاتف والحاسوب.
          </p>

          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <button onClick={onSignup} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-gradient-to-l from-violet-500 to-blue-500 px-7 py-3 text-sm font-extrabold shadow-lg shadow-violet-950/40 transition hover:-translate-y-0.5">
              أنشئ حسابك مجاناً <ArrowUpRight className="h-4 w-4" />
            </button>
            <button onClick={onLogin} className="min-h-12 rounded-2xl border border-white/15 bg-white/[0.04] px-7 py-3 text-sm font-bold text-white transition hover:bg-white/10">
              تسجيل الدخول
            </button>
          </div>
          <p className="mt-4 text-xs text-slate-500">بإمكانك استكشاف المحتوى العام كزائر، بينما تتطلب ميزات النشر والتفاعل حساباً.</p>
        </div>

        <div className="relative mx-auto w-full max-w-xl">
          <div className="absolute -inset-4 rounded-[2rem] bg-gradient-to-br from-violet-500/20 to-blue-500/10 blur-2xl" />
          <div className="relative overflow-hidden rounded-[2rem] border border-violet-200/15 bg-gradient-to-br from-[#191936] via-[#11152b] to-[#0b1020] p-5 shadow-2xl shadow-black/40 sm:p-7">
            <div className="flex items-center justify-between border-b border-white/10 pb-4">
              <div>
                <p className="text-xs text-slate-400">مرحباً بك في</p>
                <p className="mt-1 text-xl font-black tracking-wide">TOKFXE</p>
              </div>
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-500 to-blue-500 shadow-lg shadow-violet-900/40">
                <Sparkles className="h-5 w-5" />
              </div>
            </div>
            <div className="mt-5 grid grid-cols-2 gap-3">
              {features.map(({ icon: Icon, title, description }) => (
                <article key={title} className="min-h-36 rounded-2xl border border-white/10 bg-white/[0.035] p-4 transition hover:border-violet-300/30 hover:bg-white/[0.06]">
                  <div className="mb-3 flex h-9 w-9 items-center justify-center rounded-xl bg-violet-400/10 text-violet-200"><Icon className="h-5 w-5" /></div>
                  <h2 className="text-sm font-extrabold">{title}</h2>
                  <p className="mt-2 text-[11px] leading-6 text-slate-400">{description}</p>
                </article>
              ))}
            </div>
            <div className="mt-4 flex items-center gap-3 rounded-2xl border border-blue-300/15 bg-blue-400/[0.06] p-4">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-400/10 text-blue-200"><Users className="h-5 w-5" /></div>
              <div><p className="text-xs font-bold">مجتمع يصنعه أعضاؤه</p><p className="mt-1 text-[11px] text-slate-400">تابع المبدعين واكتشف الاهتمامات والمحتوى الجديد.</p></div>
            </div>
          </div>
        </div>
      </section>

      <footer className="flex flex-col items-center justify-between gap-3 border-t border-white/10 py-5 text-xs text-slate-500 sm:flex-row">
        <span>© {new Date().getFullYear()} Tokfxe</span>
        <button onClick={onTerms} className="inline-flex items-center gap-2 transition hover:text-violet-200"><ShieldCheck className="h-4 w-4" /> شروط الاستخدام والخصوصية</button>
      </footer>
    </div>
  </main>
);
