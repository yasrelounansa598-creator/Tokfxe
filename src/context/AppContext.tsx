import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import {
  VideoItem,
  CommentItem,
  CommentReply,
  Conversation,
  NotificationItem,
  UserProfile,
  TabType,
  FeedSubTab,
  LiveStreamRoom,
  LiveComment,
  LiveGift,
  Creator,
  CoinPackage,
  WalletTransaction,
  CallLogItem,
  ActiveCallState,
  ContentReport,
  FollowRequest,
} from '../types';
import { INITIAL_USER, GIFTS_CATALOG } from '../data/mockData';
import { soundEffects } from '../utils/audioSynthesizer';
import { loadWallet, purchaseWalletGift, sendWalletGift } from '../services/walletService';
import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  updateProfile as updateFirebaseProfile,
  sendPasswordResetEmail,
  User as FirebaseUser,
} from 'firebase/auth';
import {
  auth,
  isFirebaseConfigured,
  getMissingFirebaseKeys,
  mapFirebaseAuthError,
} from '../firebase/config';
import { db } from '../firebase/firestore';
import defaultPostPoster from '../assets/images/fextok_neon_card1_1793478794414.jpg';
import {
  getUserProfile,
  getUserProfileByUsername,
  createUserProfileWithUniqueUsername,
  isUsernameAvailable,
  updateUserProfile as updateFirestoreUserProfile,
} from '../services/userService';
import {
  createFirestorePost,
  subscribeToPublicPosts,
  getUserPosts,
  deleteFirestorePost,
  updatePostVisibility,
  recordPostView,
} from '../services/postService';
import type { FirestorePost } from '../services/postService';
import {
  followUser,
  unfollowUser,
  getFollowStatus,
  acceptFollowRequest as acceptFsFollowRequest,
  rejectFollowRequest as rejectFsFollowRequest,
  subscribeToFollowingIds,
} from '../services/followService';
import { subscribeToPublicReposts } from '../services/repostService';
import type { RepostFeedEntry } from '../services/repostService';
import {
  toggleLikePost,
  hasUserLikedPost,
  addPostComment,
  subscribeToPostComments,
} from '../services/interactionService';
import { subscribeToGiftNotifications } from '../services/notificationService';
import {
  subscribeToUserConversations,
  subscribeToConversationMessages,
  sendFirestoreDirectMessage,
  ensureFirestoreConversation,
} from '../services/messageService';
import {
  RTC_CONFIG,
  acquireUserMedia,
  initiateFirestoreCall,
  answerFirestoreCall,
  endFirestoreCall,
  sendFirestoreIceCandidate,
  subscribeToIncomingCalls,
  subscribeToCallSession,
  subscribeToRemoteIceCandidates,
} from '../services/callService';

interface AppContextType {
  // Navigation
  currentTab: TabType;
  setCurrentTab: (tab: TabType) => void;
  feedSubTab: FeedSubTab;
  setFeedSubTab: (tab: FeedSubTab) => void;

  // Video Feed & Actions
  videos: VideoItem[];
  activeVideoIndex: number;
  setActiveVideoIndex: (index: number) => void;
  toggleLike: (videoId: string) => void;
  toggleBookmark: (videoId: string) => void;
  toggleFollow: (creatorId: string) => void;
  comments: Record<string, CommentItem[]>;
  addComment: (videoId: string, text: string) => void;
  addCommentReply: (videoId: string, commentId: string, text: string) => void;
  toggleCommentLike: (videoId: string, commentId: string) => void;
  addNewVideo: (video: Partial<VideoItem>) => void;
  downloadVideo: (video: VideoItem) => void;

  // Live Streaming Suite
  liveRooms: LiveStreamRoom[];
  activeLiveRoom: LiveStreamRoom | null;
  isBroadcasting: boolean;
  isSetupLiveModalOpen: boolean;
  setIsSetupLiveModalOpen: (open: boolean) => void;
  isEndStreamModalOpen: boolean;
  setIsEndStreamModalOpen: (open: boolean) => void;
  isGiftDrawerOpen: boolean;
  setIsGiftDrawerOpen: (open: boolean) => void;
  isInviteGuestDrawerOpen: boolean;
  setIsInviteGuestDrawerOpen: (open: boolean) => void;
  activeLiveComments: LiveComment[];
  activeGiftBanner: { gift: LiveGift; senderName: string } | null;
  userCameraStream: MediaStream | null;
  lastStreamSummary: {
    title: string;
    duration: string;
    peakViewers: number;
    likes: number;
    diamonds: number;
  } | null;

  startBroadcasting: (params: { title: string; category: string; coverUrl?: string; isPrivate?: boolean; type?: 'video' | 'audio' }) => Promise<void>;
  switchLiveCamera: () => Promise<void>;
  endBroadcasting: () => void;
  confirmEndStreamAndSave: (saveReplay: boolean) => void;
  joinLiveRoom: (roomId: string) => void;
  leaveLiveRoom: () => void;
  sendLiveComment: (text: string) => void;
  sendLiveGift: (giftId: string) => Promise<void>;
  sendLiveHeart: () => void;
  inviteCoHost: (creator: Creator) => void;
  endCoHost: () => void;

  // Messaging & Calling
  conversations: Conversation[];
  activeConversationId: string | null;
  setActiveConversationId: (id: string | null) => void;
  openDirectConversation: (partner: Creator) => Promise<boolean>;
  sendDirectMessage: (conversationId: string, text: string, mediaType?: 'text' | 'image' | 'video' | 'audio', mediaUrl?: string) => Promise<boolean>;
  activeCall: ActiveCallState | null;
  incomingCall: ActiveCallState | null;
  callLogs: CallLogItem[];
  startCall: (partner: Creator, type: 'voice' | 'video') => void;
  answerCall: () => void;
  rejectCall: () => void;
  endCall: () => void;
  toggleCallMute: () => void;
  toggleCallCamera: () => void;

  // Wallet & Store
  walletTransactions: WalletTransaction[];
  walletBalance: number | null;
  walletDiamondsEarned: number | null;
  walletInventory: Record<string, number>;
  supporterLevel: number | null;
  creatorLevel: number | null;
  supporterXp: number | null;
  creatorXp: number | null;
  buyGift: (giftId: string) => Promise<void>;
  walletLoading: boolean;
  walletError: string | null;
  refreshWallet: () => Promise<void>;
  isWalletModalOpen: boolean;
  setIsWalletModalOpen: (open: boolean) => void;
  buyCoins: (pkg: CoinPackage) => void;

  // Profile & Auth
  userProfile: UserProfile;
  currentUser: FirebaseUser | null;
  isAuthReady: boolean;
  isFirebaseConfigured: boolean;
  updateProfile: (profile: Partial<UserProfile>) => void;
  isAuthenticated: boolean;
  isAuthModalOpen: boolean;
  setIsAuthModalOpen: (open: boolean) => void;
  authModalMode: 'login' | 'signup' | 'forgot';
  setAuthModalMode: (mode: 'login' | 'signup' | 'forgot') => void;
  loginUser: (email: string, pass: string) => Promise<{ success: boolean; error?: string }>;
  signupUser: (name: string, username: string, email: string, pass: string) => Promise<{ success: boolean; error?: string }>;
  logoutUser: () => Promise<void>;
  sendPasswordReset: (email: string) => Promise<{ success: boolean; error?: string }>;
  deleteAccount: () => void;

  // Settings & Moderation
  isSettingsModalOpen: boolean;
  setIsSettingsModalOpen: (open: boolean) => void;
  isAdminPanelOpen: boolean;
  setIsAdminPanelOpen: (open: boolean) => void;
  reports: ContentReport[];
  isReportModalOpen: boolean;
  setIsReportModalOpen: (open: boolean) => void;
  reportTarget: { type: 'video' | 'comment' | 'user'; id: string } | null;
  openReportModal: (type: 'video' | 'comment' | 'user', id: string) => void;
  submitReport: (reason: string, details?: string) => void;
  resolveReport: (reportId: string, action: 'delete_content' | 'ban_user' | 'dismiss') => void;
  blockUser: (creator: Creator) => void;
  unblockUser: (creatorId: string) => void;

  // User Profile Viewing & Social Network
  selectedUserProfile: Creator | null;
  openUserProfile: (creator: Creator) => void;
  closeUserProfile: () => void;
  followRequests: FollowRequest[];
  requestFollow: (creatorId: string) => void;
  acceptFollowRequest: (requestId: string) => void;
  rejectFollowRequest: (requestId: string) => void;
  isFollowRequestsModalOpen: boolean;
  setIsFollowRequestsModalOpen: (open: boolean) => void;
  changePostPrivacy: (postId: string, privacy: 'public' | 'followers' | 'friends' | 'private') => Promise<void>;
  deletePost: (postId: string) => void;

  // Followers & Following Modal
  isFollowersModalOpen: boolean;
  setIsFollowersModalOpen: (open: boolean) => void;
  followersModalType: 'followers' | 'following';
  setFollowersModalType: (type: 'followers' | 'following') => void;

  // Notifications & Sound
  notifications: NotificationItem[];
  markNotificationAsRead: (id: string) => void;
  isMuted: boolean;
  toggleMute: () => void;
  activeDrawer: 'none' | 'comment' | 'share' | 'sound';
  setActiveDrawer: (drawer: 'none' | 'comment' | 'share' | 'sound') => void;
  toastMessage: string | null;
  showToast: (msg: string) => void;
}

