import React, { useRef, useState } from 'react';
import {
  MessageSquare,
  Bell,
  ArrowRight,
  Send,
  Phone,
  Video,
  MoreVertical,
  Heart,
  UserPlus,
  CheckCheck,
  PhoneIncoming,
  PhoneOutgoing,
  PhoneMissed,
  ShieldAlert,
  Image as ImageIcon,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { Creator } from '../../types';
import { uploadMediaToStorage } from '../../services/storageService';

export const InboxView: React.FC = () => {
  const {
    conversations,
    activeConversationId,
    setActiveConversationId,
    setCurrentTab,
    sendDirectMessage,
    notifications,
    markNotificationAsRead,
    showToast,
    startCall,
    callLogs,
    openReportModal,
    openUserProfile,
    requestFollow,
    currentUser,
    userProfile,
  } = useApp();

  const [activeTab, setActiveTab] = useState<'messages' | 'calls' | 'activity'>('messages');
  const [activityFilter, setActivityFilter] = useState<'all' | 'like' | 'comment' | 'follow' | 'gift'>('all');
  const [chatInput, setChatInput] = useState('');
  const [isSendingMessage, setIsSendingMessage] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const mediaInputRef = useRef<HTMLInputElement>(null);
  const [showChatOptions, setShowChatOptions] = useState(false);

  const activeConversation = conversations.find((c) => c.id === activeConversationId);

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    const messageText = chatInput.trim();
    if (!messageText || !activeConversationId || isSendingMessage) return;
    setIsSendingMessage(true);
    try {
      const sent = await sendDirectMessage(activeConversationId, messageText);
      if (sent) setChatInput('');
    } finally {
      setIsSendingMessage(false);
    }
  };

  const handleMediaSelection = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    if (!currentUser?.uid || !activeConversationId) {
      showToast('سجّل الدخول وافتح محادثة قبل إرسال الوسائط.');
      return;
    }
    if (isSendingMessage) return;

    const conversationId = activeConversationId;
    const isVideo = file.type.startsWith('video/');
    const isAudio = file.type.startsWith('audio/');
    if (!isVideo && !isAudio && !file.type.startsWith('image/')) {
      showToast('يمكن إرسال الصور والفيديو والملفات الصوتية فقط.');
      return;
    }

    setIsSendingMessage(true);
    setUploadProgress(0);
    try {
      const uploaded = await uploadMediaToStorage(
        file,
        isVideo ? 'videos' : isAudio ? 'audio' : 'photos',
        currentUser.uid,
        setUploadProgress
      );
      const sent = await sendDirectMessage(
        conversationId,
        '',
        isVideo ? 'video' : isAudio ? 'audio' : 'image',
        uploaded.downloadUrl
      );
      if (!sent) {
        showToast('تم رفع الملف لكن لم تُرسل الرسالة. أعد المحاولة لاحقاً.');
      }
    } catch (error) {
      console.error('[Tok Fxe] Direct message media upload failed:', error);
      showToast(error instanceof Error ? error.message : 'تعذر رفع الوسائط.');
    } finally {
      setIsSendingMessage(false);
      setUploadProgress(null);
    }
  };

  const filteredNotifications = notifications.filter((notification) => {
    const preferences = userProfile.notificationSettings;
    const enabledByPreference =
      notification.type === 'like' ? preferences.likes :
      notification.type === 'comment' || notification.type === 'reply' ? preferences.comments :
      notification.type === 'follow' ? preferences.newFollowers :
      notification.type === 'mention' ? preferences.mentions :
      notification.type === 'live' ? preferences.liveStreams :
      notification.type === 'gift' ? preferences.gifts :
      true;

    if (!enabledByPreference) return false;
    if (activityFilter === 'all') return true;
    if (activityFilter === 'comment') {
      return notification.type === 'comment' || notification.type === 'reply';
    }
    return notification.type === activityFilter;
  });

  const unreadFilteredNotifications = filteredNotifications.filter((notification) => !notification.isRead);

  const markAllFilteredNotificationsAsRead = async () => {
    if (unreadFilteredNotifications.length === 0) return;
    await Promise.all(unreadFilteredNotifications.map((notification) => markNotificationAsRead(notification.id)));
  };

  const getPartnerCreator = (user: {
    id: string;
    name: string;
    username: string;
    avatar: string;
    isVerified: boolean;
  }): Creator => {
    return {
      id: user.id,
      name: user.name,
      username: user.username,
      avatar: user.avatar,
      isVerified: user.isVerified,
      isFollowed: false,
      followersCount: 0,
    };
  };

  return (
    <div className="w-full h-full bg-[#07090E] text-white flex flex-col overflow-hidden pb-16">
      {/* If Chat Thread is active, show the conversation view */}
      {activeConversation ? (
        <div className="w-full h-full flex flex-col bg-[#07090E] animate-in slide-in-from-left duration-200 relative">
          {/* Chat Header */}
          <div className="flex items-center justify-between px-4 py-3 bg-[#0E131F] border-b border-white/10 shrink-0">
            <div className="flex items-center gap-3">
              <button
                onClick={() => {
                  setActiveConversationId(null);
                  setShowChatOptions(false);
                }}
                className="w-8 h-8 rounded-full flex items-center justify-center text-slate-400 hover:text-white"
                title="رجوع"
              >
                <ArrowRight className="w-5 h-5 rotate-180" />
              </button>
              <div
                onClick={() => openUserProfile(getPartnerCreator(activeConversation.user))}
                className="relative cursor-pointer hover:scale-105 transition-transform"
              >
                <img
                  src={activeConversation.user.avatar}
                  alt={activeConversation.user.name}
                  className="w-9 h-9 rounded-full object-cover border border-[#00F2FE]/40"
                />
                {activeConversation.user.isOnline && (
                  <span className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-emerald-500 border border-[#0E131F]" />
                )}
              </div>
              <div
                onClick={() => openUserProfile(getPartnerCreator(activeConversation.user))}
                className="cursor-pointer group"
              >
                <h4 className="text-xs font-bold text-white group-hover:text-[#00F2FE] flex items-center gap-1">
                  {activeConversation.user.name}
                  {activeConversation.user.isVerified && (
                    <span className="text-[10px] text-[#00F2FE]">✓</span>
                  )}
                </h4>
                <span className="text-[10px] text-slate-400">
                  {activeConversation.user.isOnline ? 'متصل الآن' : 'غير متصل'}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2 text-slate-400 relative">
              <button
                onClick={() => startCall(getPartnerCreator(activeConversation.user), 'voice')}
                className="w-8 h-8 rounded-full hover:bg-white/10 flex items-center justify-center hover:text-[#00F2FE] transition-colors"
                title="مكالمة صوتية"
              >
                <Phone className="w-4 h-4" />
              </button>
              <button
                onClick={() => startCall(getPartnerCreator(activeConversation.user), 'video')}
                className="w-8 h-8 rounded-full hover:bg-white/10 flex items-center justify-center hover:text-[#FE2C55] transition-colors"
                title="مكالمة فيديو"
              >
                <Video className="w-4 h-4" />
              </button>
              <button
                onClick={() => setShowChatOptions(!showChatOptions)}
                className="w-8 h-8 rounded-full hover:bg-white/10 flex items-center justify-center hover:text-white transition-colors"
                title="خيارات المحادثة"
              >
                <MoreVertical className="w-4 h-4" />
              </button>

              {/* Chat Options Dropdown */}
              {showChatOptions && (
                <div className="absolute left-0 top-10 w-44 bg-[#0E131F] border border-white/10 rounded-xl shadow-2xl py-1.5 z-30 animate-in fade-in zoom-in-95 duration-150">
                  <button
                    onClick={() => {
                      setShowChatOptions(false);
                      openUserProfile(getPartnerCreator(activeConversation.user));
                    }}
                    className="w-full px-3 py-2 text-right text-xs text-white hover:bg-white/5 flex items-center gap-2"
                  >
                    <span>عرض الملف الشخصي</span>
                  </button>
                  <button
                    onClick={() => {
                      setShowChatOptions(false);
                      openReportModal('user', activeConversation.user.id);
                    }}
                    className="w-full px-3 py-2 text-right text-xs text-rose-400 hover:bg-white/5 flex items-center gap-2"
                  >
                    <ShieldAlert className="w-4 h-4" />
                    <span>إبلاغ عن الحساب</span>
                  </button>
                  <button
                    disabled
                    title="كتم إشعارات المحادثة غير متاح حتى إضافة إعدادات إشعارات مستقلة لكل محادثة."
                    className="w-full px-3 py-2 text-right text-xs text-slate-500 opacity-60 cursor-not-allowed"
                  >
                    كتم الإشعارات
                  </button>
                  <button
                    disabled
                    title="لا يمكن حذف سجل المحادثة قبل توفير حذف آمن من الخادم لجميع المشاركين."
                    className="w-full px-3 py-2 text-right text-xs text-slate-500 opacity-60 cursor-not-allowed border-t border-white/5"
                  >
                    مسح المحادثة
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Messages Scroll Area */}
          <div className="flex-1 overflow-y-auto p-4 space-y-3 no-scrollbar">
            {activeConversation.messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col ${msg.isMine ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[78%] px-3.5 py-2 rounded-2xl text-xs leading-relaxed ${
                    msg.isMine
                      ? 'bg-neon-gradient text-white rounded-br-xs shadow-md'
                      : 'bg-white/10 text-slate-100 rounded-bl-xs border border-white/10'
                  }`}
                >
                  {msg.mediaType === 'image' && msg.mediaUrl && (
                    <a href={msg.mediaUrl} target="_blank" rel="noreferrer" className="block mb-2">
                      <img src={msg.mediaUrl} alt="صورة مرسلة" loading="lazy" className="max-w-full max-h-64 rounded-lg object-contain" />
                    </a>
                  )}
                  {msg.mediaType === 'video' && msg.mediaUrl && (
                    <video src={msg.mediaUrl} controls preload="metadata" className="max-w-full max-h-64 rounded-lg mb-2" />
                  )}
                  {msg.mediaType === 'audio' && msg.mediaUrl && (
                    <audio src={msg.mediaUrl} controls preload="metadata" className="w-full min-w-[220px] max-w-full mb-2" />
                  )}
                  {msg.text && <p className="whitespace-pre-wrap break-words">{msg.text}</p>}
                </div>
                <span className="text-[9px] text-slate-500 mt-1 px-1 flex items-center gap-1 font-mono">
                  {msg.timestamp}
                  {msg.isMine && msg.status === 'delivered' && (
                    <CheckCheck className="w-3 h-3 text-slate-400" aria-label="تم التسليم" />
                  )}
                  {msg.isMine && msg.status === 'read' && (
                    <CheckCheck className="w-3 h-3 text-[#00F2FE]" aria-label="تمت القراءة" />
                  )}
                </span>
              </div>
            ))}
          </div>

          {/* Chat Message Input */}
          <form
            onSubmit={handleSendMessage}
            className="p-3 bg-[#0E131F] border-t border-white/10 flex items-center gap-2 shrink-0"
          >
            <input
              ref={mediaInputRef}
              type="file"
              accept="image/*,video/*,audio/*"
              onChange={handleMediaSelection}
              className="hidden"
              aria-label="اختيار صورة أو فيديو أو ملف صوتي"
            />
            <button
              type="button"
              onClick={() => mediaInputRef.current?.click()}
              disabled={isSendingMessage}
              aria-label="إرفاق صورة أو فيديو أو صوت"
              title="إرفاق صورة أو فيديو أو صوت"
              className="w-9 h-9 rounded-full flex items-center justify-center text-slate-300 hover:text-[#00F2FE] hover:bg-white/5 disabled:opacity-40"
            >
              <ImageIcon className="w-5 h-5" />
            </button>
            <input
              type="text"
              value={chatInput}
              disabled={isSendingMessage}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder="اكتب رسالة خاصة..."
              className="flex-1 bg-white/5 border border-white/10 rounded-full px-4 py-2.5 text-xs text-white placeholder-slate-400 focus:outline-none focus:border-[#00F2FE]"
            />
            <button
              type="submit"
              disabled={!chatInput.trim() || isSendingMessage}
              aria-label={isSendingMessage ? 'جارٍ إرسال الرسالة' : 'إرسال الرسالة'}
              className="w-9 h-9 rounded-full bg-neon-gradient text-white flex items-center justify-center disabled:opacity-40 disabled:cursor-not-allowed shadow-md hover:brightness-110 active:scale-95 transition-all"
            >
              {uploadProgress !== null ? <span className="text-[9px]">{uploadProgress}%</span> : <Send className="w-4 h-4 rotate-180" />}
            </button>
          </form>
        </div>
      ) : (
        /* Conversations & Activity Main View */
        <div className="w-full h-full flex flex-col">
          {/* Top Tabs */}
          <div className="px-4 pt-3 pb-2 border-b border-white/10 bg-[#07090E]/95 backdrop-blur-md shrink-0">
            <div className="flex items-center justify-around bg-white/5 p-1 rounded-xl border border-white/10 mb-2">
              <button
                onClick={() => setActiveTab('messages')}
                className={`flex-1 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
                  activeTab === 'messages'
                    ? 'bg-neon-gradient text-white shadow-sm'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <MessageSquare className="w-3.5 h-3.5" />
                <span>الرسائل</span>
              </button>

              <button
                onClick={() => setActiveTab('calls')}
                className={`flex-1 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
                  activeTab === 'calls'
                    ? 'bg-neon-gradient text-white shadow-sm'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Phone className="w-3.5 h-3.5" />
                <span>المكالمات ({callLogs.length})</span>
              </button>

              <button
                onClick={() => setActiveTab('activity')}
                className={`flex-1 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
                  activeTab === 'activity'
                    ? 'bg-neon-gradient text-white shadow-sm'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Bell className="w-3.5 h-3.5" />
                <span>التنبيهات</span>
              </button>
            </div>
          </div>

          {/* Tab 1: Messages List */}
          {activeTab === 'messages' && (
            <div className="flex-1 overflow-y-auto divide-y divide-white/5 no-scrollbar">
              {conversations.length === 0 ? (
                <div className="flex h-full min-h-[300px] flex-col items-center justify-center px-6 text-center">
                  <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl border border-violet-300/20 bg-violet-500/10 text-violet-200">
                    <MessageSquare className="h-7 w-7" />
                  </div>
                  <h3 className="text-sm font-bold text-white">لا توجد محادثات بعد</h3>
                  <p className="mt-2 max-w-xs text-xs leading-6 text-slate-400">
                    ستظهر محادثاتك الحقيقية هنا بعد أن تبدأ مراسلة أحد الأعضاء.
                  </p>
                  <button
                    type="button"
                    onClick={() => setCurrentTab('explore')}
                    className="mt-4 rounded-xl bg-gradient-to-r from-violet-500 to-blue-500 px-4 py-2.5 text-xs font-bold text-white"
                  >
                    استكشف الأعضاء
                  </button>
                </div>
              ) : conversations.map((conv) => (
                <div
                  key={conv.id}
                  onClick={() => setActiveConversationId(conv.id)}
                  className="flex items-center justify-between p-4 hover:bg-white/5 transition-colors cursor-pointer group"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="relative shrink-0">
                      <img
                        src={conv.user.avatar}
                        alt={conv.user.name}
                        className="w-12 h-12 rounded-full object-cover border border-white/10"
                      />
                      {conv.user.isOnline && (
                        <span className="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-emerald-500 border-2 border-[#07090E]" />
                      )}
                    </div>
                    <div className="min-w-0 text-right">
                      <h4 className="text-xs font-bold text-white group-hover:text-[#00F2FE] transition-colors flex items-center gap-1">
                        {conv.user.name}
                        {conv.user.isVerified && (
                          <span className="text-[10px] text-[#00F2FE]">✓</span>
                        )}
                      </h4>
                      <p className="text-xs text-slate-400 truncate mt-0.5 max-w-[200px]">
                        {conv.lastMessage}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-col items-end gap-1 shrink-0">
                    <span className="text-[10px] text-slate-500 font-mono">
                      {conv.lastMessageTime}
                    </span>
                    {conv.unreadCount > 0 && (
                      <span className="w-4 h-4 bg-[#FE2C55] text-white text-[10px] font-bold rounded-full flex items-center justify-center">
                        {conv.unreadCount}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Tab 2: Call Logs History */}
          {activeTab === 'calls' && (
            <div className="flex-1 overflow-y-auto divide-y divide-white/5 no-scrollbar">
              {callLogs.length === 0 ? (
                <div className="flex h-full min-h-[300px] flex-col items-center justify-center px-6 text-center">
                  <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl border border-blue-300/20 bg-blue-500/10 text-blue-200">
                    <Phone className="h-7 w-7" />
                  </div>
                  <h3 className="text-sm font-bold text-white">لا يوجد سجل مكالمات</h3>
                  <p className="mt-2 max-w-xs text-xs leading-6 text-slate-400">
                    ستظهر هنا المكالمات التي تمت فعلياً من حسابك.
                  </p>
                </div>
              ) : callLogs.map((log) => {
                const partnerCreator: Creator = {
                  id: log.userId,
                  name: log.userName,
                  username: log.userName.toLowerCase().replace(/\s+/g, '_'),
                  avatar: log.userAvatar,
                  isVerified: false,
                  isFollowed: false,
                  followersCount: 0,
                };

                return (
                  <div
                    key={log.id}
                    className="flex items-center justify-between p-4 hover:bg-white/5 transition-colors"
                  >
                    <div className="flex items-center gap-3">
                      <img
                        src={log.userAvatar}
                        alt={log.userName}
                        className="w-11 h-11 rounded-full object-cover border border-white/10"
                      />
                      <div>
                        <h4 className="text-xs font-bold text-white flex items-center gap-1.5">
                          {log.userName}
                        </h4>
                        <div className="flex items-center gap-1.5 text-[11px] mt-0.5">
                          {log.direction === 'incoming' && (
                            <span className="text-emerald-400 flex items-center gap-1">
                              <PhoneIncoming className="w-3.5 h-3.5" /> واردة
                            </span>
                          )}
                          {log.direction === 'outgoing' && (
                            <span className="text-sky-400 flex items-center gap-1">
                              <PhoneOutgoing className="w-3.5 h-3.5" /> صادرة
                            </span>
                          )}
                          {log.direction === 'missed' && (
                            <span className="text-rose-500 flex items-center gap-1">
                              <PhoneMissed className="w-3.5 h-3.5" /> فائتة
                            </span>
                          )}
                          <span className="text-slate-500">·</span>
                          <span className="text-slate-400 font-mono text-[10px]">
                            {log.timestamp} {log.duration && `(${log.duration})`}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => startCall(partnerCreator, 'voice')}
                        className="w-8 h-8 rounded-full bg-white/5 hover:bg-emerald-500/20 text-slate-300 hover:text-emerald-400 border border-white/10 flex items-center justify-center transition-colors"
                        title="معاودة الاتصال الصوتي"
                      >
                        <Phone className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => startCall(partnerCreator, 'video')}
                        className="w-8 h-8 rounded-full bg-white/5 hover:bg-[#FE2C55]/20 text-slate-300 hover:text-[#FE2C55] border border-white/10 flex items-center justify-center transition-colors"
                        title="معاودة الاتصال المرئي"
                      >
                        <Video className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Tab 3: Activity & Notifications */}
          {activeTab === 'activity' && (
            <div className="flex-1 overflow-y-auto no-scrollbar">
              {/* Activity Filters and read-state actions */}
              <div className="space-y-2 p-3 border-b border-white/5">
                {[
                  { label: 'الكل', key: 'all' },
                  { label: 'الإعجابات ❤️', key: 'like' },
                  { label: 'التعليقات 💬', key: 'comment' },
                  { label: 'المتابعات 👤', key: 'follow' },
                  { label: 'الهدايا 🎁', key: 'gift' },
                ].map((item) => (
                  <button
                    key={item.key}
                    onClick={() => setActivityFilter(item.key as any)}
                    className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all border ${
                      activityFilter === item.key
                        ? 'bg-white text-[#07090E] border-white font-bold'
                        : 'bg-white/5 text-slate-400 border-white/10 hover:text-white'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
                {unreadFilteredNotifications.length > 0 && (
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-[10px] text-slate-500">{unreadFilteredNotifications.length} غير مقروء</span>
                    <button
                      type="button"
                      onClick={() => void markAllFilteredNotificationsAsRead()}
                      className="text-[11px] font-bold text-violet-300 hover:text-white transition-colors"
                    >
                      تحديد الكل كمقروء
                    </button>
                  </div>
                )}
              </div>

              {/* Notification Items */}
              <div className="divide-y divide-white/5">
                {filteredNotifications.length === 0 ? (
                  <div className="flex min-h-[260px] flex-col items-center justify-center px-6 text-center">
                    <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-violet-300/20 bg-violet-500/10 text-violet-200">
                      <Bell className="h-6 w-6" />
                    </div>
                    <h3 className="text-sm font-bold text-white">لا توجد تنبيهات جديدة</h3>
                    <p className="mt-2 max-w-xs text-xs leading-6 text-slate-400">
                      ستظهر هنا التفاعلات الحقيقية، مع احترام تفضيلات الإشعارات التي اخترتها.
                    </p>
                  </div>
                ) : filteredNotifications.map((notif) => (
                  <div
                    key={notif.id}
                    className={`flex items-start gap-3 p-4 transition-colors ${
                      notif.isRead ? 'bg-transparent' : 'bg-white/[0.02]'
                    }`}
                  >
                    <img
                      src={notif.user.avatar}
                      alt={notif.user.name}
                      className="w-11 h-11 rounded-full object-cover border border-white/10 shrink-0"
                    />
                    <div className="flex-1 min-w-0 text-right">
                      <p className="text-xs text-white leading-relaxed">
                        <span className="font-bold">{notif.user.name}</span>{' '}
                        <span className="text-slate-300">{notif.text}</span>
                      </p>
                      <div className="mt-1 flex items-center gap-2">
                        <span className="text-[10px] text-slate-500 font-mono">{notif.time}</span>
                        {!notif.isRead && (
                          <button
                            type="button"
                            onClick={() => void markNotificationAsRead(notif.id)}
                            className="text-[10px] text-violet-300 hover:text-white"
                          >
                            تحديد كمقروء
                          </button>
                        )}
                      </div>
                    </div>

                    {notif.type === 'gift' ? (
                      <span className="px-3 py-1 rounded-lg bg-amber-500/15 border border-amber-400/20 text-amber-200 text-[11px] font-bold shrink-0">
                        🎁 هدية
                      </span>
                    ) : notif.type === 'follow' && notif.user.id ? (
                      <button
                        onClick={() => {
                          const actorId = notif.user.id;
                          if (actorId) void requestFollow(actorId);
                        }}
                        className="px-3 py-1 bg-neon-gradient text-white text-[11px] font-bold rounded-lg shrink-0 shadow-sm"
                      >
                        متابعة
                      </button>
                    ) : notif.videoPoster ? (
                      <img
                        src={notif.videoPoster}
                        alt="video"
                        className="w-10 h-12 rounded-lg object-cover border border-white/10 shrink-0"
                      />
                    ) : null}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
