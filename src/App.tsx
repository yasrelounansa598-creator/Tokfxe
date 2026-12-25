/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { lazy, Suspense, useEffect, useRef } from 'react';
import { AppProvider, useApp } from './context/AppContext';
import { BottomNav } from './components/Navigation/BottomNav';
import { FeedView } from './components/Feed/FeedView';
import { Toast } from './components/Common/Toast';
import { AndroidSplashScreen } from './components/Common/AndroidSplashScreen';
import { AuthPage } from './components/Auth/AuthPage';

// Keep the first screen small. Feature screens and overlays are downloaded only
// when the user opens them, rather than being included in the initial JS bundle.
const ExploreView = lazy(() => import('./components/Explore/ExploreView').then((m) => ({ default: m.ExploreView })));
const CreateModal = lazy(() => import('./components/Create/CreateModal').then((m) => ({ default: m.CreateModal })));
const InboxView = lazy(() => import('./components/Inbox/InboxView').then((m) => ({ default: m.InboxView })));
const ProfileView = lazy(() => import('./components/Profile/ProfileView').then((m) => ({ default: m.ProfileView })));
const LiveRoomView = lazy(() => import('./components/Live/LiveRoomView').then((m) => ({ default: m.LiveRoomView })));
const LiveStreamModal = lazy(() => import('./components/Live/LiveStreamModal').then((m) => ({ default: m.LiveStreamModal })));
const IncomingCallModal = lazy(() => import('./components/Calling/IncomingCallModal').then((m) => ({ default: m.IncomingCallModal })));
const ActiveCallModal = lazy(() => import('./components/Calling/ActiveCallModal').then((m) => ({ default: m.ActiveCallModal })));
const AuthModal = lazy(() => import('./components/Auth/AuthModal').then((m) => ({ default: m.AuthModal })));
const WalletModal = lazy(() => import('./components/Wallet/WalletModal').then((m) => ({ default: m.WalletModal })));
const SettingsModal = lazy(() => import('./components/Settings/SettingsModal').then((m) => ({ default: m.SettingsModal })));
const AdminPanelModal = lazy(() => import('./components/Admin/AdminPanelModal').then((m) => ({ default: m.AdminPanelModal })));
const ReportModal = lazy(() => import('./components/Feed/ReportModal').then((m) => ({ default: m.ReportModal })));
const FollowersModal = lazy(() => import('./components/Profile/FollowersModal').then((m) => ({ default: m.FollowersModal })));
const UserProfileModal = lazy(() => import('./components/Profile/UserProfileModal').then((m) => ({ default: m.UserProfileModal })));
const FollowRequestsModal = lazy(() => import('./components/Profile/FollowRequestsModal').then((m) => ({ default: m.FollowRequestsModal })));

const PageLoading: React.FC = () => (
  <div className="flex h-full w-full items-center justify-center bg-[#080914]" role="status" aria-live="polite">
    <div className="h-7 w-7 animate-spin rounded-full border-2 border-violet-300/25 border-t-violet-300" />
    <span className="sr-only">جارٍ تحميل الصفحة...</span>
  </div>
);

const AppContent: React.FC = () => {
  const {
    currentTab,
    videos,
    setActiveVideoIndex,
    openUserProfile,
    activeLiveRoom,
    isAuthenticated,
    setCurrentTab,
    isSetupLiveModalOpen,
    incomingCall,
    activeCall,
    isAuthModalOpen,
    isWalletModalOpen,
    isSettingsModalOpen,
    isAdminPanelOpen,
    isReportModalOpen,
    isFollowersModalOpen,
    selectedUserProfile,
    isFollowRequestsModalOpen,
  } = useApp();

  const handledDeepLinkRef = useRef<string | null>(null);

  useEffect(() => {
    const linkKey = window.location.search;
    if (!linkKey || handledDeepLinkRef.current === linkKey) return;
    const params = new URLSearchParams(linkKey);
    const videoId = params.get('video');
    if (videoId) {
      const index = videos.findIndex((video) => video.id === videoId);
      if (index >= 0) {
        handledDeepLinkRef.current = linkKey;
        setActiveVideoIndex(index);
        setCurrentTab('feed');
        return;
      }
    }
    const profileUsername = params.get('profile');
    if (profileUsername) {
      const profileVideo = videos.find((video) => video.creator.username === profileUsername);
      if (profileVideo) {
        handledDeepLinkRef.current = linkKey;
        void openUserProfile(profileVideo.creator);
      }
    }
  }, [videos, setActiveVideoIndex, setCurrentTab, openUserProfile]);

  return (
    <div className="fixed inset-0 w-full h-full bg-[#05070B] text-white flex flex-col overflow-hidden font-arabic select-none antialiased">
      <AndroidSplashScreen />

      {activeLiveRoom ? (
        <Suspense fallback={<PageLoading />}>
          <LiveRoomView />
        </Suspense>
      ) : currentTab === 'auth' ? (
        <AuthPage onSuccess={() => setCurrentTab('feed')} />
      ) : (
        <>
          <main className="flex-1 w-full h-full relative overflow-hidden">
            {currentTab === 'feed' && <FeedView />}
            {currentTab === 'explore' && <Suspense fallback={<PageLoading />}><ExploreView /></Suspense>}
            {currentTab === 'create' && (
              isAuthenticated
                ? <Suspense fallback={<PageLoading />}><CreateModal /></Suspense>
                : <AuthPage onSuccess={() => setCurrentTab('create')} />
            )}
            {currentTab === 'inbox' && (
              isAuthenticated
                ? <Suspense fallback={<PageLoading />}><InboxView /></Suspense>
                : <AuthPage onSuccess={() => setCurrentTab('inbox')} />
            )}
            {currentTab === 'profile' && <Suspense fallback={<PageLoading />}><ProfileView /></Suspense>}
          </main>
          {currentTab !== 'create' && <BottomNav />}
        </>
      )}

      {/* Mount overlays only while open; their code is fetched on first use. */}
      <Suspense fallback={null}>
        {isSetupLiveModalOpen && <LiveStreamModal />}
        {incomingCall && <IncomingCallModal />}
        {activeCall && <ActiveCallModal />}
        {isAuthModalOpen && <AuthModal />}
        {isWalletModalOpen && <WalletModal />}
        {isSettingsModalOpen && <SettingsModal />}
        {isAdminPanelOpen && <AdminPanelModal />}
        {isReportModalOpen && <ReportModal />}
        {isFollowersModalOpen && <FollowersModal />}
        {selectedUserProfile && <UserProfileModal />}
        {isFollowRequestsModalOpen && <FollowRequestsModal />}
      </Suspense>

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