const AppContext = createContext<AppContextType | undefined>(undefined);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // Navigation & SubTabs
  const [currentTab, setCurrentTab] = useState<TabType>('feed');
  const [feedSubTab, setFeedSubTab] = useState<FeedSubTab>('foryou');
  const [activeVideoIndex, setActiveVideoIndex] = useState<number>(0);
  const [isMuted, setIsMuted] = useState<boolean>(true);
  const [activeDrawer, setActiveDrawer] = useState<'none' | 'comment' | 'share' | 'sound'>('none');
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Real Firebase Auth State (Zero reliance on localStorage for authentication status)
  const [currentUser, setCurrentUser] = useState<FirebaseUser | null>(null);
  const [isAuthReady, setIsAuthReady] = useState<boolean>(false);
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(false);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<'login' | 'signup' | 'forgot'>('login');

  // Modals & Panels State
  const [isWalletModalOpen, setIsWalletModalOpen] = useState(false);
  const [isSettingsModalOpen, setIsSettingsModalOpen] = useState(false);
  const [isAdminPanelOpen, setIsAdminPanelOpen] = useState(false);
  const [isReportModalOpen, setIsReportModalOpen] = useState(false);
  const [reportTarget, setReportTarget] = useState<{ type: 'video' | 'comment' | 'user'; id: string } | null>(null);
  const [isFollowersModalOpen, setIsFollowersModalOpen] = useState(false);
  const [followersModalType, setFollowersModalType] = useState<'followers' | 'following'>('followers');

  // Selected other user profile to view & follow requests
  const [selectedUserProfile, setSelectedUserProfile] = useState<Creator | null>(null);
  const [isFollowRequestsModalOpen, setIsFollowRequestsModalOpen] = useState(false);
  // Follow relationships are account-scoped server data; do not seed fake contacts.
  const [followRequests, setFollowRequests] = useState<FollowRequest[]>([]);

  useEffect(() => {
    localStorage.setItem('tokfxe_follow_requests', JSON.stringify(followRequests));
  }, [followRequests]);

  // Calling State
  const [activeCall, setActiveCall] = useState<ActiveCallState | null>(null);
  const [incomingCall, setIncomingCall] = useState<ActiveCallState | null>(null);
  // Only real call events should appear in call history.
  const [callLogs, setCallLogs] = useState<CallLogItem[]>([]);

  // WebRTC Peer Connection & Stream References
  const peerConnectionRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const callSessionUnsubRef = useRef<(() => void) | null>(null);
  const iceCandidatesUnsubRef = useRef<(() => void) | null>(null);
  const activeCallIdRef = useRef<string | null>(null);
  const callSetupInProgressRef = useRef(false);


  // Wallet & Reports State
  const [walletTransactions, setWalletTransactions] = useState<WalletTransaction[]>([]);
  const [walletBalance, setWalletBalance] = useState<number | null>(null);
  const [walletDiamondsEarned, setWalletDiamondsEarned] = useState<number | null>(null);
  const [walletInventory, setWalletInventory] = useState<Record<string, number>>({});
  const [supporterLevel, setSupporterLevel] = useState<number | null>(null);
  const [creatorLevel, setCreatorLevel] = useState<number | null>(null);
  const [supporterXp, setSupporterXp] = useState<number | null>(null);
  const [creatorXp, setCreatorXp] = useState<number | null>(null);
  const [walletLoading, setWalletLoading] = useState(false);
  const [walletError, setWalletError] = useState<string | null>(null);
  const [reports, setReports] = useState<ContentReport[]>(() => {
    const saved = localStorage.getItem('fextok_reports');
    if (!saved) return [];
    try {
      const parsed = JSON.parse(saved);
      return Array.isArray(parsed)
        ? parsed.filter((report) => !['rep-1', 'rep-2'].includes(String(report?.id || '')))
        : [];
    } catch {
      return [];
    }
  });

  // Live Stream State
  const [liveRooms, setLiveRooms] = useState<LiveStreamRoom[]>(() => {
    const saved = localStorage.getItem('fextok_live_rooms');
    if (!saved) return [];
    try {
      const parsed = JSON.parse(saved);
      if (!Array.isArray(parsed)) return [];
      // Remove bundled sample rooms but retain real local rooms.
      return parsed.filter((room) => !['live-1', 'live-2', 'live-3'].includes(String(room?.id || '')));
    } catch {
      return [];
    }
  });
  const [activeLiveRoom, setActiveLiveRoom] = useState<LiveStreamRoom | null>(null);
  const [isBroadcasting, setIsBroadcasting] = useState(false);
  const [isSetupLiveModalOpen, setIsSetupLiveModalOpen] = useState(false);
  const [isEndStreamModalOpen, setIsEndStreamModalOpen] = useState(false);
  const [isGiftDrawerOpen, setIsGiftDrawerOpen] = useState(false);
  const [isInviteGuestDrawerOpen, setIsInviteGuestDrawerOpen] = useState(false);
  const [activeLiveComments, setActiveLiveComments] = useState<LiveComment[]>([]);
  const [activeGiftBanner, setActiveGiftBanner] = useState<{ gift: LiveGift; senderName: string } | null>(null);
  const [userCameraStream, setUserCameraStream] = useState<MediaStream | null>(null);
  const [broadcastStartTime, setBroadcastStartTime] = useState<number | null>(null);
  const [lastStreamSummary, setLastStreamSummary] = useState<{
    title: string;
    duration: string;
    peakViewers: number;
    likes: number;
    diamonds: number;
  } | null>(null);

  // User & Data State
  const [userProfile, setUserProfile] = useState<UserProfile>(() => {
    const saved = localStorage.getItem('fextok_user_profile');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        return {
          ...INITIAL_USER,
          ...parsed,
          // Never trust persisted client-side role data.
          isAdmin: false,
          securitySettings: {
            ...INITIAL_USER.securitySettings,
            ...(parsed.securitySettings || {}),
            // Device/session management is not backed by a trusted session API yet.
            // Do not display demo sessions from the bundled sample profile.
            activeSessions: [],
            blockedUsers: parsed.securitySettings?.blockedUsers || [],
          },
          notificationSettings: {
            ...INITIAL_USER.notificationSettings,
            ...(parsed.notificationSettings || {}),
          },
          replays: Array.isArray(parsed.replays) ? parsed.replays : [],
        };
      } catch {
        return INITIAL_USER;
      }
    }
    return INITIAL_USER;
  });

  // These MP4s are bundled demonstration media, not creator uploads.
  // Exclude them from cached, seeded, Firestore and reposted feed entries.
  const BUNDLED_DEMO_VIDEO_FILES = [
    'fextok_cyber_city.mp4',
    'fextok_coffee_art.mp4',
    'fextok_neon_dance.mp4',
    'fextok_tech_gaming.mp4',
  ] as const;

  const isBundledDemoVideoUrl = (value: unknown): boolean => {
    const url = String(value || '').toLowerCase().split(/[?#]/, 1)[0];
    return BUNDLED_DEMO_VIDEO_FILES.some((file) => url.includes(file));
  };

  const BUNDLED_DEMO_VIDEO_IDS = new Set([
    'vid-1', 'vid-2', 'vid-3', 'vid-4',
    'post-photo-1', 'post-thought-1', 'post-followers-1', 'post-private-me',
  ]);

  const isBundledTestVideo = (video: Partial<VideoItem>): boolean => (
    BUNDLED_DEMO_VIDEO_IDS.has(String(video.id || '')) ||
    isBundledDemoVideoUrl(video.videoUrl) ||
    video.creator?.username === 'fextok_tech' ||
    video.creator?.username === 'tokfxe_tech'
  );

  const [videos, setVideos] = useState<VideoItem[]>(() => {
    const saved = localStorage.getItem('fextok_videos');
    if (!saved) return [];

    try {
      const parsed = JSON.parse(saved) as VideoItem[];
      if (!Array.isArray(parsed)) return [];

      // Purge the bundled demo regardless of its cached ID or creator metadata.
      // Preserve every unrelated user-created post.
      return parsed.filter((video) => !isBundledTestVideo(video));
    } catch {
      return [];
    }
  });

  const [comments, setComments] = useState<Record<string, CommentItem[]>>(() => {
    const saved = localStorage.getItem('fextok_comments');
    if (!saved) return {};
    try {
      const parsed = JSON.parse(saved) as Record<string, CommentItem[]>;
      return Object.fromEntries(
        Object.entries(parsed).filter(([videoId]) => !BUNDLED_DEMO_VIDEO_IDS.has(videoId))
      );
    } catch {
      return {};
    }
  });

  // Private conversations are account-scoped server data; never hydrate them from shared localStorage.
  const [conversations, setConversations] = useState<Conversation[]>([]);

  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);

  // Gift notifications are server-created and account-scoped; keep them live across devices.
  useEffect(() => {
    if (!currentUser?.uid || !db) {
      setNotifications([]);
      return;
    }
    return subscribeToGiftNotifications(
      currentUser.uid,
      (remoteItems) => {
        setNotifications((previous) => {
          const localItems = previous.filter((item) => !item.id.startsWith('gift-remote-'));
          return [...remoteItems, ...localItems].slice(0, 100);
        });
      },
      (error) => console.warn('[Tok Fxe] Gift notification subscription failed:', error),
    );
  }, [currentUser?.uid]);

  // Persistence
  useEffect(() => {
    localStorage.setItem('fextok_videos', JSON.stringify(videos));
  }, [videos]);

  useEffect(() => {
    localStorage.setItem('fextok_user_profile', JSON.stringify(userProfile));
  }, [userProfile]);

  // Clear cached private chats whenever the signed-in account changes or signs out.
  useEffect(() => {
    if (!isAuthReady) return;
    setActiveConversationId(null);
    setConversations([]);
  }, [currentUser?.uid, isAuthReady]);

  // Load private conversations from Firestore for the authenticated account.
  useEffect(() => {
    if (!currentUser || !db) return;

    let cancelled = false;
    let latestSnapshotVersion = 0;
    const unsubscribe = subscribeToUserConversations(
      currentUser.uid,
      async (items) => {
        const snapshotVersion = ++latestSnapshotVersion;
        try {
          const hydrated = await Promise.all(items.map(async (item) => {
            const partnerId = item.participantIds.find((id) => id !== currentUser.uid);
            if (!partnerId) return null;
            const profile = await getUserProfile(partnerId);
            if (!profile) return null;
            return {
              id: item.id,
              user: {
                id: partnerId,
                name: profile.displayName || profile.username,
                username: profile.username,
                avatar: profile.photoURL || '',
                isOnline: false,
                isVerified: profile.isVerified === true,
              },
              lastMessage: item.lastMessage || '',
              lastMessageTime: item.lastMessageAt
                ? new Date(item.lastMessageAt).toLocaleTimeString('ar-DZ', { hour: '2-digit', minute: '2-digit' })
                : '',
              unreadCount: 0,
              messages: [],
            } as Conversation;
          }));
          if (!cancelled && snapshotVersion === latestSnapshotVersion) {
            setConversations(hydrated.filter((item): item is Conversation => item !== null));
          }
        } catch (error) {
          if (!cancelled) {
            console.warn('[Tok Fxe] Failed to load private conversations:', error);
            showToast('تعذر تحميل المحادثات من الخادم.');
          }
        }
      },
      (error) => {
        if (!cancelled) {
          console.warn('[Tok Fxe] Conversation subscription failed:', error.message);
          showToast('تعذر الاتصال بمحادثات Firestore. تحقق من القواعد والاتصال.');
        }
      }
    );

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [currentUser?.uid]);

  // Keep the selected conversation's messages synchronized across devices.
  useEffect(() => {
    if (!currentUser || !db || !activeConversationId) return;

    const unsubscribe = subscribeToConversationMessages(
      activeConversationId,
      (items) => {
        setConversations((previous) => previous.map((conversation) => {
          if (conversation.id !== activeConversationId) return conversation;
          const messages = items.map((item) => ({
            id: item.id,
            conversationId: activeConversationId,
            senderId: item.senderId,
            text: item.text,
            timestamp: new Date(item.createdAt).toLocaleTimeString('ar-DZ', { hour: '2-digit', minute: '2-digit' }),
            isMine: item.senderId === currentUser.uid,
            status: 'sent' as const,
            mediaType: item.mediaType,
            mediaUrl: item.mediaUrl,
          }));
          return { ...conversation, messages };
        }));
      },
      (error) => {
        console.warn('[Tok Fxe] Message subscription failed:', error.message);
        showToast('تعذر تحميل رسائل هذه المحادثة.');
      }
    );

    return unsubscribe;
  }, [currentUser?.uid, activeConversationId]);

  const refreshWallet = async (): Promise<void> => {
    if (!currentUser) {
      setWalletBalance(null);
      setWalletDiamondsEarned(null);
      setWalletInventory({});
      setSupporterLevel(null);
      setCreatorLevel(null);
      setSupporterXp(null);
      setCreatorXp(null);
      setWalletTransactions([]);
      setWalletError('سجّل الدخول لعرض محفظتك.');
      return;
    }

    setWalletLoading(true);
    setWalletError(null);
    try {
      const snapshot = await loadWallet(currentUser);
      setWalletBalance(snapshot.coinBalance);
      setWalletDiamondsEarned(snapshot.diamondsEarned);
      setWalletInventory(snapshot.inventory);
      setSupporterLevel(snapshot.supporterLevel);
      setCreatorLevel(snapshot.creatorLevel);
      setSupporterXp(snapshot.supporterXp);
      setCreatorXp(snapshot.creatorXp);
      setWalletTransactions(snapshot.transactions);
    } catch (error) {
      setWalletBalance(null);
      setWalletDiamondsEarned(null);
      setWalletInventory({});
      setSupporterLevel(null);
      setCreatorLevel(null);
      setSupporterXp(null);
      setCreatorXp(null);
      setWalletTransactions([]);
      setWalletError(error instanceof Error ? error.message : 'تعذر تحميل المحفظة.');
    } finally {
      setWalletLoading(false);
    }
  };

  useEffect(() => {
    void refreshWallet();
  }, [currentUser?.uid]);

  useEffect(() => {
    localStorage.setItem('fextok_reports', JSON.stringify(reports));
  }, [reports]);

  useEffect(() => {
    localStorage.setItem('fextok_call_logs', JSON.stringify(callLogs));
  }, [callLogs]);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 2800);
  };

  // Real Firebase Auth Lifecycle (onAuthStateChanged) & Firestore Profile Sync
  useEffect(() => {
    if (!auth) {
      setIsAuthReady(true);
      setIsAuthenticated(false);
      setCurrentUser(null);
      setUserProfile((prev) => ({ ...prev, isAdmin: false }));
      return;
    }

    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (user) {
        setCurrentUser(user);
        setIsAuthenticated(true);

        // Derive the admin UI affordance only from the signed Firebase custom claim.
        // The backend independently enforces admin authorization on every admin endpoint.
        try {
          const tokenResult = await user.getIdTokenResult();
          setUserProfile((prev) => ({
            ...prev,
            id: user.uid,
            isAdmin: tokenResult.claims.admin === true,
          }));
        } catch (error) {
          setUserProfile((prev) => ({ ...prev, id: user.uid, isAdmin: false }));
          console.warn('[Tok Fxe] Failed to read Firebase role claims:', error);
        }

        // Verify Firebase identity with Tokfxe backend (non-blocking).
        void user.getIdToken()
          .then(async (idToken) => {
            const response = await fetch('/api/auth/me', {
              headers: {
                Authorization: `Bearer ${idToken}`,
                Accept: 'application/json',
              },
            });

            if (!response.ok) {
              throw new Error(`Backend responded with HTTP ${response.status}`);
            }

            const result = await response.json() as {
              authenticated?: boolean;
              user?: { uid?: string };
            };

            if (result.authenticated !== true || result.user?.uid !== user.uid) {
              throw new Error('Backend identity verification failed');
            }

            console.info('[Tok Fxe] Backend authentication verified.');
          })
          .catch((error: unknown) => {
            console.warn(
              '[Tok Fxe] Backend authentication check failed:',
              error instanceof Error ? error.message : 'Unknown error'
            );
          });

        // Attempt to load Firestore profile
        if (db) {
          try {
            let profile = await getUserProfile(user.uid);
            if (!profile) {
              // First time signin or missing Firestore doc: auto-reserve
              const fallbackUsername = (user.displayName || user.email?.split('@')[0] || `user_${user.uid.slice(0, 5)}`)
                .replace(/[^a-zA-Z0-9_]/g, '')
                .toLowerCase() || `user_${user.uid.slice(0, 5)}`;

              const res = await createUserProfileWithUniqueUsername(user.uid, {
                displayName: user.displayName || 'مستخدم Tok Fxe',
                username: fallbackUsername,
                email: user.email || '',
                photoURL: user.photoURL || undefined,
              });
              if (res.profile) {
                profile = res.profile;
              }
            }

            if (profile) {
              setUserProfile((prev) => ({
                ...prev,
                id: profile.uid,
                name: profile.displayName || prev.name,
                username: profile.username || prev.username,
                email: profile.email || prev.email,
                avatar: profile.photoURL || prev.avatar,
                bio: profile.bio || prev.bio,
                followersCount: profile.followersCount ?? prev.followersCount,
                followingCount: profile.followingCount ?? prev.followingCount,
                postsCount: profile.postsCount ?? prev.postsCount,
                isPrivate: profile.isPrivate ?? false,
                isVerified: profile.isVerified ?? false,
              }));
            }
          } catch (e) {
            console.warn('[Tok Fxe] Error syncing Firestore user profile:', e);
          }
        } else {
          setUserProfile((prev) => ({
            ...prev,
            id: user.uid,
            name: user.displayName || prev.name,
            email: user.email || prev.email,
          }));
        }
      } else {
        setCurrentUser(null);
        setIsAuthenticated(false);
        setUserProfile((prev) => ({ ...prev, isAdmin: false }));
      }
      setIsAuthReady(true);
    });

    return () => unsubscribe();
  }, []);

  // Real-time WebRTC incoming calls listener via Firestore
  useEffect(() => {
    if (!db || !currentUser?.uid) return;

    const unsub = subscribeToIncomingCalls(db, currentUser.uid, (incoming) => {
      // Don't interrupt if already in active call
      if (activeCallIdRef.current && activeCallIdRef.current !== incoming.callId) return;

      activeCallIdRef.current = incoming.callId;
      setIncomingCall({
        callId: incoming.callId,
        isActive: true,
        isIncoming: true,
        callType: incoming.callType,
        partner: {
          id: incoming.callerId,
          name: incoming.callerName,
          username: incoming.callerUsername,
          avatar: incoming.callerAvatar || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=100&auto=format&fit=crop&q=80',
          isVerified: false,
          isFollowed: false,
          followersCount: 0,
          followingCount: 0,
        },
        durationSeconds: 0,
        isMuted: false,
        isCameraOff: false,
      });
      soundEffects.playFollow();
      showToast(`مكالمة واردة من ${incoming.callerName} 📞`);
    });

    return () => {
      unsub();
    };
  }, [currentUser?.uid]);

  // Real-time feed: combine original public posts, followed accounts, and reposts.
  useEffect(() => {
    if (!db) return;

    let publicPosts: FirestorePost[] = [];
    let repostEntries: RepostFeedEntry[] = [];
    let followingIds = new Set<string>();

    const makeCreator = (
      uid: string,
      name: string,
      username: string,
      avatar: string,
      isVerified = false,
    ): Creator => ({
      id: uid,
      name,
      username,
      avatar: avatar || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=100&auto=format&fit=crop&q=80',
      isVerified,
      isFollowed: followingIds.has(uid),
      followersCount: 0,
    });

    const toVideo = (
      post: FirestorePost,
      repostedBy?: Creator,
      feedCreatedAt = post.createdAt,
    ): VideoItem => ({
      id: post.postId,
      videoUrl: post.mediaURL || '',
      posterUrl: post.thumbnailURL || (post.photos && post.photos[0]) || '/posters/fextok_cyber_city.jpg',
      creator: makeCreator(
        post.author.uid,
        post.author.displayName,
        post.author.username,
        post.author.photoURL,
        post.author.isVerified ?? false,
      ),
      caption: post.caption,
      hashtags: post.hashtags || ['#TokFxe'],
      musicTitle: post.musicTitle || 'الصوت الأصلي - ' + post.author.displayName,
      musicAuthor: post.author.displayName,
      likesCount: post.likesCount || 0,
      commentsCount: post.commentsCount || 0,
      sharesCount: post.sharesCount || 0,
      bookmarksCount: 0,
      // View counts remain zero until a server-verified view event is recorded.
      viewsCount: Number((post as FirestorePost & { viewsCount?: number }).viewsCount) || 0,
      isLiked: false,
      isBookmarked: false,
      category: 'trending',
      timestamp: new Date(feedCreatedAt).toLocaleDateString(),
      feedCreatedAt,
      privacy: post.visibility,
      mediaType: post.mediaType || 'video',
      photos: post.photos || [],
      ...(repostedBy ? { repostedBy, originalPostId: post.postId } : {}),
    });

    const publishFeed = () => {
      const merged = new Map<string, VideoItem>();
      publicPosts
        .filter((post) => {
          const username = String(post.author?.username || '').toLowerCase();
          const mediaURL = String(post.mediaURL || '').toLowerCase();
          return username !== 'fextok_tech'
            && username !== 'tokfxe_tech'
            && !username.startsWith('fextok_test_')
            && !username.startsWith('fextok_call_')
            && !isBundledDemoVideoUrl(mediaURL);
        })
        .forEach((post) => merged.set(post.postId, toVideo(post)));

      // Each repost points to the original post. Merge attribution onto an existing
      // feed item when possible; otherwise bring the original public post into view.
      repostEntries.forEach((entry) => {
        const reposter = makeCreator(
          entry.userId,
          entry.displayName,
          entry.username,
          entry.avatar,
        );
        const existing = merged.get(entry.originalPostId);
        if (!existing) {
          merged.set(
            entry.originalPostId,
            toVideo(entry.originalPost, reposter, entry.createdAt || entry.originalPost.createdAt),
          );
          return;
        }

        if (
          !existing.repostedBy ||
          (reposter.isFollowed && !existing.repostedBy.isFollowed)
        ) {
          merged.set(entry.originalPostId, {
            ...existing,
            repostedBy: reposter,
            originalPostId: entry.originalPostId,
            feedCreatedAt: entry.createdAt || existing.feedCreatedAt,
          });
        }
      });

      const converted = Array.from(merged.values())
        .filter((video) => !isBundledTestVideo(video))
        .sort(
          (a, b) => Date.parse(b.feedCreatedAt || '') - Date.parse(a.feedCreatedAt || ''),
        );
      setVideos((previousVideos) => {
        const localVideos = previousVideos.filter(
          (video) => !isBundledTestVideo(video)
            && (!video.id.startsWith('post_') || video.privacy !== 'public'),
        );
        return [...converted, ...localVideos];
      });
    };

    const unsubscribers: Array<() => void> = [
      subscribeToPublicPosts((posts) => {
        publicPosts = posts || [];
        publishFeed();
      }),
    ];

    if (currentUser?.uid) {
      unsubscribers.push(
        subscribeToFollowingIds(currentUser.uid, (ids) => {
          followingIds = new Set(ids);
          publishFeed();
        }),
        subscribeToPublicReposts((entries) => {
          repostEntries = entries || [];
          publishFeed();
        }),
      );
    } else {
      followingIds = new Set();
      repostEntries = [];
    }

    return () => unsubscribers.forEach((unsubscribe) => unsubscribe());
  }, [currentUser?.uid]);

  // Real-time Firestore Comments for active video
  useEffect(() => {
    const currentVideo = videos[activeVideoIndex];
    if (!db || !currentVideo?.id) return;

    try {
      const unsubscribe = subscribeToPostComments(currentVideo.id, (fsComments) => {
        const converted: CommentItem[] = (fsComments || []).map((fc) => ({
          id: fc.commentId,
          videoId: fc.postId,
          user: {
            id: fc.user.uid,
            name: fc.user.displayName,
            username: fc.user.username,
            avatar: fc.user.photoURL,
            isVerified: fc.user.isVerified ?? false,
          },
          text: fc.text,
          timestamp: 'الآن',
          likesCount: 0,
          isLiked: false,
          replies: [],
        }));

        setComments((prev) => {
          const existingList = prev[currentVideo.id] || [];
          const localOnly = existingList.filter(
            (c) => !c.id.startsWith('c_')
          );
          return {
            ...prev,
            [currentVideo.id]: [...converted, ...localOnly],
          };
        });
      });

      return () => unsubscribe();
    } catch (e) {
      console.warn('[Tok Fxe] Comments subscription notice:', e);
    }
  }, [activeVideoIndex, videos.length]);

  // Record one durable view per signed-in viewer and public post.
  useEffect(() => {
    const currentVideo = videos[activeVideoIndex];
    if (!currentUser?.uid || !currentVideo?.id?.startsWith('post_')) return;

    void recordPostView(currentVideo.id, currentUser.uid).then((recorded) => {
      if (!recorded) return;
      setVideos((previous) => previous.map((video) => (
        video.id === currentVideo.id
          ? { ...video, viewsCount: (video.viewsCount || 0) + 1 }
          : video
      )));
    }).catch((error) => {
      console.warn('[Tok Fxe] Post view recording failed:', error);
    });
  }, [activeVideoIndex, currentUser?.uid, videos[activeVideoIndex]?.id]);

  // Sync real like state from Firestore for active video
  useEffect(() => {
    const currentVideo = videos[activeVideoIndex];
    if (!db || !currentUser || !currentVideo?.id) return;

    hasUserLikedPost(currentVideo.id, currentUser.uid)
      .then((liked) => {
        if (liked !== undefined) {
          setVideos((prev) =>
            prev.map((v) => (v.id === currentVideo.id ? { ...v, isLiked: liked } : v))
          );
        }
      })
      .catch((err) => console.warn('[Tok Fxe] hasUserLikedPost check notice:', err));
  }, [activeVideoIndex, currentUser?.uid]);

  // Real Firebase Auth Methods
  const loginUser = async (email: string, pass: string): Promise<{ success: boolean; error?: string }> => {
    if (!email || !pass) {
      const err = 'يرجى إدخال البريد الإلكتروني وكلمة المرور.';
      showToast(err);
      return { success: false, error: err };
    }

    if (!isFirebaseConfigured() || !auth) {
      const missing = getMissingFirebaseKeys();
      const err = `إعدادات Firebase غير مكتملة في متغيرات البيئة (${missing.join(', ')}). يرجى إدخال إعدادات المشروع في ملف .env أولاً.`;
      showToast(err);
      return { success: false, error: err };
    }

    try {
      const cred = await signInWithEmailAndPassword(auth, email.trim(), pass);
      if (db) {
        try {
          const profile = await getUserProfile(cred.user.uid);
          if (profile) {
            setUserProfile((prev) => ({
              ...prev,
              id: profile.uid,
              name: profile.displayName || prev.name,
              username: profile.username || prev.username,
              email: profile.email || prev.email,
              avatar: profile.photoURL || prev.avatar,
              bio: profile.bio || prev.bio,
              followersCount: profile.followersCount ?? prev.followersCount,
              followingCount: profile.followingCount ?? prev.followingCount,
              postsCount: profile.postsCount ?? prev.postsCount,
              isPrivate: profile.isPrivate ?? false,
              isVerified: profile.isVerified ?? false,
            }));
          }
        } catch (e) {
          console.warn('[Tok Fxe] Firestore login sync warning:', e);
        }
      } else {
        setUserProfile((prev) => ({
          ...prev,
          id: cred.user.uid,
          email: cred.user.email || prev.email,
          name: cred.user.displayName || prev.name,
        }));
      }

      setIsAuthModalOpen(false);
      showToast(`مرحباً بعودتك يا ${cred.user.displayName || 'مستخدم Tok Fxe'}! 👋`);
      return { success: true };
    } catch (err: unknown) {
      const errorText = mapFirebaseAuthError(err);
      showToast(errorText);
      return { success: false, error: errorText };
    }
  };

  const signupUser = async (
    name: string,
    username: string,
    email: string,
    pass: string
  ): Promise<{ success: boolean; error?: string }> => {
    if (!name || !username || !email || !pass) {
      const err = 'يرجى ملء جميع الحقول المطلوبة.';
      showToast(err);
      return { success: false, error: err };
    }

    if (!isFirebaseConfigured() || !auth) {
      const missing = getMissingFirebaseKeys();
      const err = `إعدادات Firebase غير مكتملة في متغيرات البيئة (${missing.join(', ')}). يرجى إدخال إعدادات المشروع في ملف .env أولاً.`;
      showToast(err);
      return { success: false, error: err };
    }

    try {
      const cleanUser = username.replace('@', '').trim();

      // Check username reservation in Firestore
      if (db) {
        try {
          const available = await isUsernameAvailable(cleanUser);
          if (!available) {
            const err = 'اسم المستخدم هذا محجوز مسبقاً، يرجى اختيار اسم مستخدم آخر.';
            showToast(err);
            return { success: false, error: err };
          }
        } catch (e) {
          console.warn('[Tok Fxe] Username check warning:', e);
        }
      }

      const cred = await createUserWithEmailAndPassword(auth, email.trim(), pass);
      if (cred.user) {
        try {
          await updateFirebaseProfile(cred.user, { displayName: name.trim() });
        } catch {
          // ignore profile update error
        }

        // Atomically create Firestore User profile and reserve username
        if (db) {
          try {
            await createUserProfileWithUniqueUsername(cred.user.uid, {
              displayName: name.trim(),
              username: cleanUser,
              email: cred.user.email || email.trim(),
            });
          } catch (e) {
            console.warn('[Tok Fxe] Failed to create Firestore user document:', e);
          }
        }
      }

      setUserProfile((prev) => ({
        ...prev,
        id: cred.user.uid,
        name: name.trim(),
        username: cleanUser,
        email: cred.user.email || email.trim(),
        followersCount: 0,
        followingCount: 0,
        postsCount: 0,
      }));

      setIsAuthModalOpen(false);
      showToast('تم إنشاء الحساب وحفظ الملف الشخصي في قاعدة البيانات بنجاح! 🎉');
      return { success: true };
    } catch (err: unknown) {
      const errorText = mapFirebaseAuthError(err);
      showToast(errorText);
      return { success: false, error: errorText };
    }
  };

  const logoutUser = async (): Promise<void> => {
    try {
      if (auth) {
        await signOut(auth);
      }
    } catch (err) {
      console.error('Logout error:', err);
    } finally {
      setCurrentUser(null);
      setIsAuthenticated(false);
      localStorage.removeItem('fextok_auth');
      setIsSettingsModalOpen(false);
      showToast('تم تسجيل الخروج بنجاح 👋');
    }
  };

  const sendPasswordReset = async (email: string): Promise<{ success: boolean; error?: string }> => {
    if (!email) {
      const err = 'يرجى إدخال البريد الإلكتروني.';
      showToast(err);
      return { success: false, error: err };
    }

    if (!isFirebaseConfigured() || !auth) {
      const err = 'إعدادات Firebase غير مكتملة في متغيرات البيئة.';
      showToast(err);
      return { success: false, error: err };
    }

    try {
      await sendPasswordResetEmail(auth, email.trim());
      showToast(`تم إرسال رابط استعادة كلمة المرور إلى ${email} 📩`);
      return { success: true };
    } catch (err) {
      const errorText = mapFirebaseAuthError(err);
      showToast(errorText);
      return { success: false, error: errorText };
    }
  };

  const deleteAccount = () => {
    showToast('حذف الحساب نهائياً غير متاح بعد. لم يتم حذف حسابك أو بياناتك.');
  };

  // Video Interactions
  // Video Interactions
  const toggleLike = async (videoId: string) => {
    const targetVideo = videos.find((vid) => vid.id === videoId);
    if (!targetVideo) return;

    const previousLiked = targetVideo.isLiked;

    if (currentUser && db && videoId.startsWith('post_')) {
      try {
        const result = await toggleLikePost(videoId, currentUser.uid);
        setVideos((prev) =>
          prev.map((vid) =>
            vid.id === videoId
              ? {
                  ...vid,
                  isLiked: result.isLiked,
                  likesCount: result.newLikesCount,
                }
              : vid
          )
        );
        if (result.isLiked) soundEffects.playLikePop();
      } catch (err) {
        console.error('[Tok Fxe] Like was not saved:', err);
        showToast('تعذر حفظ الإعجاب. تحقق من الاتصال وحاول مجدداً.');
      }
      return;
    }

    const nextLiked = !previousLiked;
    setVideos((prev) =>
      prev.map((vid) =>
        vid.id === videoId
          ? {
              ...vid,
              isLiked: nextLiked,
              likesCount: Math.max(0, vid.likesCount + (nextLiked ? 1 : -1)),
            }
          : vid
      )
    );
    if (nextLiked) soundEffects.playLikePop();
  };

  const toggleBookmark = (videoId: string) => {
    setVideos((prev) =>
      prev.map((vid) => {
        if (vid.id === videoId) {
          const newBookmarked = !vid.isBookmarked;
          showToast(newBookmarked ? 'تمت الإضافة إلى المحفوظات' : 'تمت الإزالة من المحفوظات');
          return {
            ...vid,
            isBookmarked: newBookmarked,
            bookmarksCount: newBookmarked ? vid.bookmarksCount + 1 : vid.bookmarksCount - 1,
          };
        }
        return vid;
      })
    );
  };

  const toggleFollow = async (creatorId: string) => {
    const targetVideo = videos.find((vid) => vid.creator.id === creatorId);
    const targetCreator = targetVideo?.creator || selectedUserProfile;
    const isCurrentlyFollowed = targetCreator?.isFollowed;
    const willFollow = !isCurrentlyFollowed;

    setVideos((prev) =>
      prev.map((vid) => {
        if (vid.creator.id === creatorId) {
          return {
            ...vid,
            creator: {
              ...vid.creator,
              isFollowed: willFollow,
              followersCount: willFollow
                ? vid.creator.followersCount + 1
                : Math.max(0, vid.creator.followersCount - 1),
            },
          };
        }
        return vid;
      })
    );

    setUserProfile((prev) => ({
      ...prev,
      followingCount: willFollow ? prev.followingCount + 1 : Math.max(0, prev.followingCount - 1),
    }));

    showToast(
      willFollow
        ? `أنت الآن تتابع ${targetCreator?.name || creatorId}`
        : `ألغيت متابعة ${targetCreator?.name || creatorId}`
    );

    if (currentUser && db && creatorId) {
      try {
        if (willFollow) {
          await followUser(currentUser.uid, creatorId);
        } else {
          await unfollowUser(currentUser.uid, creatorId);
        }
      } catch (err) {
        console.warn('[Tok Fxe] Firestore follow sync error:', err);
      }
    }
  };

  const openUserProfile = async (creator: Creator) => {
    if (creator.id === userProfile.id || creator.username === userProfile.username) {
      setSelectedUserProfile(null);
      setCurrentTab('profile');
      return;
    }
    const isBlocked = userProfile?.securitySettings?.blockedUsers?.some(
      (b) => b.id === creator.id || b.username === creator.username
    );
    if (isBlocked) {
      showToast('لا يمكنك عرض ملف هذا المستخدم لأنك قمت بحظره 🚫');
      return;
    }
    const latestVideo = videos.find((v) => v.creator.id === creator.id || v.creator.username === creator.username);
    const enrichedCreator: Creator = {
      ...creator,
      isFollowed: latestVideo?.creator?.isFollowed ?? creator.isFollowed,
      followersCount: latestVideo?.creator?.followersCount ?? creator.followersCount,
      coverImage: creator.coverImage || 'https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=800&auto=format&fit=crop&q=80',
      bio: creator.bio || 'صانع محتوى في مجتمع Tok Fxe 🚀✨ شاركوني رحلتي!',
      likesCount: creator.likesCount || 420000,
      postsCount: creator.postsCount || videos.filter((v) => v.creator.id === creator.id).length || 6,
    };
    setSelectedUserProfile(enrichedCreator);

    // Fetch live Firestore profile and relationship if available
    if (db && creator.id) {
      try {
        const fsProfile = await getUserProfile(creator.id);
        if (fsProfile) {
          let followStatus: 'none' | 'following' | 'requested' = 'none';
          if (currentUser) {
            followStatus = await getFollowStatus(currentUser.uid, creator.id);
          }
          setSelectedUserProfile((prev) => {
            if (!prev || (prev.id !== creator.id && prev.username !== creator.username)) return prev;
            return {
              ...prev,
              name: fsProfile.displayName,
              username: fsProfile.username,
              avatar: fsProfile.photoURL || prev.avatar,
              bio: fsProfile.bio || prev.bio,
              followersCount: fsProfile.followersCount ?? prev.followersCount,
              followingCount: fsProfile.followingCount ?? prev.followingCount,
              postsCount: fsProfile.postsCount ?? prev.postsCount,
              isPrivate: fsProfile.isPrivate ?? false,
              isFollowed: followStatus === 'following',
              followStatus,
            };
          });
        }
      } catch (err) {
        console.warn('[Tok Fxe] Firestore openUserProfile warning:', err);
      }
    }
  };

  const closeUserProfile = () => {
    setSelectedUserProfile(null);
  };

  const requestFollow = async (creatorId: string) => {
    const targetVideo = videos.find((v) => v.creator.id === creatorId);
    const targetCreator = targetVideo?.creator || selectedUserProfile;
    const isPrivate = targetCreator?.isPrivate;

    if (currentUser && db) {
      try {
        if (isPrivate && !targetCreator?.isFollowed) {
          const res = await followUser(currentUser.uid, creatorId);
          if (res.status === 'requested') {
            if (selectedUserProfile && selectedUserProfile.id === creatorId) {
              setSelectedUserProfile({ ...selectedUserProfile, followStatus: 'requested' });
            }
            soundEffects.playFollow();
            showToast(`تم إرسال طلب المتابعة بنجاح إلى @${targetCreator?.username} 📩 بانتظار الموافقة`);
            return;
          }
        }
      } catch (err) {
        console.warn('[Tok Fxe] Firestore requestFollow error:', err);
      }
    }

    if (isPrivate && !targetCreator?.isFollowed) {
      const currentStatus = targetCreator?.followStatus;
      if (currentStatus === 'requested') {
        if (selectedUserProfile && selectedUserProfile.id === creatorId) {
          setSelectedUserProfile({ ...selectedUserProfile, followStatus: 'none' });
        }
        showToast(`تم إلغاء طلب المتابعة لـ @${targetCreator?.username}`);
      } else {
        if (selectedUserProfile && selectedUserProfile.id === creatorId) {
          setSelectedUserProfile({ ...selectedUserProfile, followStatus: 'requested' });
        }
        soundEffects.playFollow();
        showToast(`تم إرسال طلب المتابعة بنجاح إلى @${targetCreator?.username} 📩 بانتظار الموافقة`);
      }
      return;
    }

    toggleFollow(creatorId);
    if (selectedUserProfile && selectedUserProfile.id === creatorId) {
      const willFollow = !selectedUserProfile.isFollowed;
      setSelectedUserProfile({
        ...selectedUserProfile,
        isFollowed: willFollow,
        followersCount: willFollow
          ? selectedUserProfile.followersCount + 1
          : Math.max(0, selectedUserProfile.followersCount - 1),
      });
    }
  };

  const acceptFollowRequest = async (requestId: string) => {
    const req = followRequests.find((r) => r.id === requestId);
    if (req) {
      setFollowRequests((prev) => prev.filter((r) => r.id !== requestId));
      setUserProfile((prev) => ({
        ...prev,
        followersCount: prev.followersCount + 1,
      }));
      const newNotif: NotificationItem = {
        id: `notif-${Date.now()}`,
        type: 'follow',
        user: {
          name: req.user.name,
          username: req.user.username,
          avatar: req.user.avatar,
        },
        text: 'أصبح يتابعك الآن بعد قبول الطلب 🎉',
        time: 'الآن',
        isRead: false,
      };
      setNotifications((prev) => [newNotif, ...prev]);
      soundEffects.playFollow();
      showToast(`تم قبول طلب متابعة @${req.user.username} بنجاح ✅`);

      if (currentUser && db && req.user.id) {
        try {
          await acceptFsFollowRequest(req.user.id, currentUser.uid);
        } catch (err) {
          console.warn('[Tok Fxe] Firestore acceptFollowRequest warning:', err);
        }
      }
    }
  };

  const rejectFollowRequest = async (requestId: string) => {
    const req = followRequests.find((r) => r.id === requestId);
    setFollowRequests((prev) => prev.filter((r) => r.id !== requestId));
    if (req) {
      showToast(`تم رفض طلب متابعة @${req.user.username}`);
      if (currentUser && db && req.user.id) {
        try {
          await rejectFsFollowRequest(req.user.id, currentUser.uid);
        } catch (err) {
          console.warn('[Tok Fxe] Firestore rejectFollowRequest warning:', err);
        }
      }
    }
  };


  const changePostPrivacy = async (
    postId: string,
    privacy: 'public' | 'followers' | 'friends' | 'private'
  ): Promise<void> => {
    if (privacy === 'friends') {
      showToast('خيار الأصدقاء فقط غير مدعوم سحابياً بعد. اختر عاماً أو المتابعين أو خاصاً.');
      return;
    }

    if (currentUser && db && postId.startsWith('post_')) {
      try {
        await updatePostVisibility(postId, currentUser.uid, privacy);
      } catch (err) {
        console.error('[Tok Fxe] Could not update post visibility:', err);
        showToast('تعذر حفظ إعداد الخصوصية. لم يتم تغيير المنشور.');
        return;
      }
    }

    setVideos((prev) =>
      prev.map((v) => (v.id === postId ? { ...v, privacy } : v))
    );

    const privacyLabels: Record<string, string> = {
      public: 'عام (للجميع)',
      followers: 'المتابعون فقط',
      private: 'خاص (أنا فقط)',
    };
    showToast(`تم تغيير خصوصية المنشور إلى: ${privacyLabels[privacy]} 🔒`);
  };

  const deletePost = async (postId: string) => {
    if (currentUser && db && postId.startsWith('post_')) {
      try {
        await deleteFirestorePost(postId, currentUser.uid);
      } catch (err) {
        console.error('[Tok Fxe] Firestore delete failed:', err);
        showToast('تعذر حذف المنشور من الخادم. لم يتم حذفه من الواجهة.');
        return;
      }
    }

    setVideos((prev) => prev.filter((v) => v.id !== postId));
    setUserProfile((prev) => ({
      ...prev,
      postsCount: Math.max(0, prev.postsCount - 1),
    }));
    showToast('تم حذف المنشور بنجاح 🗑️');
  };

  const addComment = async (videoId: string, text: string) => {
    const cleanText = text.trim();
    if (!cleanText) return;

    let commentId = `local-${Date.now()}`;

    if (currentUser && db && videoId.startsWith('post_')) {
      try {
        const savedComment = await addPostComment(
          videoId,
          {
            uid: currentUser.uid,
            displayName: userProfile.name,
            username: userProfile.username,
            photoURL: userProfile.avatar,
            isVerified: userProfile.isVerified,
          },
          cleanText
        );
        commentId = savedComment.commentId;
      } catch (err) {
        console.error('[Tok Fxe] Firestore comment creation failed:', err);
        showToast('تعذر نشر التعليق. تحقق من الاتصال وحاول مجدداً.');
        return;
      }
    }

    const newComment: CommentItem = {
      id: commentId,
      videoId,
      user: {
        id: userProfile.id,
        name: userProfile.name,
        username: userProfile.username,
        avatar: userProfile.avatar,
        isVerified: userProfile.isVerified,
      },
      text: cleanText,
      timestamp: 'الآن',
      likesCount: 0,
      isLiked: false,
      replies: [],
    };

    setComments((prev) => ({
      ...prev,
      [videoId]: [
        newComment,
        ...(prev[videoId] || []).filter((c) => c.id !== commentId),
      ],
    }));

    setVideos((prev) =>
      prev.map((vid) =>
        vid.id === videoId
          ? { ...vid, commentsCount: vid.commentsCount + 1 }
          : vid
      )
    );

    soundEffects.playCommentSent();
    showToast('تم نشر تعليقك بنجاح');
  };

  const addCommentReply = (videoId: string, commentId: string, text: string) => {
    if (!text.trim()) return;
    const newReply: CommentReply = {
      id: `r-${Date.now()}`,
      commentId,
      user: {
        id: userProfile.id,
        name: userProfile.name,
        username: userProfile.username,
        avatar: userProfile.avatar,
        isVerified: userProfile.isVerified,
      },
      text: text.trim(),
      timestamp: 'الآن',
      likesCount: 0,
      isLiked: false,
    };

    setComments((prev) => {
      const list = prev[videoId] || [];
      return {
        ...prev,
        [videoId]: list.map((c) => {
          if (c.id === commentId) {
            return {
              ...c,
              replies: [...(c.replies || []), newReply],
            };
          }
          return c;
        }),
      };
    });

    soundEffects.playCommentSent();
    showToast('تم إضافة ردك بنجاح');
  };

  const toggleCommentLike = (videoId: string, commentId: string) => {
    setComments((prev) => {
      const list = prev[videoId] || [];
      return {
        ...prev,
        [videoId]: list.map((c) => {
          if (c.id === commentId) {
            const nextLiked = !c.isLiked;
            return {
              ...c,
              isLiked: nextLiked,
              likesCount: nextLiked ? c.likesCount + 1 : c.likesCount - 1,
            };
          }
          return c;
        }),
      };
    });
  };

  const downloadVideo = (video: VideoItem) => {
    if (video.allowDownload === false) {
      showToast('صاحب هذا الفيديو منع تنزيله لحماية الخصوصية 🔒');
      return;
    }
    const a = document.createElement('a');
    a.href = video.videoUrl;
    a.download = `FexTok_${video.id}.mp4`;
    a.target = '_blank';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    showToast('جارِ تنزيل الفيديو إلى جهازك... 📥');
  };

  const addNewVideo = async (videoData: Partial<VideoItem>) => {
    const tempId = `vid-${Date.now()}`;
    const newVideo: VideoItem = {
      id: tempId,
      videoUrl: videoData.videoUrl || '',
      posterUrl: videoData.posterUrl || (videoData.photos && videoData.photos[0]) || defaultPostPoster,
      creator: {
        id: userProfile.id,
        name: userProfile.name,
        username: userProfile.username,
        avatar: userProfile.avatar,
        isVerified: userProfile.isVerified,
        isFollowed: true,
        followersCount: userProfile.followersCount,
      },
      caption: videoData.caption || 'منشور جديد على Tok Fxe 🚀✨ #TokFxe',
      hashtags: videoData.hashtags || ['#TokFxe', '#جديد', '#إبداع'],
      musicTitle: videoData.musicTitle || 'الصوت الأصلي - ' + userProfile.name,
      musicAuthor: userProfile.name,
      likesCount: 1,
      commentsCount: 0,
      sharesCount: 0,
      bookmarksCount: 0,
      viewsCount: 12,
      isLiked: true,
      isBookmarked: false,
      category: videoData.category || 'trending',
      timestamp: 'الآن',
      allowDownload: videoData.allowDownload !== false,
      privacy: videoData.privacy || 'public',
      mediaType: videoData.mediaType || 'video',
      photos: videoData.photos || [],
      textContent: videoData.textContent || '',
    };

    setVideos((prev) => [newVideo, ...prev]);
    setUserProfile((prev) => ({ ...prev, postsCount: prev.postsCount + 1 }));
    setActiveVideoIndex(0);
    setCurrentTab('feed');
    soundEffects.playCommentSent();
    showToast('تم نشر المحتوى بنجاح على Tok Fxe! 🎉');

    if (currentUser && db) {
      try {
        const fsPost = await createFirestorePost({
          userId: currentUser.uid,
          author: {
            uid: currentUser.uid,
            displayName: userProfile.name,
            username: userProfile.username,
            photoURL: userProfile.avatar,
            isVerified: userProfile.isVerified,
          },
          caption: newVideo.caption,
          mediaType: newVideo.mediaType || 'video',
          mediaURL: newVideo.videoUrl,
          thumbnailURL: newVideo.posterUrl,
          photos: newVideo.photos,
          musicTitle: newVideo.musicTitle,
          hashtags: newVideo.hashtags,
          visibility: (newVideo.privacy as any) || 'public',
        });
        // Update local video item id with real firestore postId
        setVideos((prev) =>
          prev.map((v) => (v.id === tempId ? { ...v, id: fsPost.postId } : v))
        );
      } catch (err) {
        console.warn('[Tok Fxe] Firestore createFirestorePost failed (retained locally):', err);
      }
    }
  };

  // Live Stream Simulation Chatter
  useEffect(() => {
    if (!activeLiveRoom) return;

    const chatPool = [
      'ما شاء الله إضاءة البث خرافية! ✨',
      'تحياتي من دبي يا غالي 🇦🇪❤️',
      'فيكس توك صاير مولع الليلة 🔥',
      'أحلى بث مباشر شفته اليوم 👏',
      'كفو والله استمر بالإبداع 🚀',
      'مين يدعم في تحدي الـ PK القادم؟ 🏆',
    ];

    const usersPool = [
      { name: 'خالد المطيري', avatar: 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=80&auto=format&fit=crop&q=80' },
      { name: 'منى الشامسي', avatar: 'https://images.unsplash.com/photo-1544005313-94ddf0286df2?w=80&auto=format&fit=crop&q=80' },
      { name: 'سلطان الدوسري', avatar: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=80&auto=format&fit=crop&q=80' },
    ];

    const interval = setInterval(() => {
      const randomUser = usersPool[Math.floor(Math.random() * usersPool.length)];
      const randomMsg = chatPool[Math.floor(Math.random() * chatPool.length)];

      const newComment: LiveComment = {
        id: `lc-${Date.now()}-${Math.random()}`,
        userId: `u-${Date.now()}`,
        userName: randomUser.name,
        userAvatar: randomUser.avatar,
        text: randomMsg,
        timestamp: 'الآن',
      };

      setActiveLiveComments((prev) => [...prev.slice(-40), newComment]);

      setActiveLiveRoom((prev) => {
        if (!prev) return null;
        const delta = Math.floor(Math.random() * 5) - 2;
        return {
          ...prev,
          viewersCount: Math.max(12, prev.viewersCount + delta),
          likesCount: prev.likesCount + Math.floor(Math.random() * 8),
        };
      });
    }, 3800);

    return () => clearInterval(interval);
  }, [activeLiveRoom]);

  // Switch the physical camera while preserving the live microphone track.
  const switchLiveCamera = async (): Promise<void> => {
    const currentStream = userCameraStream;
    const currentTrack = currentStream?.getVideoTracks()[0];

    if (!currentStream || !currentTrack) {
      showToast('لا توجد كاميرا فيديو نشطة لتبديلها.');
      return;
    }

    const currentFacing = currentTrack.getSettings().facingMode;
    const nextFacing = currentFacing === 'environment' ? 'user' : 'environment';
    let replacementStream: MediaStream | null = null;

    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('MEDIA_DEVICES_UNAVAILABLE');
      }

      replacementStream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { exact: nextFacing },
          width: { ideal: 720 },
          height: { ideal: 1280 },
        },
        audio: false,
      });

      const replacementTrack = replacementStream.getVideoTracks()[0];
      if (!replacementTrack) throw new Error('NO_VIDEO_TRACK');

      const nextStream = new MediaStream([
        ...currentStream.getAudioTracks(),
        replacementTrack,
      ]);

      currentTrack.stop();
      setUserCameraStream(nextStream);
      showToast(nextFacing === 'environment'
        ? 'تم التبديل إلى الكاميرا الخلفية.'
        : 'تم التبديل إلى الكاميرا الأمامية.');
    } catch (error) {
      replacementStream?.getTracks().forEach((track) => track.stop());
      const name = error instanceof Error ? error.name : '';
      const message =
        name === 'NotAllowedError'
          ? 'لم يسمح المتصفح بتبديل الكاميرا.'
          : name === 'NotFoundError' || name === 'OverconstrainedError'
            ? 'الكاميرا الأخرى غير متاحة على هذا الجهاز.'
            : name === 'NotReadableError'
              ? 'تعذر الوصول إلى الكاميرا لأنها مستخدمة حالياً.'
              : 'تعذر تبديل الكاميرا. تحقق من أذونات الجهاز.';
      console.error('[Tok Fxe Live] Camera switch failed:', error);
      showToast(message);
    }
  };

  // Live Stream Methods
  const startBroadcasting = async (params: {
    title: string;
    category: string;
    coverUrl?: string;
    isPrivate?: boolean;
    type?: 'video' | 'audio';
  }) => {
    let stream: MediaStream | null = null;
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('MEDIA_DEVICES_UNAVAILABLE');
      }

      stream = await navigator.mediaDevices.getUserMedia({
        video: params.type !== 'audio'
          ? {
              facingMode: { ideal: 'user' },
              width: { ideal: 720 },
              height: { ideal: 1280 },
            }
          : false,
        audio: true,
      });

      if (params.type !== 'audio' && stream.getVideoTracks().length === 0) {
        throw new Error('VIDEO_TRACK_MISSING');
      }
      if (stream.getAudioTracks().length === 0) {
        throw new Error('AUDIO_TRACK_MISSING');
      }
    } catch (error) {
      stream?.getTracks().forEach((track) => track.stop());
      const name = error instanceof Error ? error.name : '';
      const message =
        name === 'NotAllowedError'
          ? 'تعذر بدء البث: اسمح باستخدام الكاميرا والميكروفون من إعدادات المتصفح.'
          : name === 'NotFoundError'
            ? 'تعذر بدء البث: لم يتم العثور على الكاميرا أو الميكروفون.'
            : name === 'NotReadableError'
              ? 'تعذر بدء البث: الكاميرا أو الميكروفون مستخدم من تطبيق آخر.'
              : 'تعذر بدء البث بالكاميرا الحقيقية. تحقق من الأذونات والجهاز ثم أعد المحاولة.';
      console.error('[Tok Fxe Live] Failed to acquire broadcast media:', error);
      showToast(message);
      return;
    }

    setUserCameraStream(stream);

    const newRoom: LiveStreamRoom = {
      id: `live-${Date.now()}`,
      host: {
        id: userProfile.id,
        name: userProfile.name,
        username: userProfile.username,
        avatar: userProfile.avatar,
        isVerified: userProfile.isVerified,
        isFollowed: true,
        followersCount: userProfile.followersCount,
        isLive: true,
      },
      title: params.title || 'بث مباشر جديد على FexTok 🚀',
      coverUrl: params.coverUrl || userProfile.avatar,
      category: params.category || 'سوالف ومواهب',
      type: params.type || 'video',
      viewersCount: 142,
      likesCount: 520,
      diamondsCount: 45,
      isCoHost: false,
      startedAt: 'الآن',
      isPrivate: params.isPrivate || false,
    };

    setLiveRooms((prev) => [newRoom, ...prev]);
    setActiveLiveRoom(newRoom);
    setIsBroadcasting(true);
    setBroadcastStartTime(Date.now());
    setUserProfile((prev) => ({ ...prev, isLive: true }));
    setIsSetupLiveModalOpen(false);

    setActiveLiveComments([
      {
        id: 'lc-welcome',
        userId: 'system',
        userName: 'نظام FexTok',
        userAvatar: '/src/assets/images/fextok_creator_avatar_1793478768692.jpg',
        text: 'أهلاً بكم في البث المباشر! يرجى الالتزام بإرشادات مجتمع فيكس توك والاحترام المتبادل 🛡️',
        isHost: true,
        timestamp: 'الآن',
      },
    ]);

    showToast('أنت الآن على الهواء مباشرة! 🔴');
  };

  const endBroadcasting = () => {
    const now = Date.now();
    const durationMs = broadcastStartTime ? now - broadcastStartTime : 120000;
    const minutes = Math.floor(durationMs / 60000);
    const seconds = Math.floor((durationMs % 60000) / 1000);
    const durationStr = `${minutes}:${seconds < 10 ? '0' : ''}${seconds}`;

    setLastStreamSummary({
      title: activeLiveRoom?.title || 'بث مباشر',
      duration: durationStr,
      peakViewers: activeLiveRoom ? activeLiveRoom.viewersCount + 180 : 340,
      likes: activeLiveRoom ? activeLiveRoom.likesCount : 1200,
      diamonds: activeLiveRoom ? activeLiveRoom.diamondsCount : 85,
    });

    setIsEndStreamModalOpen(true);
  };

  const confirmEndStreamAndSave = (saveReplay: boolean) => {
    if (userCameraStream) {
      userCameraStream.getTracks().forEach((track) => track.stop());
      setUserCameraStream(null);
    }

    if (saveReplay && lastStreamSummary) {
      const newReplay: import('../types').StreamReplay = {
        id: `replay-${Date.now()}`,
        title: lastStreamSummary.title,
        coverUrl: userProfile.avatar,
        videoUrl: '/videos/fextok_cyber_city.mp4',
        duration: lastStreamSummary.duration,
        date: 'اليوم',
        viewsCount: lastStreamSummary.peakViewers * 4,
        likesCount: lastStreamSummary.likes,
        diamondsEarned: lastStreamSummary.diamonds,
      };

      setUserProfile((prev) => ({
        ...prev,
        isLive: false,
        replays: [newReplay, ...(prev.replays || [])],
      }));
      showToast('تم حفظ تسجيل البث المباشر في ملفك الشخصي 📼');
    } else {
      setUserProfile((prev) => ({ ...prev, isLive: false }));
    }

    if (activeLiveRoom) {
      setLiveRooms((prev) => prev.filter((r) => r.id !== activeLiveRoom.id));
    }

    setIsBroadcasting(false);
    setActiveLiveRoom(null);
    setIsEndStreamModalOpen(false);
    showToast('تم إنهاء البث المباشر بنجاح');
  };

  const joinLiveRoom = (roomId: string) => {
    const room = liveRooms.find((r) => r.id === roomId);
    if (room) {
      setActiveLiveRoom(room);
      setActiveLiveComments([
        {
          id: `lc-join-${Date.now()}`,
          userId: userProfile.id,
          userName: userProfile.name,
          userAvatar: userProfile.avatar,
          text: `انضم ${userProfile.name} إلى البث المباشر 👋`,
          timestamp: 'الآن',
        },
      ]);
    }
  };

  const leaveLiveRoom = () => {
    if (isBroadcasting) {
      endBroadcasting();
    } else {
      setActiveLiveRoom(null);
    }
  };

  const sendLiveComment = (text: string) => {
    if (!text.trim() || !activeLiveRoom) return;
    const newComment: LiveComment = {
      id: `lc-${Date.now()}`,
      userId: userProfile.id,
      userName: userProfile.name,
      userAvatar: userProfile.avatar,
      text: text.trim(),
      isHost: activeLiveRoom.host.id === userProfile.id,
      timestamp: 'الآن',
    };

    setActiveLiveComments((prev) => [...prev, newComment]);
    soundEffects.playCommentSent();
  };

  const sendLiveGift = async (giftId: string): Promise<void> => {
    const gift = GIFTS_CATALOG.find((item) => item.id === giftId);
    if (!gift || !activeLiveRoom) return;

    if (!currentUser) {
      showToast('سجّل الدخول لإرسال الهدايا من رصيد آمن.');
      return;
    }
    if (activeLiveRoom.host.id === currentUser.uid) {
      showToast('لا يمكنك إرسال هدية إلى نفسك.');
      return;
    }

    if (walletLoading) return;
    setWalletLoading(true);
    try {
      if ((walletInventory[giftId] || 0) < 1) {
        showToast('هذه الهدية غير موجودة في مخزونك. اشترها أولاً من متجر الهدايا.');
        return;
      }
      await sendWalletGift(currentUser, giftId, activeLiveRoom.host.id, 1);
      await refreshWallet();

      setActiveGiftBanner({ gift, senderName: userProfile.name });
      setTimeout(() => setActiveGiftBanner(null), 3200);

      const newGiftComment: LiveComment = {
        id: `lc-gift-${Date.now()}`,
        userId: currentUser.uid,
        userName: userProfile.name,
        userAvatar: userProfile.avatar,
        text: `أرسل ${gift.nameAr} ${gift.icon} كهدية محفوظة في مخزون المستلم`,
        isGift: true,
        giftInfo: gift,
        timestamp: 'الآن',
      };

      setActiveLiveComments((prev) => [...prev, newGiftComment]);
      soundEffects.playLikePop();
      setIsGiftDrawerOpen(false);
      showToast(`تم تسجيل إرسال ${gift.nameAr} من خادم المحفظة.`);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'تعذر إرسال الهدية.';
      showToast(message);
      if (message.includes('رصيد العملات غير كافٍ')) {
        setIsGiftDrawerOpen(false);
        setIsWalletModalOpen(true);
      }
    } finally {
      setWalletLoading(false);
    }
  };

  const sendLiveHeart = () => {
    if (!activeLiveRoom) return;
    soundEffects.playLikePop();
    setActiveLiveRoom((prev) => {
      if (!prev) return null;
      return {
        ...prev,
        likesCount: prev.likesCount + 1,
        pkBattle: prev.pkBattle?.isActive
          ? { ...prev.pkBattle, hostScore: prev.pkBattle.hostScore + 1 }
          : prev.pkBattle,
      };
    });
  };

  const inviteCoHost = (creator: Creator) => {
    if (!activeLiveRoom) return;
    setActiveLiveRoom((prev) => {
      if (!prev) return null;
      return {
        ...prev,
        isCoHost: true,
        coHost: creator,
        pkBattle: {
          isActive: true,
          hostScore: 1200,
          guestScore: 1150,
          timeLeft: 180,
        },
      };
    });
    setIsInviteGuestDrawerOpen(false);
    showToast(`انضم ${creator.name} في بث مشترك وبدأت جولة التحدي (PK)! ⚔️`);
  };

  const endCoHost = () => {
    if (!activeLiveRoom) return;
    setActiveLiveRoom((prev) => {
      if (!prev) return null;
      return {
        ...prev,
        isCoHost: false,
        coHost: undefined,
        pkBattle: undefined,
      };
    });
    showToast('تم إنهاء البث المشترك');
  };

  // Helper to safely tear down WebRTC and release camera/mic resources
  const cleanupCallResources = () => {
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((track) => track.stop());
      localStreamRef.current = null;
    }

    if (peerConnectionRef.current) {
      try {
        peerConnectionRef.current.close();
      } catch (e) {
        console.warn('[Tok Fxe WebRTC] Error closing peer connection:', e);
      }
      peerConnectionRef.current = null;
    }

    if (callSessionUnsubRef.current) {
      callSessionUnsubRef.current();
      callSessionUnsubRef.current = null;
    }

    if (iceCandidatesUnsubRef.current) {
      iceCandidatesUnsubRef.current();
      iceCandidatesUnsubRef.current = null;
    }

    activeCallIdRef.current = null;
    callSetupInProgressRef.current = false;
    setActiveCall(null);
    setIncomingCall(null);
  };

  // Calling System Engine with real WebRTC & Firestore Signaling
  const startCall = async (partner: Creator, type: 'voice' | 'video') => {
    if (!currentUser?.uid || !db) {
      showToast('المكالمات الحقيقية تتطلب تسجيل الدخول والاتصال بقاعدة Firestore.');
      return;
    }
    if (!partner?.id || partner.id === currentUser.uid) {
      showToast('لا يمكن الاتصال بهذا الحساب. تحقق من هوية الطرف الآخر.');
      return;
    }
    if (callSetupInProgressRef.current || activeCallIdRef.current || activeCall || incomingCall) {
      showToast('لديك مكالمة جارية أو قيد الإعداد بالفعل.');
      return;
    }

    const whoCanCall = userProfile?.securitySettings?.whoCanCall ?? 'friends';
    if (whoCanCall === 'no_one') {
      showToast('المكالمات معطلة في إعدادات الخصوصية لديك ⚙️');
      return;
    }

    const callId = `call_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    callSetupInProgressRef.current = true;
    activeCallIdRef.current = callId;

    try {
      showToast(`جارِ الاتصال بـ ${partner.name}... 📞`);

      // 1. Acquire Camera and/or Microphone
      const { stream: localStream } = await acquireUserMedia(type);
      localStreamRef.current = localStream;

      // 2. Initialize RTCPeerConnection with STUN/TURN
      const pc = new RTCPeerConnection(RTC_CONFIG);
      peerConnectionRef.current = pc;
      const pendingRemoteCandidates: RTCIceCandidateInit[] = [];
      let answerApplied = false;
      let callRecordReady = false;
      const pendingLocalCandidates: RTCIceCandidate[] = [];

      // 3. Add local tracks
      localStream.getTracks().forEach((track) => {
        pc.addTrack(track, localStream);
      });

      // 4. Handle incoming remote tracks
      pc.ontrack = (event) => {
        const remoteStream = event.streams[0] ?? new MediaStream([event.track]);
        setActiveCall((prev) => (prev ? { ...prev, remoteStream, isConnecting: false } : null));
      };
      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'connected') {
          setActiveCall((prev) => (prev ? { ...prev, isConnecting: false } : null));
        } else if (pc.connectionState === 'failed') {
          showToast('فشل الاتصال بالطرف الآخر. قد تحتاج الشبكة إلى خادم TURN.');
          cleanupCallResources();
        }
      };

      // 5. Send ICE candidates to Firestore
      pc.onicecandidate = (event) => {
        if (event.candidate) {
          if (!callRecordReady) {
            pendingLocalCandidates.push(event.candidate);
            return;
          }
          void sendFirestoreIceCandidate(callId, 'caller', event.candidate).catch((error) => {
            console.error('[Tok Fxe WebRTC] Failed to publish caller ICE candidate:', error);
            showToast('تعذر إرسال بيانات الاتصال للطرف الآخر.');
          });
        }
      };

      // 6. Generate SDP Offer
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);

      // 7. Update active call state immediately
      setActiveCall({
        callId,
        isActive: true,
        isIncoming: false,
        callType: type,
        partner,
        durationSeconds: 0,
        isMuted: false,
        isCameraOff: false,
        localStream,
        remoteStream: null,
        isConnecting: true,
      });

      // 8. Write call record with offer to Firestore
      {
        await initiateFirestoreCall({
          callId,
          callerId: currentUser.uid,
          callerName: userProfile.name,
          callerUsername: userProfile.username,
          callerAvatar: userProfile.avatar,
          receiverId: partner.id,
          receiverName: partner.name,
          receiverUsername: partner.username,
          receiverAvatar: partner.avatar,
          callType: type,
          offer: { type: offer.type as RTCSdpType, sdp: offer.sdp || '' },
        });
        callRecordReady = true;
        pendingLocalCandidates.splice(0).forEach((candidate) => {
          void sendFirestoreIceCandidate(callId, 'caller', candidate).catch((error) => {
            console.error('[Tok Fxe WebRTC] Failed to publish queued caller ICE candidate:', error);
            showToast('تعذر إرسال بيانات الاتصال للطرف الآخر.');
          });
        });

        // 9. Listen for receiver's answer and state transitions
        callSessionUnsubRef.current = subscribeToCallSession(callId, async (updatedCall) => {
          try {
            if (!answerApplied && !pc.currentRemoteDescription && updatedCall.answer) {
              await pc.setRemoteDescription(new RTCSessionDescription(updatedCall.answer as RTCSessionDescriptionInit));
              answerApplied = true;
              for (const candidate of pendingRemoteCandidates.splice(0)) {
                await pc.addIceCandidate(new RTCIceCandidate(candidate));
              }
              setActiveCall((prev) => (prev ? { ...prev, isConnecting: false } : null));
            }
          } catch (error) {
            console.error('[Tok Fxe WebRTC] Failed to apply caller answer:', error);
            showToast('تعذر إكمال تفاوض المكالمة. أعد المحاولة.');
            cleanupCallResources();
            return;
          }
          if (updatedCall.status === 'rejected') {
            showToast('تم رفض المكالمة من الطرف الآخر');
            cleanupCallResources();
          } else if (updatedCall.status === 'ended') {
            showToast('أنهى الطرف الآخر المكالمة');
            cleanupCallResources();
          }
        });

        // 10. Listen for remote ICE candidates
        iceCandidatesUnsubRef.current = subscribeToRemoteIceCandidates(callId, 'receiver', async (candidate) => {
          try {
            if (!pc.remoteDescription) {
              pendingRemoteCandidates.push(candidate);
              return;
            }
            await pc.addIceCandidate(new RTCIceCandidate(candidate));
          } catch (e) {
            console.warn('[Tok Fxe WebRTC] Error adding receiver ICE candidate:', e);
          }
        });
      }
    } catch (err) {
      console.error('[Tok Fxe WebRTC] Error starting call:', err);
      showToast('تعذر بدء المكالمة. تحقق من HTTPS وصلاحيات الكاميرا والميكروفون والاتصال.');
      cleanupCallResources();
    }
  };

  const answerCall = async () => {
    if (!incomingCall?.callId) return;
    if (!currentUser?.uid || !db) {
      showToast('لا يمكن قبول المكالمة دون تسجيل الدخول والاتصال بقاعدة البيانات.');
      return;
    }
    const callId = incomingCall.callId;
    if (callSetupInProgressRef.current || (activeCallIdRef.current && activeCallIdRef.current !== callId) || activeCall) {
      showToast('المكالمة قيد المعالجة أو لديك مكالمة أخرى.');
      return;
    }
    callSetupInProgressRef.current = true;
    activeCallIdRef.current = callId;

    try {
      showToast('جارِ الاتصال بالمكالمة... 🟢');

      // 1. Acquire Local Camera/Mic
      const { stream: localStream } = await acquireUserMedia(incomingCall.callType);
      localStreamRef.current = localStream;

      // 2. Initialize RTCPeerConnection
      const pc = new RTCPeerConnection(RTC_CONFIG);
      peerConnectionRef.current = pc;
      const pendingRemoteCandidates: RTCIceCandidateInit[] = [];
      let offerApplied = false;

      // 3. Add local tracks
      localStream.getTracks().forEach((track) => {
        pc.addTrack(track, localStream);
      });

      // 4. Handle incoming remote tracks
      pc.ontrack = (event) => {
        const remoteStream = event.streams[0] ?? new MediaStream([event.track]);
        setActiveCall((prev) => (prev ? { ...prev, remoteStream, isConnecting: false } : null));
      };
      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'connected') {
          setActiveCall((prev) => (prev ? { ...prev, isConnecting: false } : null));
        } else if (pc.connectionState === 'failed') {
          showToast('فشل الاتصال بالطرف الآخر. قد تحتاج الشبكة إلى خادم TURN.');
          cleanupCallResources();
        }
      };

      // 5. Send ICE candidates as receiver
      pc.onicecandidate = (event) => {
        if (event.candidate) {
          void sendFirestoreIceCandidate(callId, 'receiver', event.candidate).catch((error) => {
            console.error('[Tok Fxe WebRTC] Failed to publish receiver ICE candidate:', error);
            showToast('تعذر إرسال بيانات الاتصال للطرف الآخر.');
          });
        }
      };

      // 6. Transition state
      setActiveCall({
        ...incomingCall,
        isIncoming: false,
        localStream,
        remoteStream: null,
        isConnecting: true,
      });
      setIncomingCall(null);

      // 7. Subscribe to call session to receive offer and update with answer
      callSessionUnsubRef.current = subscribeToCallSession(callId, async (updatedCall) => {
        try {
          if (updatedCall.offer && !offerApplied && !pc.currentRemoteDescription) {
            await pc.setRemoteDescription(new RTCSessionDescription(updatedCall.offer as RTCSessionDescriptionInit));
            offerApplied = true;
            for (const candidate of pendingRemoteCandidates.splice(0)) {
              await pc.addIceCandidate(new RTCIceCandidate(candidate));
            }
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            await answerFirestoreCall(callId, answer);
            setActiveCall((prev) => (prev ? { ...prev, isConnecting: false } : null));
          }
        } catch (error) {
          console.error('[Tok Fxe WebRTC] Failed to process incoming offer:', error);
          showToast('تعذر قبول إشارات المكالمة أو إرسال الرد.');
          cleanupCallResources();
          return;
        }

        if (updatedCall.status === 'ended') {
          showToast('أنهى الطرف الآخر المكالمة');
          cleanupCallResources();
        }
      });

      // 8. Listen for caller's ICE candidates
      iceCandidatesUnsubRef.current = subscribeToRemoteIceCandidates(callId, 'caller', async (candidate) => {
        try {
          if (!pc.remoteDescription) {
            pendingRemoteCandidates.push(candidate);
            return;
          }
          await pc.addIceCandidate(new RTCIceCandidate(candidate));
        } catch (e) {
          console.warn('[Tok Fxe WebRTC] Error adding caller ICE candidate:', e);
        }
      });
    } catch (err) {
      console.error('[Tok Fxe WebRTC] Error answering call:', err);
      showToast('تعذر قبول المكالمة. تحقق من HTTPS وصلاحيات الكاميرا والميكروفون.');
      cleanupCallResources();
    }
  };

  const rejectCall = () => {
    if (incomingCall) {
      const callId = incomingCall.callId;
      if (callId) {
        void endFirestoreCall(callId, 'rejected').catch((error) => {
          console.error('[Tok Fxe Call] Failed to reject call on server:', error);
          showToast('تعذر إرسال رفض المكالمة إلى الطرف الآخر.');
        });
      }

      const logItem: CallLogItem = {
        id: `call-${Date.now()}`,
        userId: incomingCall.partner.id,
        userName: incomingCall.partner.name,
        userAvatar: incomingCall.partner.avatar,
        type: incomingCall.callType,
        direction: 'missed',
        timestamp: 'الآن',
      };
      setCallLogs((prev) => [logItem, ...prev]);
      showToast('تم رفض المكالمة');
    }
    cleanupCallResources();
  };

  const endCall = () => {
    if (activeCall) {
      const callId = activeCall.callId || activeCallIdRef.current;
      if (callId) {
        void endFirestoreCall(callId, 'ended').catch((error) => {
          console.error('[Tok Fxe Call] Failed to end call on server:', error);
          showToast('انتهت المكالمة على جهازك لكن تعذر تحديث حالتها على الخادم.');
        });
      }

      const mins = Math.floor(activeCall.durationSeconds / 60);
      const secs = activeCall.durationSeconds % 60;
      const durationStr = `${mins}:${secs < 10 ? '0' : ''}${secs}`;

      const logItem: CallLogItem = {
        id: `call-${Date.now()}`,
        userId: activeCall.partner.id,
        userName: activeCall.partner.name,
        userAvatar: activeCall.partner.avatar,
        type: activeCall.callType,
        direction: activeCall.isIncoming ? 'incoming' : 'outgoing',
        timestamp: 'الآن',
        duration: durationStr,
      };
      setCallLogs((prev) => [logItem, ...prev]);
      showToast(`انتهت المكالمة (${durationStr})`);
    }
    cleanupCallResources();
  };

  const toggleCallMute = () => {
    setActiveCall((prev) => {
      if (!prev) return null;
      const nextMuted = !prev.isMuted;
      if (localStreamRef.current) {
        localStreamRef.current.getAudioTracks().forEach((track) => {
          track.enabled = !nextMuted;
        });
      }
      return { ...prev, isMuted: nextMuted };
    });
  };

  const toggleCallCamera = () => {
    setActiveCall((prev) => {
      if (!prev) return null;
      const nextCameraOff = !prev.isCameraOff;
      if (localStreamRef.current) {
        localStreamRef.current.getVideoTracks().forEach((track) => {
          track.enabled = !nextCameraOff;
        });
      }
      return { ...prev, isCameraOff: nextCameraOff };
    });
  };

  // Call timer interval
  useEffect(() => {
    if (!activeCall?.isActive) return;
    const interval = setInterval(() => {
      setActiveCall((prev) => (prev ? { ...prev, durationSeconds: prev.durationSeconds + 1 } : null));
    }, 1000);
    return () => clearInterval(interval);
  }, [activeCall?.isActive]);

  // Coins purchase is deliberately disabled until real payment verification is deployed.
  const buyCoins = (_pkg: CoinPackage) => {
    showToast('شحن العملات غير مفعّل بعد. لن تتم إضافة رصيد دون تأكيد الدفع من الخادم.');
  };

  const buyGift = async (giftId: string): Promise<void> => {
    if (!currentUser) { showToast('سجّل الدخول لشراء هدية.'); return; }
    if (walletLoading) return;
    setWalletLoading(true);
    try {
      const result = await purchaseWalletGift(currentUser, giftId, 1);
      if (result.coinBalance !== undefined) setWalletBalance(result.coinBalance);
      await refreshWallet();
      showToast('أضيفت الهدية إلى مخزونك. يمكنك الاحتفاظ بها أو إهداؤها لاحقاً.');
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'تعذر شراء الهدية.');
    } finally {
      setWalletLoading(false);
    }
  };

  // Open or create a real two-user Firestore conversation from a profile.
  const openDirectConversation = async (partner: Creator): Promise<boolean> => {
    if (!currentUser?.uid || !db) {
      showToast('سجّل الدخول لبدء محادثة خاصة.');
      return false;
    }
    if (!partner?.id || partner.id === currentUser.uid) {
      showToast('لا يمكن بدء محادثة مع هذا الحساب.');
      return false;
    }

    try {
      const conversationId = await ensureFirestoreConversation(currentUser.uid, partner.id);
      setConversations((previous) => {
        if (previous.some((item) => item.id === conversationId)) return previous;
        return [{
          id: conversationId,
          user: {
            id: partner.id,
            name: partner.name,
            username: partner.username,
            avatar: partner.avatar,
            isOnline: false,
            isVerified: partner.isVerified,
          },
          lastMessage: '',
          lastMessageTime: '',
          unreadCount: 0,
          messages: [],
        }, ...previous];
      });
      setActiveConversationId(conversationId);
      setCurrentTab('inbox');
      return true;
    } catch (error) {
      console.error('[Tok Fxe] Unable to open direct conversation:', error);
      showToast(error instanceof Error ? error.message : 'تعذر فتح المحادثة.');
      return false;
    }
  };

  // Direct Messaging: write to Firestore; the snapshot listener updates the UI after confirmation.
  const sendDirectMessage = async (
    conversationId: string,
    text: string,
    mediaType: 'text' | 'image' | 'video' | 'audio' = 'text',
    mediaUrl?: string
  ): Promise<boolean> => {
    const conversation = conversations.find((item) => item.id === conversationId);
    if (!currentUser || !conversation || !db) {
      showToast('يجب تسجيل الدخول وفتح محادثة حقيقية لإرسال الرسائل.');
      return false;
    }

    try {
      await sendFirestoreDirectMessage(
        currentUser.uid,
        conversation.user.id,
        text,
        mediaType,
        mediaUrl || ''
      );
      soundEffects.playCommentSent();
      return true;
    } catch (error: unknown) {
      console.error('[Tok Fxe] Direct message send failed:', error);
      showToast('فشل إرسال الرسالة. لم يتم تأكيد إرسالها إلى المستلم.');
      return false;
    }
  };

  // Reporting & Moderation
  const openReportModal = (type: 'video' | 'comment' | 'user', id: string) => {
    setReportTarget({ type, id });
    setIsReportModalOpen(true);
  };

  const submitReport = (reason: string, details?: string) => {
    if (!reportTarget) return;
    const newRep: ContentReport = {
      id: `rep-${Date.now()}`,
      targetType: reportTarget.type,
      targetId: reportTarget.id,
      reporterName: userProfile.name,
      reason,
      details,
      timestamp: 'الآن',
      status: 'pending',
    };
    setReports((prev) => [newRep, ...prev]);
    setIsReportModalOpen(false);
    setReportTarget(null);
    showToast('تم استلام بلاغك وسيقوم فريق الإشراف بمراجعته فوراً 🛡️');
  };

  const resolveReport = (reportId: string, action: 'delete_content' | 'ban_user' | 'dismiss') => {
    const rep = reports.find((r) => r.id === reportId);
    if (!rep) return;

    if (action === 'delete_content') {
      if (rep.targetType === 'video') {
        setVideos((prev) => prev.filter((v) => v.id !== rep.targetId));
      } else if (rep.targetType === 'comment') {
        setComments((prev) => {
          const updated: Record<string, CommentItem[]> = {};
          Object.keys(prev).forEach((vId) => {
            updated[vId] = prev[vId].filter((c) => c.id !== rep.targetId);
          });
          return updated;
        });
      }
      showToast('تمت إزالة المحتوى المخالف بنجاح ✅');
    } else if (action === 'ban_user') {
      showToast('تم تعليق وحظر المستخدم المخالف بنجاح 🚫');
    } else {
      showToast('تم حفظ البلاغ كبلاغ غير مخالف');
    }

    setReports((prev) => prev.map((r) => (r.id === reportId ? { ...r, status: 'resolved' } : r)));
  };

  const blockUser = (creator: Creator) => {
    setUserProfile((prev) => {
      const sec = prev.securitySettings || INITIAL_USER.securitySettings;
      const blocked = sec.blockedUsers || [];
      return {
        ...prev,
        securitySettings: {
          ...sec,
          blockedUsers: [...blocked.filter((u) => u.id !== creator.id), creator],
        },
      };
    });
    showToast(`تم حظر ${creator.name} بنجاح 🚫`);
  };

  const unblockUser = (creatorId: string) => {
    setUserProfile((prev) => {
      const sec = prev.securitySettings || INITIAL_USER.securitySettings;
      const blocked = sec.blockedUsers || [];
      return {
        ...prev,
        securitySettings: {
          ...sec,
          blockedUsers: blocked.filter((u) => u.id !== creatorId),
        },
      };
    });
    showToast('تم إلغاء الحظر بنجاح');
  };

  const markNotificationAsRead = (id: string) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
  };

  const updateProfile = (profile: Partial<UserProfile>) => {
    setUserProfile((prev) => {
      const updated = { ...prev, ...profile };
      if (currentUser && db) {
        updateFirestoreUserProfile(currentUser.uid, {
          displayName: updated.name,
          bio: updated.bio,
          photoURL: updated.avatar,
          coverImage: updated.coverImage,
          website: updated.website,
        }).catch((err) => console.warn('[Tok Fxe] Firestore updateProfile warning:', err));
      }
      return updated;
    });
    showToast('تم تحديث الملف الشخصي وحفظه');
  };

  const toggleMute = () => {
    const nextMuted = !isMuted;
    setIsMuted(nextMuted);
    soundEffects.toggleAmbientTrack(!nextMuted);
    showToast(nextMuted ? 'تم كتم الصوت' : 'تم تشغيل الصوت');
  };

  return (
    <AppContext.Provider
      value={{
        currentTab,
        setCurrentTab,
        feedSubTab,
        setFeedSubTab,
        videos,
        activeVideoIndex,
        setActiveVideoIndex,
        toggleLike,
        toggleBookmark,
        toggleFollow,
        comments,
        addComment,
        addCommentReply,
        toggleCommentLike,
        addNewVideo,
        downloadVideo,
        liveRooms,
        activeLiveRoom,
        isBroadcasting,
        isSetupLiveModalOpen,
        setIsSetupLiveModalOpen,
        isEndStreamModalOpen,
        setIsEndStreamModalOpen,
        isGiftDrawerOpen,
        setIsGiftDrawerOpen,
        isInviteGuestDrawerOpen,
        setIsInviteGuestDrawerOpen,
        activeLiveComments,
        activeGiftBanner,
        userCameraStream,
        lastStreamSummary,
        startBroadcasting,
        switchLiveCamera,
        endBroadcasting,
        confirmEndStreamAndSave,
        joinLiveRoom,
        leaveLiveRoom,
        sendLiveComment,
        sendLiveGift,
        sendLiveHeart,
        inviteCoHost,
        endCoHost,
        conversations,
        activeConversationId,
        setActiveConversationId,
        openDirectConversation,
        sendDirectMessage,
        activeCall,
        incomingCall,
        callLogs,
        startCall,
        answerCall,
        rejectCall,
        endCall,
        toggleCallMute,
        toggleCallCamera,
        walletTransactions,
        walletBalance,
        walletDiamondsEarned,
        walletInventory,
        supporterLevel,
        creatorLevel,
        supporterXp,
        creatorXp,
        buyGift,
        walletLoading,
        walletError,
        refreshWallet,
        isWalletModalOpen,
        setIsWalletModalOpen,
        buyCoins,
        userProfile,
        currentUser,
        isAuthReady,
        isFirebaseConfigured: isFirebaseConfigured(),
        updateProfile,
        isAuthenticated,
        isAuthModalOpen,
        setIsAuthModalOpen,
        authModalMode,
        setAuthModalMode,
        loginUser,
        signupUser,
        logoutUser,
        sendPasswordReset,
        deleteAccount,
        isSettingsModalOpen,
        setIsSettingsModalOpen,
        isAdminPanelOpen,
        setIsAdminPanelOpen,
        reports,
        isReportModalOpen,
        setIsReportModalOpen,
        reportTarget,
        openReportModal,
        submitReport,
        resolveReport,
        blockUser,
        unblockUser,
        selectedUserProfile,
        openUserProfile,
        closeUserProfile,
        followRequests,
        requestFollow,
        acceptFollowRequest,
        rejectFollowRequest,
        isFollowRequestsModalOpen,
        setIsFollowRequestsModalOpen,
        changePostPrivacy,
        deletePost,
        isFollowersModalOpen,
        setIsFollowersModalOpen,
        followersModalType,
        setFollowersModalType,
        notifications,
        markNotificationAsRead,
        isMuted,
        toggleMute,
        activeDrawer,
        setActiveDrawer,
        toastMessage,
        showToast,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export const useApp = () => {
  const context = useContext(AppContext);
  if (!context) throw new Error('useApp must be used within an AppProvider');
  return context;
};
