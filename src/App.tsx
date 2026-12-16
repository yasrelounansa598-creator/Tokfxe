/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { AppProvider, useApp } from './context/AppContext';
import { BottomNav } from './components/Navigation/BottomNav';
import { FeedView } from './components/Feed/FeedView';
import { ExploreView } from './components/Explore/ExploreView';
import { CreateModal } from './components/Create/CreateModal';
import { InboxView } from './components/Inbox/InboxView';
import { ProfileView } from './components/Profile/ProfileView';
import { GroupsView } from './components/Groups/GroupsView';
import { LiveRoomView } from './components/Live/LiveRoomView';
import { LiveStreamModal } from './components/Live/LiveStreamModal';
import { IncomingCallModal } from './components/Calling/IncomingCallModal';
import { ActiveCallModal } from './components/Calling/ActiveCallModal';
import { AuthModal } from './components/Auth/AuthModal';
import { WalletModal } from './components/Wallet/WalletModal';
import { SettingsModal } from './components/Settings/SettingsModal';
import { AdminPanelModal } from './components/Admin/AdminPanelModal';
import { ReportModal } from './components/Feed/ReportModal';
import { FollowersModal } from './components/Profile/FollowersModal';
import { UserProfileModal } from './components/Profile/UserProfileModal';
import { FollowRequestsModal } from './components/Profile/FollowRequestsModal';
import { Toast } from './components/Common/Toast';
import { AndroidSplashScreen } from './components/Common/AndroidSplashScreen';
import { AuthPage } from './components/Auth/AuthPage';
import { WelcomePage } from './components/Welcome/WelcomePage';
import { TermsPage } from './components/Legal/TermsPage';

const AppContent: React.FC = () => {
  const { currentTab, activeLiveRoom, isAuthenticated, isAuthReady, setCurrentTab } = useApp();
  const [showWelcome, setShowWelcome] = useState(true);
  const [showTerms, setShowTerms] = useState(false);
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('login');

  const openAuth = (mode: 'login' | 'signup') => {
    setAuthMode(mode);
    setShowTerms(false);
    setShowWelcome(false);
    setCurrentTab('auth');
  };

  const enterAsGuest = () => {
    setShowTerms(false);
    setShowWelcome(false);
    setCurrentTab('feed');
  };

  return (
    <div className="fixed inset-0 h-[100dvh] w-full overflow-hidden bg-[#080914] font-arabic text-white antialiased">
      <AndroidSplashScreen />

      {!isAuthReady ? (
        <div className="h-full w-full" aria-label="جاري تحميل Tokfxe" />
      ) : activeLiveRoom ? (
        <LiveRoomView />
      ) : currentTab === 'auth' ? (
        <div className="relative h-full w-full">
          <AuthPage initialMode={authMode} onSuccess={() => setCurrentTab('feed')} onTermsClick={() => { setCurrentTab('feed'); setShowWelcome(true); setShowTerms(true); }} />
          <button
            type="button"
            onClick={() => {
              setCurrentTab('feed');
              setShowWelcome(true);
            }}
            className="absolute right-4 top-4 z-[60] inline-flex items-center gap-2 rounded-full border border-white/15 bg-[#101326]/90 px-3 py-2 text-xs font-bold text-slate-200 shadow-lg backdrop-blur"
          >
            <ArrowRight className="h-4 w-4" /> العودة للترحيب
          </button>
        </div>
      ) : !isAuthenticated && showWelcome ? (
        showTerms ? (
          <TermsPage onBack={() => setShowTerms(false)} />
        ) : (
          <WelcomePage
            onLogin={() => openAuth('login')}
            onSignup={() => openAuth('signup')}
            onExplore={enterAsGuest}
            onTerms={() => setShowTerms(true)}
          />
        )
      ) : (
        <>
          <main className="relative h-full w-full flex-1 overflow-hidden">
            {currentTab === 'feed' && <FeedView />}
            {currentTab === 'explore' && <ExploreView />}
            {currentTab === 'groups' && <GroupsView />}
            {currentTab === 'create' && (
              isAuthenticated ? <CreateModal /> : <AuthPage initialMode="login" onSuccess={() => setCurrentTab('create')} />
            )}
            {currentTab === 'inbox' && (
              isAuthenticated ? <InboxView /> : <AuthPage initialMode="login" onSuccess={() => setCurrentTab('inbox')} />
            )}
            {currentTab === 'profile' && <ProfileView />}
          </main>
          {currentTab !== 'create' && <BottomNav />}
        </>
      )}

      <LiveStreamModal />
      <IncomingCallModal />
      <ActiveCallModal />
      <AuthModal />
      <WalletModal />
      <SettingsModal />
      <AdminPanelModal />
      <ReportModal />
      <FollowersModal />
      <UserProfileModal />
      <FollowRequestsModal />
      <Toast />
    </div>
  );
};

export default function App() {
  return (
    <AppProvider>
      <AppContent />
    </AppProvider>
  );
}
