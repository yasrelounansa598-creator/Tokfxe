import React, { useEffect, useState } from 'react';
import { BarChart3, CheckCircle2, Clock, Plus, Trash2, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';

interface LivePollOverlayProps {
  isCreatorModalOpen: boolean;
  onCloseCreatorModal: () => void;
}

export const LivePollOverlay: React.FC<LivePollOverlayProps> = ({
  isCreatorModalOpen,
  onCloseCreatorModal,
}) => {
  const {
    activeLivePoll,
    isBroadcasting,
    voteInLivePoll,
    closePollInLive,
    createPollInLive,
    showToast,
  } = useApp();

  const [question, setQuestion] = useState('');
  const [options, setOptions] = useState<string[]>(['', '']);
  const [durationSeconds, setDurationSeconds] = useState(120);
  const [submitting, setSubmitting] = useState(false);
  const [remainingSeconds, setRemainingSeconds] = useState<number | null>(null);
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    if (!activeLivePoll || activeLivePoll.status !== 'active' || !activeLivePoll.endsAt) {
      setRemainingSeconds(null);
      return;
    }
    const updateTimer = () => {
      const diff = Math.max(
        0,
        Math.ceil((new Date(activeLivePoll.endsAt!).getTime() - Date.now()) / 1000),
      );
      setRemainingSeconds(diff);
    };
    updateTimer();
    const timer = window.setInterval(updateTimer, 1000);
    return () => window.clearInterval(timer);
  }, [activeLivePoll?.pollUid, activeLivePoll?.status, activeLivePoll?.endsAt]);

  const handleAddOption = () => {
    if (options.length >= 4) return;
    setOptions((prev) => [...prev, '']);
  };

  const handleRemoveOption = (index: number) => {
    if (options.length <= 2) return;
    setOptions((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleCreatePoll = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanQuestion = question.trim();
    const cleanOptions = options.map((o) => o.trim()).filter(Boolean);
    if (cleanQuestion.length < 2 || cleanOptions.length < 2) {
      showToast('أدخل سؤالاً وخيارين على الأقل للتصويت.');
      return;
    }
    setSubmitting(true);
    const created = await createPollInLive({
      question: cleanQuestion,
      options: cleanOptions,
      durationSeconds,
    });
    setSubmitting(false);
    if (created) {
      setQuestion('');
      setOptions(['', '']);
      setCollapsed(false);
      onCloseCreatorModal();
    }
  };

  return (
    <>
      {/* Active Poll Card */}
      {activeLivePoll && (
        <div
          dir="rtl"
          onClick={(e) => e.stopPropagation()}
          className="relative z-30 mx-3 mt-1 rounded-2xl border border-cyan-400/30 bg-[#0D1326]/88 backdrop-blur-xl p-3 shadow-lg text-right"
        >
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setCollapsed((v) => !v)}
              className="flex items-center gap-1.5 text-xs font-extrabold text-cyan-200"
            >
              <BarChart3 className="w-4 h-4 text-[#00F2FE]" />
              <span>{activeLivePoll.status === 'active' ? 'تصويت مباشر' : 'نتيجة التصويت'}</span>
            </button>

            <div className="flex items-center gap-2 text-[10px] text-slate-300">
              {remainingSeconds !== null && activeLivePoll.status === 'active' && (
                <span className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2 py-0.5 font-mono">
                  <Clock className="w-3 h-3 text-amber-300" />
                  {remainingSeconds}ث
                </span>
              )}
              <span className="font-mono text-slate-400">{activeLivePoll.totalVotes} صوت</span>
              {isBroadcasting && activeLivePoll.status === 'active' && (
                <button
                  type="button"
                  onClick={() => void closePollInLive(activeLivePoll.pollUid)}
                  className="rounded-full bg-rose-500/20 border border-rose-400/40 px-2 py-0.5 text-[10px] font-bold text-rose-200 hover:bg-rose-500/30"
                >
                  إنهاء
                </button>
              )}
            </div>
          </div>

          {!collapsed && (
            <div className="mt-2 space-y-1.5">
              <p className="text-xs font-bold text-white leading-snug">{activeLivePoll.question}</p>
              <div className="space-y-1.5">
                {activeLivePoll.options.map((option) => {
                  const pct =
                    activeLivePoll.totalVotes > 0
                      ? Math.round((option.votes / activeLivePoll.totalVotes) * 100)
                      : 0;
                  const isMyVote = activeLivePoll.myVoteOptionId === option.id;
                  const canVote =
                    activeLivePoll.status === 'active' && !activeLivePoll.myVoteOptionId;

                  return (
                    <button
                      key={option.id}
                      type="button"
                      disabled={!canVote}
                      onClick={() => void voteInLivePoll(activeLivePoll.pollUid, option.id)}
                      className={`relative w-full overflow-hidden rounded-xl border px-3 py-2 text-right transition-all ${
                        isMyVote
                          ? 'border-[#00F2FE] bg-cyan-500/15'
                          : canVote
                            ? 'border-white/15 bg-white/5 hover:border-cyan-300/60 cursor-pointer'
                            : 'border-white/10 bg-white/5 cursor-default'
                      }`}
                    >
                      <div
                        className="absolute inset-y-0 right-0 bg-gradient-to-l from-cyan-400/25 to-violet-500/20 transition-all duration-300"
                        style={{ width: `${pct}%` }}
                      />
                      <div className="relative z-10 flex items-center justify-between gap-2 text-xs">
                        <span className="font-bold text-white flex items-center gap-1.5">
                          {isMyVote && <CheckCircle2 className="w-3.5 h-3.5 text-[#00F2FE] shrink-0" />}
                          {option.label}
                        </span>
                        <span className="font-mono text-[11px] font-bold text-cyan-200 shrink-0">
                          {pct}% ({option.votes})
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Host Create Poll Modal */}
      {isCreatorModalOpen && (
        <div
          dir="rtl"
          onClick={(e) => e.stopPropagation()}
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
        >
          <div className="w-full max-w-sm rounded-3xl border border-white/15 bg-[#0E1424] p-5 text-right shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-white/10 mb-4">
              <div className="flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-[#00F2FE]" />
                <h3 className="text-sm font-extrabold text-white">إنشاء تصويت مباشر</h3>
              </div>
              <button
                type="button"
                onClick={onCloseCreatorModal}
                className="w-7 h-7 rounded-full flex items-center justify-center text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreatePoll} className="space-y-3">
              <div>
                <label className="text-[11px] font-bold text-slate-300 block mb-1">سؤال التصويت</label>
                <input
                  type="text"
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  maxLength={200}
                  placeholder="مثال: ما التحدي القادم الذي تفضلونه؟"
                  className="w-full rounded-xl bg-black/45 border border-white/15 px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-[#00F2FE]"
                  required
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-bold text-slate-300">الخيارات (2 - 4)</label>
                  {options.length < 4 && (
                    <button
                      type="button"
                      onClick={handleAddOption}
                      className="text-[11px] font-bold text-[#00F2FE] flex items-center gap-1"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      إضافة خيار
                    </button>
                  )}
                </div>
                {options.map((opt, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <input
                      type="text"
                      value={opt}
                      onChange={(e) =>
                        setOptions((prev) => prev.map((item, i) => (i === idx ? e.target.value : item)))
                      }
                      maxLength={70}
                      placeholder={`الخيار ${idx + 1}`}
                      className="flex-1 rounded-xl bg-black/45 border border-white/15 px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-[#00F2FE]"
                      required
                    />
                    {options.length > 2 && (
                      <button
                        type="button"
                        onClick={() => handleRemoveOption(idx)}
                        className="p-2 rounded-xl bg-rose-500/15 text-rose-300 hover:bg-rose-500/25"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>

              <div>
                <label className="text-[11px] font-bold text-slate-300 block mb-1">مدة التصويت</label>
                <div className="grid grid-cols-4 gap-1.5">
                  {[30, 60, 120, 300].map((sec) => (
                    <button
                      key={sec}
                      type="button"
                      onClick={() => setDurationSeconds(sec)}
                      className={`py-1.5 rounded-xl text-[11px] font-bold border ${
                        durationSeconds === sec
                          ? 'bg-neon-gradient border-transparent text-white'
                          : 'bg-white/5 border-white/10 text-slate-300'
                      }`}
                    >
                      {sec >= 60 ? `${sec / 60} د` : `${sec} ث`}
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3 rounded-2xl bg-neon-gradient text-white text-xs font-extrabold shadow-neon-glow disabled:opacity-50"
              >
                {submitting ? 'جارِ الإطلاق...' : 'إطلاق التصويت للمشاهدين'}
              </button>
            </form>
          </div>
        </div>
      )}
    </>
  );
};
