import React from 'react';
import { Home, Compass, Users, MessageSquare, User, Plus } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { TabType } from '../../types';

export const BottomNav: React.FC = () => {
  const { currentTab, setCurrentTab, conversations, isAuthenticated, showToast } = useApp();
  const totalUnread = conversations.reduce((acc, conv) => acc + conv.unreadCount, 0);

  const handleTabSelection = (targetTab: TabType) => {
    if (!isAuthenticated && (targetTab === 'create' || targetTab === 'inbox' || targetTab === 'profile')) {
      showToast('هذه الصفحة مخصصة للأعضاء. يرجى تسجيل الدخول أو إنشاء حساب 🔒');
      setCurrentTab('auth');
      return;
    }
    setCurrentTab(targetTab);
  };

  const tabs: { id: TabType; label: string; icon: React.ReactNode }[] = [
    { id: 'feed', label: 'الرئيسية', icon: <Home className="w-5 h-5 transition-transform" /> },
    { id: 'explore', label: 'استكشف', icon: <Compass className="w-5 h-5 transition-transform" /> },
    { id: 'groups', label: 'المجموعات', icon: <Users className="w-5 h-5 transition-transform" /> },
    { id: 'create', label: 'إنشاء', icon: null },
    {
      id: 'inbox',
      label: 'صندوق الوارد',
      icon: (
        <div className="relative">
          <MessageSquare className="w-5 h-5 transition-transform" />
          {totalUnread > 0 && (
            <span className="absolute -top-1 -right-1.5 min-w-4 h-4 px-1 bg-[#8065ed] text-white text-[10px] font-bold rounded-full flex items-center justify-center border border-[#080914]">
              {totalUnread}
            </span>
          )}
        </div>
      ),
    },
    { id: 'profile', label: 'صفحتي', icon: <User className="w-5 h-5 transition-transform" /> },
  ];

  return (
    <nav className="fixed bottom-0 inset-x-0 z-40 bg-[#0a0c1b]/95 backdrop-blur-xl border-t border-violet-300/10 px-2 py-1 w-full pb-[env(safe-area-inset-bottom,4px)] select-none">
      <div className="max-w-lg mx-auto flex items-center justify-around h-13">
        {tabs.map((tab) => {
          if (tab.id === 'create') {
            return (
              <button
                key={tab.id}
                onClick={() => handleTabSelection('create')}
                className="relative group min-w-[54px] min-h-[44px] flex items-center justify-center px-2 focus:outline-none cursor-pointer"
                aria-label="إنشاء محتوى جديد في Tok Fxe"
              >
                <span className="relative w-11 h-8 rounded-xl flex items-center justify-center bg-gradient-to-br from-violet-500 to-blue-500 shadow-[0_5px_18px_rgba(105,91,230,.38)] transition-transform active:scale-90">
                  <span className="absolute inset-[1px] rounded-[11px] bg-[#11142a] flex items-center justify-center">
                    <Plus className="w-5 h-5 text-white stroke-[2.5]" />
                  </span>
                </span>
              </button>
            );
          }
          const isActive = currentTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => handleTabSelection(tab.id)}
              className={`flex-1 min-h-[44px] flex flex-col items-center justify-center py-1 transition-colors duration-150 cursor-pointer ${isActive ? 'text-white font-bold' : 'text-slate-400 hover:text-slate-200'}`}
              aria-current={isActive ? 'page' : undefined}
            >
              <div className="relative flex items-center justify-center">
                {tab.icon}
                {isActive && <span className="absolute -bottom-1 w-1 h-1 bg-gradient-to-r from-violet-400 to-blue-400 rounded-full" />}
              </div>
              <span className={`text-[11px] mt-1 whitespace-nowrap ${isActive ? 'text-violet-200' : 'text-slate-400'}`}>
                {tab.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
