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
  LivePoll,
  LiveGuestEntry,
  LiveViewerEntry,
  LiveStreamSettings,
} from '../types';
import { INITIAL_USER, GIFTS_CATALOG } from '../data/mockData';
import { soundEffects } from '../utils/audioSynthesizer';
import type { Room, RemoteParticipant, Participant } from 'livekit-client';
import {
  acceptLiveGuest,
  banUserFromLiveStream,
  closeLivePoll,
  closeLiveStream,
  createLiveComment,
  createLivePoll,
  createLiveStream,
  fetchActiveLiveStreams,
  fetchLiveComments,
  fetchLiveStreamState,
  fetchLiveReplayStatus,
  revokeAllSessions as revokeAllSessionsRequest,
  getLiveStreamAccess,
  inviteUserToLiveAsGuest,
  pinLiveComment,
  removeLiveGuest,
  reportLiveStreamTarget,
  requestToJoinLiveAsGuest,
  sendLiveStreamLike,
  updateLiveStreamSettings,
  voteLivePoll,
  type LiveCommentRecord,
} from '../services/liveService';
import { loadWallet, purchaseWalletGift, sendWalletGift } from '../services/walletService';
import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  deleteUser,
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
  syncUserProfileWithBackend,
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
  subscribeToPendingFollowRequests,
  acceptFollowRequest as acceptFsFollowRequest,
  rejectFollowRequest as rejectFsFollowRequest,
  subscribeToFollowingIds,
} from '../services/followService';
import type { FollowRelationship } from '../services/followService';
import { subscribeToPublicReposts } from '../services/repostService';
import type { RepostFeedEntry } from '../services/repostService';
import {
  toggleLikePost,
  hasUserLikedPost,
  addPostComment,
  subscribeToPostComments,
} from '../services/interactionService';
import { markGiftNotificationAsRead, subscribeToGiftNotifications } from '../services/notificationService';
import {
  createContentReport,
  markContentReportReviewed,
  subscribeToModerationReports,
  type StoredContentReport,
} from '../services/reportService';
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

type LiveKitClientModule = typeof import('livekit-client');

let liveKitClientPromise: Promise<LiveKitClientModule> | null = null;

const loadLiveKitClient = (): Promise<LiveKitClientModule> => {
  if (!liveKitClientPromise) {
    liveKitClientPromise = import('livekit-client');
  }
  return liveKitClientPromise;
};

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
  downloadVideo: (video: VideoItem) => Promise<void>;
  selectedSound: { title: string; author: string } | null;
  setSelectedSound: (sound: { title: string; author: string } | null) => void;

  // Live Streaming Suite
  liveRooms: LiveStreamRoom[];
  activeLiveRoom: LiveStreamRoom | null;
  isBroadcasting: boolean;
  isSetupLiveModalOpen: boolean;
  setIsSetupLiveModalOpen: (open: boolean) => void;
  isEndStreamModalOpen: boolean;
  setIsEndStreamModalOpen: (open: boolean) => void;
  hasEndedStream: boolean;
  lastStreamReplay: {
    status: 'disabled' | 'starting' | 'active' | 'stopping' | 'completed' | 'failed';
    available: boolean;
    playbackUrl: string | null;
    playbackUrlExpiresAt: string | null;
  } | null;
  isGiftDrawerOpen: boolean;
  setIsGiftDrawerOpen: (open: boolean) => void;
  isInviteGuestDrawerOpen: boolean;
  setIsInviteGuestDrawerOpen: (open: boolean) => void;
  activeLiveComments: LiveComment[];
  pinnedLiveComment: LiveComment | null;
  activeLivePoll: LivePoll | null;
  liveGuests: LiveGuestEntry[];
  liveViewers: LiveViewerEntry[];
  liveConnectionState: 'connected' | 'reconnecting' | 'disconnected';
  isScreenSharing: boolean;
  isLiveMicMuted: boolean;
  isLiveCameraOff: boolean;
  activeGiftBanner: { gift: LiveGift; senderName: string; senderAvatar?: string; quantity?: number } | null;
  userCameraStream: MediaStream | null;
  liveKitRoom: Room | null;
  lastStreamSummary: {
    title: string;
    duration: string;
    peakViewers: number;
    likes: number;
    diamonds: number;
  } | null;

  startBroadcasting: (params: {
    title: string;
    category: string;
    coverUrl?: string;
    isPrivate?: boolean;
    type?: 'video' | 'audio';
    facingMode?: 'user' | 'environment';
    previewStream?: MediaStream | null;
    settings?: Partial<LiveStreamSettings>;
  }) => Promise<boolean>;
  switchLiveCamera: () => Promise<void>;
  toggleLiveMic: () => Promise<void>;
  toggleLiveCamera: () => Promise<void>;
  toggleScreenShare: () => Promise<void>;
  endBroadcasting: () => void;
  confirmEndStreamAndSave: (saveReplay: boolean) => Promise<void>;
  joinLiveRoom: (roomId: string) => Promise<void>;
  leaveLiveRoom: () => Promise<void>;
  sendLiveComment: (text: string) => Promise<void>;
  sendLiveGift: (giftId: string, receiverUid?: string) => Promise<void>;
  sendLiveHeart: () => void;
  pinCommentInLive: (commentId: string) => Promise<void>;
  createPollInLive: (input: { question: string; options: string[]; durationSeconds?: number }) => Promise<boolean>;
  voteInLivePoll: (pollUid: string, optionId: string) => Promise<void>;
  closePollInLive: (pollUid: string) => Promise<void>;
  requestGuestSlot: () => Promise<void>;
  inviteGuestSlot: (targetUid: string) => Promise<void>;
  acceptGuestSlot: (targetUid: string) => Promise<void>;
  removeGuestSlot: (targetUid: string) => Promise<void>;
  banUserInLive: (targetUid: string, reason?: string) => Promise<void>;
  reportTargetInLive: (input: { targetUid?: string; commentId?: number; reason: string; details?: string }) => Promise<boolean>;
  updateLiveSettingsInRoom: (settings: Partial<LiveStreamSettings>) => Promise<void>;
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
  updateProfile: (profile: Partial<UserProfile>) => Promise<boolean>;
  isAuthenticated: boolean;
  isAuthModalOpen: boolean;
  setIsAuthModalOpen: (open: boolean) => void;
  authModalMode: 'login' | 'signup' | 'forgot';
  setAuthModalMode: (mode: 'login' | 'signup' | 'forgot') => void;
  loginUser: (email: string, pass: string) => Promise<{ success: boolean; error?: string }>;
  signupUser: (name: string, username: string, email: string, pass: string) => Promise<{ success: boolean; error?: string }>;
  logoutUser: () => Promise<void>;
  logoutAllDevices: () => Promise<void>;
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
  submitReport: (reason: string, details?: string) => Promise<boolean>;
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
  markNotificationAsRead: (id: string) => Promise<void>;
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
  const [selectedSound, setSelectedSound] = useState<{ title: string; author: string } | null>(null);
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
  // Follow requests are loaded from the authenticated user's Firestore relationships.
  const [followRequests, setFollowRequests] = useState<FollowRequest[]>([]);

  useEffect(() => {
    let cancelled = false;
    const uid = currentUser?.uid;
    if (!uid || !db) {
      setFollowRequests([]);
      return () => { cancelled = true; };
    }

    let latestSnapshotVersion = 0;
    const unsubscribe = subscribeToPendingFollowRequests(
      uid,
      (relationships: FollowRelationship[]) => {
        const snapshotVersion = ++latestSnapshotVersion;
        void Promise.all(relationships.map(async (relationship) => {
          const profile = await getUserProfile(relationship.followerId);
          if (!profile) return null;
          return {
            id: relationship.id || `${relationship.followerId}_${relationship.followingId}`,
            user: {
              id: profile.uid,
              name: profile.displayName || profile.username,
              username: profile.username,
              avatar: profile.photoURL || '',
              isVerified: profile.isVerified === true,
              isFollowed: false,
              followersCount: profile.followersCount || 0,
              followingCount: profile.followingCount || 0,
              likesCount: 0,
              postsCount: profile.postsCount || 0,
              bio: profile.bio || '',
              isPrivate: profile.isPrivate === true,
              followStatus: 'requested' as const,
            },
            timestamp: relationship.createdAt
              ? new Date(relationship.createdAt).toLocaleString('ar-DZ')
              : '',
          } as FollowRequest;
        })).then((hydrated) => {
          if (!cancelled && snapshotVersion === latestSnapshotVersion) {
            setFollowRequests(hydrated.filter((request): request is FollowRequest => request !== null));
          }
        }).catch((error) => {
          console.warn('[Tok Fxe] Could not hydrate pending follow requests:', error);
        });
      },
      (error) => console.warn('[Tok Fxe] Pending follow request listener error:', error),
    );

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [currentUser?.uid]);

  // Calling State
  const [activeCall, setActiveCall] = useState<ActiveCallState | null>(null);
  const [incomingCall, setIncomingCall] = useState<ActiveCallState | null>(null);
  // Keep call history scoped to the signed-in account on this device.
  const [callLogsByUser, setCallLogsByUser] = useState<Record<string, CallLogItem[]>>({});
  const callLogs = currentUser?.uid ? (callLogsByUser[currentUser.uid] || []) : [];
  const setCallLogs = (update: React.SetStateAction<CallLogItem[]>) => {
    const uid = currentUser?.uid;
    if (!uid) return;
    setCallLogsByUser((previous) => {
      const existing = previous[uid] || [];
      const next = typeof update === 'function' ? update(existing) : update;
      return { ...previous, [uid]: next };
    });
  };

  useEffect(() => {
    const uid = currentUser?.uid;
    if (!uid || Object.prototype.hasOwnProperty.call(callLogsByUser, uid)) return;

    let savedLogs: CallLogItem[] = [];
    try {
      const saved = localStorage.getItem(`tokfxe_call_logs_${uid}`);
      const parsed = saved ? JSON.parse(saved) : [];
      if (Array.isArray(parsed)) {
        savedLogs = parsed.filter((item) =>
          item && typeof item.id === 'string'
          && !['call-1', 'call-2', 'call-3'].includes(item.id)
          && !String(item.userId || '').startsWith('creator-')
        );
      }
    } catch {
      savedLogs = [];
    }

    setCallLogsByUser((previous) =>
      Object.prototype.hasOwnProperty.call(previous, uid)
        ? previous
        : { ...previous, [uid]: savedLogs }
    );
  }, [currentUser?.uid, callLogsByUser]);

  useEffect(() => {
    const uid = currentUser?.uid;
    if (!uid || !Object.prototype.hasOwnProperty.call(callLogsByUser, uid)) return;
    localStorage.setItem(`tokfxe_call_logs_${uid}`, JSON.stringify(callLogsByUser[uid]));
  }, [currentUser?.uid, callLogsByUser]);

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
  // Reports are server records; never treat browser-local reports as moderation evidence.
  const [reports, setReports] = useState<ContentReport[]>([]);



  // Live Stream State
  // No local mock rooms: live sessions must come from the authenticated LiveKit service.
  const [liveRooms, setLiveRooms] = useState<LiveStreamRoom[]>([]);
  const [activeLiveRoom, setActiveLiveRoom] = useState<LiveStreamRoom | null>(null);
  const [liveKitRoom, setLiveKitRoom] = useState<Room | null>(null);
  const [isBroadcasting, setIsBroadcasting] = useState(false);
  const [broadcastStartTime, setBroadcastStartTime] = useState<number | null>(null);
  const [isSetupLiveModalOpen, setIsSetupLiveModalOpen] = useState(false);
  const [isEndStreamModalOpen, setIsEndStreamModalOpen] = useState(false);
  const [hasEndedStream, setHasEndedStream] = useState(false);
  const [lastStreamReplay, setLastStreamReplay] = useState<{
    status: 'disabled' | 'starting' | 'active' | 'stopping' | 'completed' | 'failed';
    available: boolean;
    playbackUrl: string | null;
    playbackUrlExpiresAt: string | null;
  } | null>(null);
  const [isGiftDrawerOpen, setIsGiftDrawerOpen] = useState(false);
  const [isInviteGuestDrawerOpen, setIsInviteGuestDrawerOpen] = useState(false);
  const [activeLiveComments, setActiveLiveComments] = useState<LiveComment[]>([]);
  const [pinnedLiveComment, setPinnedLiveComment] = useState<LiveComment | null>(null);
  const [activeLivePoll, setActiveLivePoll] = useState<LivePoll | null>(null);
  const [liveGuests, setLiveGuests] = useState<LiveGuestEntry[]>([]);
  const [liveViewers, setLiveViewers] = useState<LiveViewerEntry[]>([]);
  const [liveConnectionState, setLiveConnectionState] = useState<'connected' | 'reconnecting' | 'disconnected'>('disconnected');
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [isLiveMicMuted, setIsLiveMicMuted] = useState(false);
  const [isLiveCameraOff, setIsLiveCameraOff] = useState(false);
  const [activeGiftBanner, setActiveGiftBanner] = useState<{
    gift: LiveGift;
    senderName: string;
    senderAvatar?: string;
    quantity?: number;
  } | null>(null);
  const [userCameraStream, setUserCameraStream] = useState<MediaStream | null>(null);
  const [lastStreamSummary, setLastStreamSummary] = useState<{
    title: string;
    duration: string;
    peakViewers: number;
    likes: number;
    diamonds: number;
  } | null>(null);

  const liveKitRoomRef = useRef<Room | null>(null);
  const userCameraStreamRef = useRef<MediaStream | null>(null);
  const activeStreamUidRef = useRef<string | null>(null);
  const liveStateSyncRequestRef = useRef(0);
  const liveStateMutationVersionRef = useRef(0);
  const liveSettingsUpdateQueueRef = useRef<Promise<void>>(Promise.resolve());
  const livePollMutationQueueRef = useRef<Promise<void>>(Promise.resolve());
  const isBroadcastingRef = useRef(false);
  const intentionalLiveDisconnectRef = useRef(false);
  const giftBannerTimerRef = useRef<number | null>(null);
  const pendingLikeBatchRef = useRef<{ streamUid: string; count: number; timer: number | null }>({
    streamUid: '',
    count: 0,
    timer: null,
  });
  const deepLinkedLiveRef = useRef<string | null>(null);
  const pendingWalletActionKeysRef = useRef(new Map<string, string>());
  const peakViewersRef = useRef<number>(1);
  const liveListenersCleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    liveKitRoomRef.current = liveKitRoom;
  }, [liveKitRoom]);

  useEffect(() => {
    userCameraStreamRef.current = userCameraStream;
  }, [userCameraStream]);

  useEffect(() => {
    activeStreamUidRef.current = activeLiveRoom?.streamUid ?? null;
  }, [activeLiveRoom?.streamUid]);

  useEffect(() => {
    isBroadcastingRef.current = isBroadcasting;
  }, [isBroadcasting]);

  const DEFAULT_LIVE_SETTINGS: LiveStreamSettings = {
    allowComments: true,
    commentsFollowersOnly: false,
    slowModeSeconds: 0,
    allowGifts: true,
    allowGuestRequests: true,
    allowPolls: true,
    allowScreenShare: true,
    playTogetherMode: 'none',
  };

  const mapLiveCommentRecord = (record: LiveCommentRecord): LiveComment => {
    const giftInfo = record.gift_id
      ? GIFTS_CATALOG.find((g) => g.id === record.gift_id)
      : undefined;
    const createdDate = new Date(record.created_at);
    return {
      id: String(record.id),
      userId: record.user_uid || record.username,
      userName: record.display_name || record.username,
      userAvatar: record.photo_url || defaultPostPoster,
      text: record.text,
      isHost: Boolean(record.is_host),
      isPinned: Boolean(record.is_pinned),
      isGift: Boolean(record.is_gift),
      giftId: record.gift_id ?? null,
      giftInfo,
      timestamp: Number.isNaN(createdDate.getTime())
        ? 'الآن'
        : createdDate.toLocaleTimeString('ar-DZ', { hour: '2-digit', minute: '2-digit' }),
    };
  };

  const parseParticipantEntry = (participant: Participant, isLocal: boolean): LiveViewerEntry => {
    let parsed: {
      uid?: string;
      username?: string;
      displayName?: string;
      photoUrl?: string;
      role?: 'host' | 'guest' | 'viewer';
    } = {};
    if (participant.metadata) {
      try {
        parsed = JSON.parse(participant.metadata) as typeof parsed;
      } catch {
        parsed = {};
      }
    }
    return {
      identity: participant.identity,
      uid: parsed.uid || participant.identity.replace(/^u_/, ''),
      name: parsed.displayName || participant.name || parsed.username || 'مشاهد',
      username: parsed.username || participant.name || participant.identity,
      photoUrl: parsed.photoUrl || defaultPostPoster,
      role: parsed.role === 'host' || parsed.role === 'guest' ? parsed.role : 'viewer',
      isLocal,
    };
  };

  const syncCoHostFromGuests = (guests: LiveGuestEntry[]) => {
    const accepted = guests.find((g) => g.status === 'accepted');
    setActiveLiveRoom((prev) => {
      if (!prev) return null;
      if (!accepted) {
        if (!prev.isCoHost && !prev.coHost) return prev;
        return { ...prev, isCoHost: false, coHost: undefined };
      }
      return {
        ...prev,
        isCoHost: true,
        coHost: {
          id: accepted.uid,
          name: accepted.displayName || accepted.username,
          username: accepted.username,
          avatar: accepted.photoUrl || defaultPostPoster,
          isVerified: false,
          isFollowed: false,
          followersCount: 0,
          isLive: true,
        },
      };
    });
  };

  const showGiftBannerNotification = (
    gift: LiveGift,
    senderName: string,
    senderAvatar?: string,
    quantity = 1,
  ) => {
    if (giftBannerTimerRef.current) {
      window.clearTimeout(giftBannerTimerRef.current);
    }
    setActiveGiftBanner({ gift, senderName, senderAvatar, quantity });
    giftBannerTimerRef.current = window.setTimeout(() => {
      setActiveGiftBanner(null);
      giftBannerTimerRef.current = null;
    }, 3800);
  };

  const stopAllLiveLocalMedia = async (roomToClean?: Room | null) => {
    const activeRoom = roomToClean ?? liveKitRoomRef.current;
    if (activeRoom) {
      try {
        activeRoom.localParticipant.trackPublications.forEach((pub) => {
          pub.track?.stop();
        });
      } catch {
        // ignore track stop failures during teardown
      }
    }
    if (userCameraStreamRef.current) {
      userCameraStreamRef.current.getTracks().forEach((track) => track.stop());
      userCameraStreamRef.current = null;
      setUserCameraStream(null);
    }
    setIsScreenSharing(false);
    setIsLiveMicMuted(false);
    setIsLiveCameraOff(false);
  };

  const resetLiveSessionState = () => {
    if (liveListenersCleanupRef.current) {
      liveListenersCleanupRef.current();
      liveListenersCleanupRef.current = null;
    }
    if (pendingLikeBatchRef.current.timer) {
      window.clearTimeout(pendingLikeBatchRef.current.timer);
      pendingLikeBatchRef.current = { streamUid: '', count: 0, timer: null };
    }
    setLiveKitRoom(null);
    setActiveLiveRoom(null);
    setActiveLiveComments([]);
    setPinnedLiveComment(null);
    setActiveLivePoll(null);
    setLiveGuests([]);
    setLiveViewers([]);
    setIsBroadcasting(false);
    setBroadcastStartTime(null);
    setIsGiftDrawerOpen(false);
    setIsInviteGuestDrawerOpen(false);
    setLiveConnectionState('disconnected');
    setUserProfile((previous) => (previous.isLive ? { ...previous, isLive: false } : previous));
  };

  // Cleanup camera/mic/LiveKit room cleanly if tab closes
  useEffect(() => {
    const handleUnload = () => {
      intentionalLiveDisconnectRef.current = true;
      userCameraStreamRef.current?.getTracks().forEach((t) => t.stop());
      void liveKitRoomRef.current?.disconnect();
    };
    window.addEventListener('beforeunload', handleUnload);
    return () => {
      window.removeEventListener('beforeunload', handleUnload);
      handleUnload();
    };
  }, []);

  // Load only real active live streams from Tokfxe's authenticated API.
  useEffect(() => {
    if (!isAuthReady || !currentUser) {
      setLiveRooms([]);
      return;
    }

    let cancelled = false;
    const refreshLiveRooms = async () => {
      try {
        const records = await fetchActiveLiveStreams(currentUser);
        if (cancelled) return;
        const rooms: LiveStreamRoom[] = records.map((record) => {
          const avatar = record.photo_url || defaultPostPoster;
          const startedAt = new Date(record.started_at);
          return {
            id: record.stream_uid,
            streamUid: record.stream_uid,
            host: {
              id: record.host_uid,
              name: record.display_name || record.username,
              username: record.username,
              avatar,
              isVerified: false,
              isFollowed: false,
              followersCount: 0,
              isLive: true,
            },
            title: record.title,
            coverUrl: record.cover_url || avatar,
            category: record.category || 'سوالف ومواهب',
            type: 'video',
            viewersCount: Math.max(1, Number(record.viewers_count) || 1),
            likesCount: Math.max(0, Number(record.likes_count) || 0),
            diamondsCount: Math.max(0, Number(record.diamonds_count) || 0),
            isCoHost: false,
            startedAt: Number.isNaN(startedAt.getTime())
              ? 'مباشر الآن'
              : startedAt.toLocaleTimeString('ar-DZ', { hour: '2-digit', minute: '2-digit' }),
            isPrivate: false,
            settings: {
              allowComments: record.allow_comments ?? true,
              commentsFollowersOnly: record.comments_followers_only ?? false,
              slowModeSeconds: Number(record.slow_mode_seconds) || 0,
              allowGifts: record.allow_gifts ?? true,
              allowGuestRequests: record.allow_guest_requests ?? true,
              allowPolls: record.allow_polls ?? true,
              allowScreenShare: record.allow_screen_share ?? true,
              playTogetherMode: record.play_together_mode || 'none',
            },
          };
        });
        setLiveRooms(rooms);
      } catch (error) {
        if (!cancelled) {
          console.warn('[Tok Fxe Live] Failed to load active streams:', error);
        }
      }
    };

    void refreshLiveRooms();
    const timer = window.setInterval(() => void refreshLiveRooms(), 12000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [currentUser, isAuthReady]);

  // Synchronize authoritative room state (poll, guests, pinned comment, settings, comments)
  const syncLiveRoomAuthoritativeState = async (streamUid: string) => {
    if (!currentUser) return;
    const requestVersion = ++liveStateSyncRequestRef.current;
    const mutationVersion = liveStateMutationVersionRef.current;
    try {
      const [snapshot, commentsRes] = await Promise.all([
        fetchLiveStreamState(currentUser, streamUid),
        fetchLiveComments(currentUser, streamUid),
      ]);
      if (
        activeStreamUidRef.current !== streamUid
        || requestVersion !== liveStateSyncRequestRef.current
        || mutationVersion !== liveStateMutationVersionRef.current
      ) return;
      if (snapshot.stream.status === 'ended') {
        showToast('انتهى هذا البث المباشر.');
        intentionalLiveDisconnectRef.current = true;
        await stopAllLiveLocalMedia();
        await liveKitRoomRef.current?.disconnect().catch(() => undefined);
        resetLiveSessionState();
        return;
      }

      setActiveLivePoll(snapshot.activePoll);
      setLiveGuests(snapshot.guests);
      syncCoHostFromGuests(snapshot.guests);
      setPinnedLiveComment(snapshot.pinnedComment ? mapLiveCommentRecord(snapshot.pinnedComment) : null);
      setActiveLiveComments(commentsRes.map(mapLiveCommentRecord));
      setActiveLiveRoom((prev) =>
        prev && prev.streamUid === streamUid
          ? {
              ...prev,
              likesCount: Math.max(prev.likesCount, snapshot.stream.likesCount),
              diamondsCount: Math.max(prev.diamondsCount, snapshot.stream.diamondsCount),
              settings: snapshot.stream.settings,
            }
          : prev,
      );
    } catch (error) {
      if (
        activeStreamUidRef.current !== streamUid
        || requestVersion !== liveStateSyncRequestRef.current
        || mutationVersion !== liveStateMutationVersionRef.current
      ) return;
      const msg = error instanceof Error ? error.message : '';
      if (msg.includes('حظرك')) {
        showToast(msg);
        intentionalLiveDisconnectRef.current = true;
        await stopAllLiveLocalMedia();
        await liveKitRoomRef.current?.disconnect().catch(() => undefined);
        resetLiveSessionState();
      } else {
        console.warn('[Tok Fxe Live] State sync notice:', error);
      }
    }
  };

  // Fallback polling for stream state & comments (keeps poll/comments fresh even if a DataPacket is missed)
  useEffect(() => {
    if (!currentUser || !activeLiveRoom?.streamUid) return;
    const streamUid = activeLiveRoom.streamUid;
    void syncLiveRoomAuthoritativeState(streamUid);
    const timer = window.setInterval(() => void syncLiveRoomAuthoritativeState(streamUid), 6000);
    return () => window.clearInterval(timer);
  }, [currentUser?.uid, activeLiveRoom?.streamUid]);

  // Helper to attach LiveKit room events (participants, permissions, DataReceived, reconnect/disconnect)
  const attachLiveKitListeners = async (room: Room, streamUid: string, isHostUser: boolean) => {
    const { RoomEvent, Track } = await loadLiveKitClient();
    if (liveListenersCleanupRef.current) {
      liveListenersCleanupRef.current();
    }

    const syncParticipants = () => {
      const list: LiveViewerEntry[] = [
        parseParticipantEntry(room.localParticipant, true),
        ...Array.from(room.remoteParticipants.values()).map((rp) => parseParticipantEntry(rp, false)),
      ];
      setLiveViewers(list);
      const viewersCount = Math.max(1, list.length);
      peakViewersRef.current = Math.max(peakViewersRef.current, viewersCount);
      setActiveLiveRoom((prev) => (prev && prev.streamUid === streamUid ? { ...prev, viewersCount } : prev));
      setLiveRooms((prev) => prev.map((item) => (item.streamUid === streamUid ? { ...item, viewersCount } : item)));
    };

    const handlePermissionsChanged = async (_prev: unknown, participant: Participant) => {
      if (!participant.isLocal || isHostUser) return;
      const canPublish = Boolean(participant.permissions?.canPublish);
      if (canPublish && !userCameraStreamRef.current) {
        try {
          if (!navigator.mediaDevices?.getUserMedia) return;
          const guestStream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: { ideal: 'user' }, width: { ideal: 640 }, height: { ideal: 480 } },
            audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
          });
          userCameraStreamRef.current = guestStream;
          setUserCameraStream(guestStream);
          await Promise.all(
            guestStream.getTracks().map((track) =>
              room.localParticipant.publishTrack(track, {
                source: track.kind === 'video' ? Track.Source.Camera : Track.Source.Microphone,
              }),
            ),
          );
          showToast('تم تفعيل الكاميرا والميكروفون الخاصين بك كضيف في البث! 🎙️');
        } catch (err) {
          console.warn('[Tok Fxe Live] Guest media publish failed:', err);
          showToast('تم قبولك كضيف، لكن تعذر تشغيل الكاميرا/الميكروفون. تحقق من الأذونات.');
        }
      } else if (!canPublish && userCameraStreamRef.current) {
        await stopAllLiveLocalMedia(room);
        showToast('تمت إزالتك من منصة الضيوف.');
      }
      syncParticipants();
    };

    const handleDataReceived = (
      payload: Uint8Array,
      participant?: RemoteParticipant,
      _kind?: unknown,
      topic?: string,
    ) => {
      // Security: Never accept forged client-originated LiveKit data packets for authoritative events.
      // RoomServiceClient.sendData() from the server always arrives with participant === undefined.
      if (participant !== undefined) return;
      try {
        const decoded = JSON.parse(new TextDecoder().decode(payload)) as Record<string, unknown>;
        if (decoded.streamUid && decoded.streamUid !== streamUid) return;

        switch (topic) {
          case 'tokfxe_comment': {
            const record = decoded.comment as LiveCommentRecord | undefined;
            if (!record) break;
            const mapped = mapLiveCommentRecord(record);
            setActiveLiveComments((prev) => {
              const filtered = prev.filter(
                (item) =>
                  item.id !== mapped.id &&
                  !(item.id.startsWith('local-') && item.userId === mapped.userId && item.text === mapped.text),
              );
              return [...filtered, mapped];
            });
            break;
          }
          case 'tokfxe_comment_pin': {
            const raw = decoded.pinnedComment as LiveCommentRecord | null | undefined;
            const mapped = raw ? mapLiveCommentRecord(raw) : null;
            setPinnedLiveComment(mapped);
            setActiveLiveComments((prev) =>
              prev.map((c) => ({ ...c, isPinned: mapped ? c.id === mapped.id : false })),
            );
            break;
          }
          case 'tokfxe_like': {
            const likesCount = Number(decoded.likesCount);
            if (Number.isFinite(likesCount)) {
              setActiveLiveRoom((prev) =>
                prev && prev.streamUid === streamUid
                  ? { ...prev, likesCount: Math.max(prev.likesCount, likesCount) }
                  : prev,
              );
            }
            break;
          }
          case 'tokfxe_poll': {
            const incomingPoll = decoded.poll as LivePoll | undefined;
            if (!incomingPoll) break;
            setActiveLivePoll((prev) => {
              const myVote =
                incomingPoll.myVoteOptionId ??
                (prev && prev.pollUid === incomingPoll.pollUid ? prev.myVoteOptionId : null);
              return { ...incomingPoll, myVoteOptionId: myVote };
            });
            break;
          }
          case 'tokfxe_guest': {
            const guests = (decoded.guests as LiveGuestEntry[]) || [];
            setLiveGuests(guests);
            syncCoHostFromGuests(guests);
            break;
          }
          case 'tokfxe_settings': {
            const settings = decoded.settings as LiveStreamSettings | undefined;
            if (!settings) break;
            setActiveLiveRoom((prev) =>
              prev && prev.streamUid === streamUid ? { ...prev, settings } : prev,
            );
            break;
          }
          case 'tokfxe_gift': {
            const giftId = String(decoded.giftId || '');
            const gift = GIFTS_CATALOG.find((g) => g.id === giftId);
            const senderName = String(decoded.senderName || 'مشاهد');
            const senderAvatar = decoded.senderAvatar ? String(decoded.senderAvatar) : undefined;
            const quantity = Number(decoded.quantity) || 1;
            const diamondsCount = Number(decoded.diamondsCount);
            if (gift) {
              showGiftBannerNotification(gift, senderName, senderAvatar, quantity);
              soundEffects.playLikePop();
            }
            if (Number.isFinite(diamondsCount)) {
              setActiveLiveRoom((prev) =>
                prev && prev.streamUid === streamUid
                  ? { ...prev, diamondsCount: Math.max(prev.diamondsCount, diamondsCount) }
                  : prev,
              );
            }
            if (decoded.comment) {
              const mapped = mapLiveCommentRecord(decoded.comment as LiveCommentRecord);
              setActiveLiveComments((prev) =>
                prev.some((c) => c.id === mapped.id) ? prev : [...prev, mapped],
              );
            }
            if (decoded.receiverUid === currentUser?.uid) {
              void refreshWallet();
            }
            break;
          }
          case 'tokfxe_ban': {
            if (decoded.bannedUid && decoded.bannedUid === currentUser?.uid) {
              showToast('تم حظرك من هذا البث المباشر من قِبل المضيف.');
              intentionalLiveDisconnectRef.current = true;
              void stopAllLiveLocalMedia(room).then(() => room.disconnect().catch(() => undefined));
              resetLiveSessionState();
            }
            break;
          }
          default:
            break;
        }
      } catch (err) {
        console.warn('[Tok Fxe Live] DataReceived parse error:', err);
      }
    };

    const handleReconnecting = () => {
      setLiveConnectionState('reconnecting');
      showToast('انقطع الاتصال مؤقتاً... جارِ إعادة الاتصال بالبث 🔄');
    };

    const handleReconnected = () => {
      setLiveConnectionState('connected');
      showToast('تمت استعادة الاتصال بالبث المباشر بنجاح ✅');
      syncParticipants();
      void syncLiveRoomAuthoritativeState(streamUid);
    };

    const handleDisconnected = () => {
      if (intentionalLiveDisconnectRef.current) {
        intentionalLiveDisconnectRef.current = false;
        return;
      }
      setLiveConnectionState('disconnected');
      void stopAllLiveLocalMedia(room);
      resetLiveSessionState();
      showToast('انقطع الاتصال بالبث أو انتهت الجلسة من الخادم.');
    };

    const handleLocalTrackUnpublished = (publication: { source?: string }) => {
      if (publication.source === Track.Source.ScreenShare) {
        setIsScreenSharing(false);
      }
    };

    const handleMediaDevicesError = (err: Error) => {
      console.warn('[Tok Fxe Live] MediaDevicesError:', err);
      showToast('تعذر الوصول إلى الكاميرا أو الميكروفون أثناء البث.');
    };

    room.on(RoomEvent.ParticipantConnected, syncParticipants);
    room.on(RoomEvent.ParticipantDisconnected, syncParticipants);
    room.on(RoomEvent.ParticipantMetadataChanged, syncParticipants);
    room.on(RoomEvent.ParticipantPermissionsChanged, handlePermissionsChanged);
    room.on(RoomEvent.DataReceived, handleDataReceived);
    room.on(RoomEvent.Reconnecting, handleReconnecting);
    room.on(RoomEvent.SignalReconnecting, handleReconnecting);
    room.on(RoomEvent.Reconnected, handleReconnected);
    room.on(RoomEvent.Disconnected, handleDisconnected);
    room.on(RoomEvent.LocalTrackUnpublished, handleLocalTrackUnpublished);
    room.on(RoomEvent.MediaDevicesError, handleMediaDevicesError);

    setLiveConnectionState('connected');
    syncParticipants();

    const cleanup = () => {
      room.off(RoomEvent.ParticipantConnected, syncParticipants);
      room.off(RoomEvent.ParticipantDisconnected, syncParticipants);
      room.off(RoomEvent.ParticipantMetadataChanged, syncParticipants);
      room.off(RoomEvent.ParticipantPermissionsChanged, handlePermissionsChanged);
      room.off(RoomEvent.DataReceived, handleDataReceived);
      room.off(RoomEvent.Reconnecting, handleReconnecting);
      room.off(RoomEvent.SignalReconnecting, handleReconnecting);
      room.off(RoomEvent.Reconnected, handleReconnected);
      room.off(RoomEvent.Disconnected, handleDisconnected);
      room.off(RoomEvent.LocalTrackUnpublished, handleLocalTrackUnpublished);
      room.off(RoomEvent.MediaDevicesError, handleMediaDevicesError);
    };
    liveListenersCleanupRef.current = cleanup;
    return cleanup;
  };

  // User identity and profile fields are loaded from Firebase after authentication.
  // Do not hydrate a stale profile from this browser after another account was removed.
  const [userProfile, setUserProfile] = useState<UserProfile>(INITIAL_USER);

  useEffect(() => {
    if (!currentUser?.uid || !userProfile.isAdmin || !db) {
      setReports([]);
      return;
    }

    return subscribeToModerationReports(
      (storedReports: StoredContentReport[]) => {
        setReports(storedReports.map((report) => ({
          id: report.id,
          targetType: report.targetType,
          targetId: report.targetId,
          reporterName: report.reporterName,
          reason: report.reason,
          details: report.details,
          timestamp: report.createdAt
            ? new Date(report.createdAt).toLocaleString('ar-DZ')
            : '',
          status: report.status,
        })));
      },
      (error) => console.warn('[Tok Fxe] Moderation reports subscription failed:', error),
    );
  }, [currentUser?.uid, userProfile.isAdmin]);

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
      setUserProfile(INITIAL_USER);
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
              // Capture the non-null profile before using it in React's deferred state updater.
              // This avoids TypeScript widening the mutable profile variable inside the callback.
              const resolvedProfile = profile;

              // Upgrade older Firebase profiles without overwriting any saved privacy choice.
              const legacyPreferenceDefaults = {
                isPrivate: resolvedProfile.isPrivate ?? false,
                notificationSettings: resolvedProfile.notificationSettings ?? INITIAL_USER.notificationSettings,
                allowDownloadMyVideos:
                  resolvedProfile.allowDownloadMyVideos ?? INITIAL_USER.securitySettings.allowDownloadMyVideos,
                whoCanComment:
                  resolvedProfile.whoCanComment ?? INITIAL_USER.securitySettings.whoCanComment,
                whoCanMessage:
                  resolvedProfile.whoCanMessage ?? INITIAL_USER.securitySettings.whoCanMessage,
                whoCanCall:
                  resolvedProfile.whoCanCall ?? INITIAL_USER.securitySettings.whoCanCall,
              };

              const needsPreferenceMigration =
                resolvedProfile.notificationSettings == null
                || resolvedProfile.allowDownloadMyVideos == null
                || resolvedProfile.whoCanComment == null
                || resolvedProfile.whoCanMessage == null
                || resolvedProfile.whoCanCall == null;

              let profileForState = resolvedProfile;
              if (needsPreferenceMigration) {
                try {
                  await updateFirestoreUserProfile(user.uid, legacyPreferenceDefaults);
                  profileForState = { ...resolvedProfile, ...legacyPreferenceDefaults };
                } catch (migrationError) {
                  console.warn(
                    '[Tok Fxe] Could not upgrade legacy privacy preferences:',
                    migrationError
                  );
                }
              }

              // Keep PostgreSQL's user row aligned with the verified Firestore profile.
              // A transient API failure is logged and retried on the next authenticated session.
              try {
                await syncUserProfileWithBackend(user.uid);
              } catch (syncError) {
                console.warn('[Tok Fxe] PostgreSQL profile sync is pending:', syncError);
              }

              setUserProfile((prev) => ({
                ...prev,
                id: profileForState.uid,
                name: profileForState.displayName || prev.name,
                username: profileForState.username || prev.username,
                email: profileForState.email || prev.email,
                avatar: profileForState.photoURL || prev.avatar,
                bio: profileForState.bio || prev.bio,
                followersCount: profileForState.followersCount ?? prev.followersCount,
                followingCount: profileForState.followingCount ?? prev.followingCount,
                postsCount: profileForState.postsCount ?? prev.postsCount,
                securitySettings: {
                  ...prev.securitySettings,
                  isPrivateAccount: profileForState.isPrivate ?? prev.securitySettings.isPrivateAccount,
                  allowDownloadMyVideos: profileForState.allowDownloadMyVideos ?? prev.securitySettings.allowDownloadMyVideos,
                  whoCanComment: profileForState.whoCanComment ?? prev.securitySettings.whoCanComment,
                  whoCanMessage: profileForState.whoCanMessage ?? prev.securitySettings.whoCanMessage,
                  whoCanCall: profileForState.whoCanCall ?? prev.securitySettings.whoCanCall,
                },
                notificationSettings: profileForState.notificationSettings ?? prev.notificationSettings,
                isVerified: profileForState.isVerified ?? false,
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
        setUserProfile(INITIAL_USER);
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
      musicAuthor: post.musicAuthor || post.author.displayName,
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

        // Atomically create the public profile and owner-only private account record.
        if (!db) {
          await deleteUser(cred.user);
          const err = 'تعذر الاتصال بقاعدة البيانات. لم يتم إنشاء الملف الشخصي، أعد المحاولة.';
          showToast(err);
          return { success: false, error: err };
        }

        const profileResult = await createUserProfileWithUniqueUsername(cred.user.uid, {
          displayName: name.trim(),
          username: cleanUser,
          email: cred.user.email || email.trim(),
        });

        if (!profileResult.success) {
          // Roll back the just-created Auth account so the user can safely retry registration.
          try {
            await deleteUser(cred.user);
          } catch (rollbackError) {
            console.error('[Tok Fxe] Auth rollback failed after profile creation error:', rollbackError);
          }
          const err = profileResult.error || 'تعذر حفظ الملف الشخصي. لم يكتمل إنشاء الحساب.';
          showToast(err);
          return { success: false, error: err };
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

  const logoutAllDevices = async (): Promise<void> => {
    if (!currentUser || !auth) {
      showToast('يجب تسجيل الدخول أولاً.');
      return;
    }
    try {
      await revokeAllSessionsRequest(currentUser);
      await signOut(auth);
      setCurrentUser(null);
      setIsAuthenticated(false);
      localStorage.removeItem('fextok_auth');
      setIsSettingsModalOpen(false);
      showToast('تم إلغاء جلسات الحساب وتسجيل خروج هذا الجهاز.');
    } catch (error) {
      console.error('[Tok Fxe] Could not revoke account sessions:', error);
      showToast(error instanceof Error ? error.message : 'تعذر إلغاء الجلسات. لم يتم تسجيل خروجك.');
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
    if (!currentUser?.uid || !db || !creatorId || creatorId === currentUser.uid) {
      setAuthModalMode('login');
      setIsAuthModalOpen(true);
      showToast('سجّل الدخول لمتابعة الحسابات.');
      return;
    }

    const targetVideo = videos.find((video) => video.creator.id === creatorId);
    const targetCreator = targetVideo?.creator || selectedUserProfile;
    const displayName = targetCreator?.name || creatorId;

    try {
      const currentStatus = await getFollowStatus(currentUser.uid, creatorId);
      let nextStatus: 'none' | 'following' | 'requested' = currentStatus;

      if (currentStatus === 'following') {
        const result = await unfollowUser(currentUser.uid, creatorId);
        nextStatus = result.status;
      } else {
        const result = await followUser(currentUser.uid, creatorId);
        nextStatus = result.status;
      }

      const isNowFollowing = nextStatus === 'following';
      setVideos((previous) => previous.map((video) => {
        if (video.creator.id !== creatorId) return video;
        const wasFollowing = video.creator.isFollowed;
        const countDelta = isNowFollowing && !wasFollowing
          ? 1
          : !isNowFollowing && wasFollowing
            ? -1
            : 0;
        return {
          ...video,
          creator: {
            ...video.creator,
            isFollowed: isNowFollowing,
            followersCount: Math.max(0, video.creator.followersCount + countDelta),
            followStatus: nextStatus,
          },
        };
      }));

      setSelectedUserProfile((previous) => {
        if (!previous || previous.id !== creatorId) return previous;
        const wasFollowing = previous.isFollowed;
        const countDelta = isNowFollowing && !wasFollowing
          ? 1
          : !isNowFollowing && wasFollowing
            ? -1
            : 0;
        return {
          ...previous,
          isFollowed: isNowFollowing,
          followersCount: Math.max(0, previous.followersCount + countDelta),
          followStatus: nextStatus,
        };
      });

      setUserProfile((previous) => {
        const delta = isNowFollowing && currentStatus !== 'following'
          ? 1
          : !isNowFollowing && currentStatus === 'following'
            ? -1
            : 0;
        return { ...previous, followingCount: Math.max(0, previous.followingCount + delta) };
      });

      showToast(
        nextStatus === 'requested'
          ? `تم إرسال طلب المتابعة إلى @${targetCreator?.username || displayName} وينتظر الموافقة.`
          : isNowFollowing
            ? `أصبحت تتابع ${displayName}.`
            : `ألغيت متابعة ${displayName}.`
      );
    } catch (error) {
      console.error('[Tok Fxe] Follow update was not confirmed:', error);
      showToast('تعذر تحديث المتابعة على الخادم. لم يتم تغيير العدادات.');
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
      coverImage: creator.coverImage || '',
      bio: creator.bio || '',
      likesCount: creator.likesCount ?? 0,
      postsCount: creator.postsCount ?? videos.filter((video) => video.creator.id === creator.id).length,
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
    const req = followRequests.find((item) => item.id === requestId);
    if (!req) return;
    if (!currentUser?.uid || !db || !req.user.id) {
      showToast('سجّل الدخول لقبول طلبات المتابعة.');
      return;
    }

    try {
      await acceptFsFollowRequest(req.user.id, currentUser.uid);
      setFollowRequests((previous) => previous.filter((item) => item.id !== requestId));
      setUserProfile((previous) => ({
        ...previous,
        followersCount: previous.followersCount + 1,
      }));
      const newNotification: NotificationItem = {
        id: `notif-${Date.now()}`,
        type: 'follow',
        user: {
          id: req.user.id,
          name: req.user.name,
          username: req.user.username,
          avatar: req.user.avatar,
        },
        text: 'أصبح يتابعك الآن بعد قبول الطلب 🎉',
        time: 'الآن',
        isRead: false,
      };
      setNotifications((previous) => [newNotification, ...previous]);
      soundEffects.playFollow();
      showToast(`تم قبول طلب متابعة @${req.user.username} بنجاح ✅`);
    } catch (error) {
      console.warn('[Tok Fxe] Follow request acceptance was not confirmed:', error);
      showToast('تعذر قبول الطلب على الخادم. لم يتم تغيير قائمة المتابعين.');
    }
  };

  const rejectFollowRequest = async (requestId: string) => {
    const req = followRequests.find((item) => item.id === requestId);
    if (!req) return;
    if (!currentUser?.uid || !db || !req.user.id) {
      showToast('سجّل الدخول لإدارة طلبات المتابعة.');
      return;
    }

    try {
      await rejectFsFollowRequest(req.user.id, currentUser.uid);
      setFollowRequests((previous) => previous.filter((item) => item.id !== requestId));
      showToast(`تم رفض طلب متابعة @${req.user.username}`);
    } catch (error) {
      console.warn('[Tok Fxe] Follow request rejection was not confirmed:', error);
      showToast('تعذر رفض الطلب على الخادم. حاول مرة أخرى.');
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

  const downloadVideo = async (video: VideoItem): Promise<void> => {
    let downloadsAllowed = video.allowDownload !== false;

    if (downloadsAllowed && video.creator?.id && currentUser && db) {
      if (video.creator.id === currentUser.uid) {
        downloadsAllowed = userProfile.securitySettings.allowDownloadMyVideos !== false;
      } else {
        try {
          const ownerProfile = await getUserProfile(video.creator.id);
          if (ownerProfile?.allowDownloadMyVideos === false) {
            downloadsAllowed = false;
          }
        } catch (error) {
          console.warn('[Tok Fxe] Could not verify the video owner download preference:', error);
        }
      }
    }

    if (!downloadsAllowed) {
      showToast('صاحب هذا الفيديو منع تنزيله لحماية الخصوصية 🔒');
      return;
    }

    if (!video.videoUrl) {
      showToast('لا يوجد ملف فيديو قابل للتنزيل في هذا المنشور.');
      return;
    }

    const extension = video.videoUrl.split(/[?#]/, 1)[0].split('.').pop()?.toLowerCase();
    const safeExtension = extension && ['mp4', 'webm', 'mov'].includes(extension)
      ? extension
      : 'mp4';
    const a = document.createElement('a');
    a.href = video.videoUrl;
    a.download = `Tokfxe_${video.id}.${safeExtension}`;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    showToast('بدأ طلب تنزيل الفيديو إلى جهازك... 📥');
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
      musicAuthor: videoData.musicAuthor || userProfile.name,
      likesCount: 0,
      commentsCount: 0,
      sharesCount: 0,
      bookmarksCount: 0,
      viewsCount: 0,
      isLiked: false,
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
          musicAuthor: newVideo.musicAuthor,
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

  // Live comments and viewer metrics are server-backed; no local synthetic activity is generated.

  // Switch the physical camera and replace the camera track published to LiveKit.
  const switchLiveCamera = async (): Promise<void> => {
    const currentStream = userCameraStreamRef.current;
    const currentTrack = currentStream?.getVideoTracks()[0];

    if (!currentStream || !currentTrack) {
      showToast('لا توجد كاميرا فيديو نشطة لتبديلها.');
      return;
    }

    const currentFacing = currentTrack.getSettings().facingMode;
    const nextFacing: 'user' | 'environment' = currentFacing === 'environment' ? 'user' : 'environment';
    let replacementStream: MediaStream | null = null;

    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('MEDIA_DEVICES_UNAVAILABLE');
      }

      try {
        replacementStream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { exact: nextFacing },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });
      } catch {
        replacementStream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: nextFacing },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });
      }

      const replacementTrack = replacementStream.getVideoTracks()[0];
      if (!replacementTrack) throw new Error('NO_VIDEO_TRACK');

      const liveKitRoom = liveKitRoomRef.current;
      if (liveKitRoom) {
        const { Track } = await loadLiveKitClient();
        const cameraPublication = liveKitRoom.localParticipant.getTrackPublication(Track.Source.Camera);
        if (cameraPublication?.track) {
          await cameraPublication.track.replaceTrack(replacementTrack);
        } else {
          await liveKitRoom.localParticipant.publishTrack(replacementTrack, {
            source: Track.Source.Camera,
          });
        }
      }

      const nextStream = new MediaStream([
        ...currentStream.getAudioTracks(),
        replacementTrack,
      ]);

      currentTrack.stop();
      userCameraStreamRef.current = nextStream;
      setUserCameraStream(nextStream);
      setIsLiveCameraOff(false);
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
              : error instanceof Error
                ? error.message
                : 'تعذر تبديل الكاميرا. تحقق من أذونات الجهاز.';
      console.error('[Tok Fxe Live] Camera switch failed:', error);
      showToast(message);
    }
  };

  const toggleLiveMic = async (): Promise<void> => {
    const stream = userCameraStreamRef.current;
    const audioTracks = stream?.getAudioTracks() || [];
    if (audioTracks.length === 0) {
      showToast('لا يوجد ميكروفون نشط حالياً.');
      return;
    }
    const nextMuted = !isLiveMicMuted;
    audioTracks.forEach((t) => {
      t.enabled = !nextMuted;
    });
    const liveKitRoom = liveKitRoomRef.current;
    if (liveKitRoom) {
      const { Track } = await loadLiveKitClient();
      const micPub = liveKitRoom.localParticipant.getTrackPublication(Track.Source.Microphone);
      if (micPub) {
        if (nextMuted) await micPub.mute().catch(() => undefined);
        else await micPub.unmute().catch(() => undefined);
      }
    }
    setIsLiveMicMuted(nextMuted);
    showToast(nextMuted ? 'تم كتم الميكروفون 🔇' : 'تم تشغيل الميكروفون 🎙️');
  };

  const toggleLiveCamera = async (): Promise<void> => {
    const stream = userCameraStreamRef.current;
    const videoTracks = stream?.getVideoTracks() || [];
    if (videoTracks.length === 0) {
      showToast('لا توجد كاميرا نشطة حالياً.');
      return;
    }
    const nextOff = !isLiveCameraOff;
    videoTracks.forEach((t) => {
      t.enabled = !nextOff;
    });
    const liveKitRoom = liveKitRoomRef.current;
    if (liveKitRoom) {
      const { Track } = await loadLiveKitClient();
      const camPub = liveKitRoom.localParticipant.getTrackPublication(Track.Source.Camera);
      if (camPub) {
        if (nextOff) await camPub.mute().catch(() => undefined);
        else await camPub.unmute().catch(() => undefined);
      }
    }
    setIsLiveCameraOff(nextOff);
    showToast(nextOff ? 'تم إيقاف الكاميرا مؤقتاً' : 'تم تشغيل الكاميرا');
  };

  const toggleScreenShare = async (): Promise<void> => {
    const room = liveKitRoomRef.current;
    if (!room) return;
    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getDisplayMedia !== 'function') {
      showToast('مشاركة الشاشة غير مدعومة على هذا المتصفح أو الجهاز.');
      return;
    }
    if (!isBroadcastingRef.current) {
      showToast('مشاركة الشاشة متاحة للمضيف أثناء البث فقط.');
      return;
    }
    if (activeLiveRoom?.settings && !activeLiveRoom.settings.allowScreenShare) {
      showToast('مشاركة الشاشة معطّلة في إعدادات هذا البث.');
      return;
    }
    try {
      const nextState = !isScreenSharing;
      await room.localParticipant.setScreenShareEnabled(nextState, { audio: true });
      setIsScreenSharing(nextState);
      showToast(nextState ? 'بدأت مشاركة الشاشة مباشرة 🖥️' : 'تم إيقاف مشاركة الشاشة');
    } catch (err) {
      const name = err instanceof Error ? err.name : '';
      if (name !== 'NotAllowedError' && name !== 'AbortError') {
        showToast('تعذر تشغيل مشاركة الشاشة على هذا الجهاز.');
      }
      setIsScreenSharing(false);
    }
  };

  // Live Stream Methods
  const startBroadcasting = async (params: {
    title: string;
    category: string;
    coverUrl?: string;
    isPrivate?: boolean;
    type?: 'video' | 'audio';
    facingMode?: 'user' | 'environment';
    previewStream?: MediaStream | null;
    settings?: Partial<LiveStreamSettings>;
  }): Promise<boolean> => {
    if (!currentUser) {
      showToast('سجّل الدخول قبل بدء البث المباشر.');
      setIsAuthModalOpen(true);
      return false;
    }

    if (params.isPrivate) {
      showToast('البث الخاص غير متاح حالياً. اختر البث العام.');
      return false;
    }

    let stream: MediaStream | null = null;
    let reusedPreview = false;
    let room: Room | null = null;
    let createdStreamUid: string | null = null;

    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('المتصفح لا يدعم الوصول إلى الكاميرا والميكروفون.');
      }

      const preview = params.previewStream;
      const previewHasLiveVideo = preview && preview.getVideoTracks().some((t) => t.readyState === 'live');
      const previewHasLiveAudio = preview && preview.getAudioTracks().some((t) => t.readyState === 'live');

      if (preview && ((params.type === 'audio' && previewHasLiveAudio) || (previewHasLiveVideo && previewHasLiveAudio))) {
        stream = preview;
        reusedPreview = true;
      } else {
        stream = await navigator.mediaDevices.getUserMedia({
          video: params.type !== 'audio'
            ? {
                facingMode: { ideal: params.facingMode || 'user' },
                width: { ideal: 1280 },
                height: { ideal: 720 },
                frameRate: { ideal: 24, max: 30 },
              }
            : false,
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
      }

      if (params.type !== 'audio' && stream.getVideoTracks().length === 0) {
        throw new Error('لم يتم العثور على مسار فيديو من الكاميرا.');
      }
      if (stream.getAudioTracks().length === 0) {
        throw new Error('لم يتم العثور على مسار صوت من الميكروفون.');
      }

      const mergedSettings: LiveStreamSettings = {
        ...DEFAULT_LIVE_SETTINGS,
        ...(params.settings || {}),
      };

      const access = await createLiveStream(currentUser, {
        title: params.title.trim() || 'بث مباشر جديد على Tokfxe',
        category: params.category || 'سوالف ومواهب',
        coverUrl: params.coverUrl || '',
        isPrivate: false,
        settings: mergedSettings,
      });
      createdStreamUid = access.streamUid;

      const { Room: LiveKitRoom, Track } = await loadLiveKitClient();
      room = new LiveKitRoom({
        adaptiveStream: true,
        dynacast: true,
      });
      intentionalLiveDisconnectRef.current = false;
      await room.connect(access.serverUrl, access.token);

      await Promise.all(stream.getTracks().map((track) =>
        room!.localParticipant.publishTrack(track, {
          source: track.kind === 'video' ? Track.Source.Camera : Track.Source.Microphone,
        }),
      ));

      const newRoom: LiveStreamRoom = {
        id: access.streamUid,
        streamUid: access.streamUid,
        host: {
          id: currentUser.uid,
          name: userProfile.name,
          username: userProfile.username,
          avatar: userProfile.avatar || defaultPostPoster,
          isVerified: userProfile.isVerified,
          isFollowed: true,
          followersCount: userProfile.followersCount,
          isLive: true,
        },
        title: params.title.trim() || 'بث مباشر جديد على Tokfxe',
        coverUrl: params.coverUrl || userProfile.avatar || defaultPostPoster,
        category: params.category || 'سوالف ومواهب',
        type: params.type || 'video',
        viewersCount: 1,
        likesCount: 0,
        diamondsCount: 0,
        isCoHost: false,
        startedAt: 'الآن',
        isPrivate: false,
        settings: access.settings || mergedSettings,
      };

      peakViewersRef.current = 1;
      activeStreamUidRef.current = access.streamUid;
      userCameraStreamRef.current = stream;
      setLiveKitRoom(room);
      setUserCameraStream(stream);
      setLiveRooms((previous) => [newRoom, ...previous.filter((item) => item.id !== newRoom.id)]);
      setActiveLiveRoom(newRoom);
      setActiveLiveComments([]);
      setPinnedLiveComment(null);
      setActiveLivePoll(null);
      setLiveGuests([]);
      setIsBroadcasting(true);
      isBroadcastingRef.current = true;
      setIsLiveMicMuted(false);
      setIsLiveCameraOff(false);
      setIsScreenSharing(false);
      setBroadcastStartTime(Date.now());
      setUserProfile((previous) => ({ ...previous, isLive: true }));
      setIsSetupLiveModalOpen(false);
      await attachLiveKitListeners(room, access.streamUid, true);
      showToast('تم الاتصال بـ LiveKit ونشر الكاميرا والصوت. أنت الآن على الهواء! 🔴');
      return true;
    } catch (error) {
      if (room) {
        intentionalLiveDisconnectRef.current = true;
        await room.disconnect().catch(() => undefined);
      }
      if (createdStreamUid) {
        try {
          await closeLiveStream(currentUser, createdStreamUid);
        } catch (cleanupError) {
          console.warn('[Tok Fxe Live] Failed to clean up a partially started stream:', cleanupError);
        }
      }
      if (!reusedPreview) {
        stream?.getTracks().forEach((track) => track.stop());
      }

      const name = error instanceof Error ? error.name : '';
      const message =
        name === 'NotAllowedError'
          ? 'تعذر بدء البث: اسمح باستخدام الكاميرا والميكروفون من إعدادات المتصفح.'
          : name === 'NotFoundError'
            ? 'تعذر بدء البث: لم يتم العثور على الكاميرا أو الميكروفون.'
            : name === 'NotReadableError'
              ? 'تعذر بدء البث: الكاميرا أو الميكروفون مستخدم من تطبيق آخر.'
              : error instanceof Error
                ? error.message
                : 'تعذر بدء البث المباشر. تحقق من اتصال LiveKit ثم أعد المحاولة.';
      console.error('[Tok Fxe Live] Broadcast startup failed:', error);
      showToast(message);
      return false;
    }
  };

  const endBroadcasting = () => {
    const now = Date.now();
    const durationMs = broadcastStartTime ? now - broadcastStartTime : 0;
    const minutes = Math.floor(durationMs / 60000);
    const seconds = Math.floor((durationMs % 60000) / 1000);
    const durationStr = `${minutes}:${seconds < 10 ? '0' : ''}${seconds}`;

    setHasEndedStream(false);
    setLastStreamReplay(null);
    setLastStreamSummary({
      title: activeLiveRoom?.title || 'بث مباشر',
      duration: durationStr,
      peakViewers: Math.max(peakViewersRef.current, activeLiveRoom ? activeLiveRoom.viewersCount : 1),
      likes: activeLiveRoom ? activeLiveRoom.likesCount : 0,
      diamonds: activeLiveRoom ? activeLiveRoom.diamondsCount : 0,
    });

    setIsEndStreamModalOpen(true);
  };

  const confirmEndStreamAndSave = async (saveReplay: boolean): Promise<void> => {
    let serverClosed = true;
    let replayStatus: string | null = null;
    let replayData: {
      status: 'disabled' | 'starting' | 'active' | 'stopping' | 'completed' | 'failed';
      available: boolean;
      playbackUrl: string | null;
      playbackUrlExpiresAt: string | null;
    } | null = null;
    const streamUid = activeLiveRoom?.streamUid;
    const currentRoom = liveKitRoomRef.current;

    if (streamUid && currentUser) {
      try {
        await closeLiveStream(currentUser, streamUid);
      } catch (error) {
        serverClosed = false;
        console.error('[Tok Fxe Live] Server could not confirm stream shutdown:', error);
      }
      if (serverClosed && saveReplay) {
        try {
          replayData = await fetchLiveReplayStatus(currentUser, streamUid);
          replayStatus = replayData.status;
          setLastStreamReplay(replayData);
        } catch (error) {
          console.warn('[Tok Fxe Live] Could not verify replay status yet:', error);
        }
      }
    }

    intentionalLiveDisconnectRef.current = true;
    await stopAllLiveLocalMedia(currentRoom);

    if (currentRoom) {
      await currentRoom.disconnect().catch((error) => {
        console.warn('[Tok Fxe Live] LiveKit disconnect warning:', error);
      });
    }

    if (activeLiveRoom) {
      setLiveRooms((previous) => previous.filter((item) => item.id !== activeLiveRoom.id));
    }

    resetLiveSessionState();
    setHasEndedStream(true);
    setIsEndStreamModalOpen(true);

    // Poll briefly in the background so the post-stream modal can reveal the
    // signed playback URL as soon as LiveKit confirms the MP4 is complete.
    if (
      serverClosed &&
      saveReplay &&
      streamUid &&
      currentUser &&
      replayData &&
      ['starting', 'active', 'stopping'].includes(replayData.status)
    ) {
      void (async () => {
        for (let attempt = 0; attempt < 20; attempt += 1) {
          await new Promise((resolve) => window.setTimeout(resolve, 1500));
          try {
            const updatedReplay = await fetchLiveReplayStatus(currentUser, streamUid);
            setLastStreamReplay(updatedReplay);
            if (
              updatedReplay.available ||
              updatedReplay.status === 'failed' ||
              updatedReplay.status === 'disabled'
            ) break;
          } catch (error) {
            console.warn('[Tok Fxe Live] Replay status polling failed:', error);
          }
        }
      })();
    }

    if (!serverClosed) {
      showToast('انتهى البث محلياً، لكن تعذر تأكيد إغلاقه أو حالة الإعادة على الخادم.');
    } else if (saveReplay && replayStatus === 'completed') {
      showToast('تم إنهاء البث وحفظ الإعادة بنجاح.');
    } else if (saveReplay && ['starting', 'active', 'stopping'].includes(replayStatus || '')) {
      showToast('تم إنهاء البث. ما زالت الإعادة قيد المعالجة؛ تحقق من حالتها لاحقاً.');
    } else if (saveReplay && replayStatus === 'failed') {
      showToast('تم إنهاء البث، لكن تعذّر إكمال تسجيل الإعادة.');
    } else if (saveReplay && replayStatus === 'disabled') {
      showToast('تم إنهاء البث. تسجيل الإعادة غير مفعّل حالياً على الخادم.');
    } else if (saveReplay && !replayStatus) {
      showToast('تم إنهاء البث، لكن تعذّر التحقق من حالة الإعادة حالياً.');
    } else {
      showToast('تم إنهاء البث المباشر وإغلاق غرفة LiveKit وإيقاف الكاميرا والميكروفون.');
    }
  };

  const joinLiveRoom = async (roomId: string): Promise<void> => {
    if (!currentUser) {
      showToast('سجّل الدخول لمشاهدة البث المباشر.');
      setIsAuthModalOpen(true);
      return;
    }

    let selectedRoom = liveRooms.find((item) => item.id === roomId || item.streamUid === roomId);
    if (!selectedRoom) {
      try {
        const snapshot = await fetchLiveStreamState(currentUser, roomId);
        if (snapshot.stream.status === 'live') {
          selectedRoom = {
            id: snapshot.stream.streamUid,
            streamUid: snapshot.stream.streamUid,
            host: {
              id: snapshot.stream.hostUid,
              name: snapshot.stream.hostDisplayName || snapshot.stream.hostUsername,
              username: snapshot.stream.hostUsername,
              avatar: snapshot.stream.hostPhotoUrl || defaultPostPoster,
              isVerified: false,
              isFollowed: false,
              followersCount: 0,
              isLive: true,
            },
            title: snapshot.stream.title,
            coverUrl: snapshot.stream.coverUrl || snapshot.stream.hostPhotoUrl || defaultPostPoster,
            category: snapshot.stream.category,
            type: 'video',
            viewersCount: snapshot.stream.viewersCount,
            likesCount: snapshot.stream.likesCount,
            diamondsCount: snapshot.stream.diamondsCount,
            isCoHost: false,
            startedAt: 'مباشر الآن',
            isPrivate: false,
            settings: snapshot.stream.settings,
          };
        }
      } catch {
        selectedRoom = undefined;
      }
    }

    if (!selectedRoom?.streamUid) {
      showToast('هذا البث غير متاح أو انتهى. حدّث قائمة البثوث.');
      return;
    }

    let room: Room | null = null;
    try {
      const access = await getLiveStreamAccess(currentUser, selectedRoom.streamUid);
      const { Room: LiveKitRoom, Track } = await loadLiveKitClient();
      room = new LiveKitRoom({
        adaptiveStream: true,
        dynacast: true,
      });
      intentionalLiveDisconnectRef.current = false;
      await room.connect(access.serverUrl, access.token);

      const isHostAccess = access.role === 'host';
      activeStreamUidRef.current = selectedRoom.streamUid;
      setLiveKitRoom(room);
      setActiveLiveRoom(selectedRoom);
      setIsBroadcasting(isHostAccess);
      isBroadcastingRef.current = isHostAccess;
      setActiveLiveComments([]);
      setPinnedLiveComment(null);
      setActiveLivePoll(null);
      setLiveGuests([]);
      await attachLiveKitListeners(room, selectedRoom.streamUid, isHostAccess);

      if (access.role === 'guest') {
        try {
          const guestStream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: { ideal: 'user' }, width: { ideal: 640 }, height: { ideal: 480 } },
            audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
          });
          userCameraStreamRef.current = guestStream;
          setUserCameraStream(guestStream);
          await Promise.all(
            guestStream.getTracks().map((track) =>
              room!.localParticipant.publishTrack(track, {
                source: track.kind === 'video' ? Track.Source.Camera : Track.Source.Microphone,
              }),
            ),
          );
        } catch (err) {
          console.warn('[Tok Fxe Live] Guest startup media error:', err);
        }
      }
    } catch (error) {
      if (room) {
        intentionalLiveDisconnectRef.current = true;
        await room.disconnect().catch(() => undefined);
      }
      console.error('[Tok Fxe Live] Failed to join stream:', error);
      showToast(error instanceof Error ? error.message : 'تعذر الانضمام إلى البث المباشر.');
    }
  };

  // Support shared live links (?live=<streamUid>) once user is authenticated
  useEffect(() => {
    if (!isAuthReady || !currentUser || activeLiveRoom) return;
    const params = new URLSearchParams(window.location.search);
    const liveParam = params.get('live')?.trim();
    if (!liveParam || deepLinkedLiveRef.current === liveParam) return;
    deepLinkedLiveRef.current = liveParam;
    void joinLiveRoom(liveParam);
  }, [isAuthReady, currentUser?.uid]);

  const leaveLiveRoom = async (): Promise<void> => {
    if (isBroadcastingRef.current) {
      endBroadcasting();
      return;
    }

    const currentRoom = liveKitRoomRef.current;
    intentionalLiveDisconnectRef.current = true;
    await stopAllLiveLocalMedia(currentRoom);

    if (currentRoom) {
      await currentRoom.disconnect().catch((error) => {
        console.warn('[Tok Fxe Live] Viewer disconnect warning:', error);
      });
    }
    resetLiveSessionState();
  };

  const sendLiveComment = async (text: string): Promise<void> => {
    const cleanText = text.trim();
    if (!cleanText || !activeLiveRoom?.streamUid || !currentUser) return;
    const streamUid = activeLiveRoom.streamUid;
    const tempId = `local-${Date.now()}`;
    const optimistic: LiveComment = {
      id: tempId,
      userId: currentUser.uid,
      userName: userProfile.name,
      userAvatar: userProfile.avatar || defaultPostPoster,
      text: cleanText,
      isHost: activeLiveRoom.host.id === currentUser.uid,
      timestamp: 'الآن',
    };

    setActiveLiveComments((previous) => [...previous, optimistic]);
    soundEffects.playCommentSent();

    try {
      const saved = await createLiveComment(currentUser, streamUid, cleanText);
      const mapped = mapLiveCommentRecord(saved);
      setActiveLiveComments((previous) => {
        if (previous.some((c) => c.id === mapped.id)) {
          return previous.filter((c) => c.id !== tempId);
        }
        return previous.map((c) => (c.id === tempId ? mapped : c));
      });
    } catch (error) {
      setActiveLiveComments((previous) => previous.filter((c) => c.id !== tempId));
      console.warn('[Tok Fxe Live] Comment could not be saved:', error);
      showToast(error instanceof Error ? error.message : 'تعذر حفظ التعليق على الخادم.');
    }
  };

  const sendLiveGift = async (giftId: string, receiverUid?: string): Promise<void> => {
    const gift = GIFTS_CATALOG.find((item) => item.id === giftId);
    if (!gift || !activeLiveRoom) return;

    if (!currentUser) {
      showToast('سجّل الدخول لإرسال الهدايا من رصيد آمن.');
      return;
    }
    if (activeLiveRoom.settings && !activeLiveRoom.settings.allowGifts) {
      showToast('المضيف أوقف الهدايا في هذا البث حالياً.');
      return;
    }
    const targetReceiverUid = receiverUid || activeLiveRoom.host.id;
    if (targetReceiverUid === currentUser.uid) {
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
      const actionSignature = `${currentUser.uid}:send:${giftId}:${targetReceiverUid}:${activeLiveRoom.streamUid}`;
      const idempotencyKey = pendingWalletActionKeysRef.current.get(actionSignature) ?? crypto.randomUUID();
      pendingWalletActionKeysRef.current.set(actionSignature, idempotencyKey);
      const result = await sendWalletGift(
        currentUser,
        giftId,
        targetReceiverUid,
        1,
        activeLiveRoom.streamUid,
        idempotencyKey,
      );
      await refreshWallet();
      pendingWalletActionKeysRef.current.delete(actionSignature);

      if (result.streamDiamondsCount !== undefined) {
        setActiveLiveRoom((prev) =>
          prev ? { ...prev, diamondsCount: result.streamDiamondsCount! } : null,
        );
      }
      showGiftBannerNotification(gift, userProfile.name, userProfile.avatar, 1);
      soundEffects.playLikePop();
      setIsGiftDrawerOpen(false);
      showToast(`تم إرسال ${gift.nameAr} وتأكيدها من الخادم.`);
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
    if (!activeLiveRoom?.streamUid || !currentUser) return;
    const streamUid = activeLiveRoom.streamUid;
    soundEffects.playLikePop();
    setActiveLiveRoom((prev) => (prev ? { ...prev, likesCount: prev.likesCount + 1 } : null));

    const batch = pendingLikeBatchRef.current;
    if (batch.streamUid !== streamUid) {
      batch.streamUid = streamUid;
      batch.count = 0;
    }
    batch.count = Math.min(10, batch.count + 1);
    if (batch.timer) window.clearTimeout(batch.timer);
    batch.timer = window.setTimeout(() => {
      const countToSend = Math.max(1, pendingLikeBatchRef.current.count);
      pendingLikeBatchRef.current.count = 0;
      pendingLikeBatchRef.current.timer = null;
      void sendLiveStreamLike(currentUser, streamUid, countToSend)
        .then((likesCount) => {
          setActiveLiveRoom((prev) =>
            prev && prev.streamUid === streamUid
              ? { ...prev, likesCount: Math.max(prev.likesCount, likesCount) }
              : prev,
          );
        })
        .catch(() => undefined);
    }, 450);
  };

  const pinCommentInLive = async (commentId: string): Promise<void> => {
    if (!currentUser || !activeLiveRoom?.streamUid) return;
    if (commentId.startsWith('local-')) {
      showToast('انتظر لحظة حتى يُحفظ التعليق على الخادم.');
      return;
    }
    try {
      const pinned = await pinLiveComment(currentUser, activeLiveRoom.streamUid, commentId);
      const mapped = pinned ? mapLiveCommentRecord(pinned) : null;
      setPinnedLiveComment(mapped);
      setActiveLiveComments((prev) =>
        prev.map((c) => ({ ...c, isPinned: mapped ? c.id === mapped.id : false })),
      );
      showToast(mapped ? 'تم تثبيت التعليق أعلى البث 📌' : 'تم إلغاء تثبيت التعليق');
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'تعذر تحديث تثبيت التعليق.');
    }
  };

  const createPollInLive = async (input: {
    question: string;
    options: string[];
    durationSeconds?: number;
  }): Promise<boolean> => {
    if (!currentUser || !activeLiveRoom?.streamUid) return false;
    const streamUid = activeLiveRoom.streamUid;
    liveStateMutationVersionRef.current += 1;
    try {
      const operation = livePollMutationQueueRef.current.then(() =>
        createLivePoll(currentUser, streamUid, input),
      );
      livePollMutationQueueRef.current = operation.then(() => undefined, () => undefined);
      const poll = await operation;
      if (activeStreamUidRef.current === streamUid) {
        liveStateMutationVersionRef.current += 1;
        setActiveLivePoll(poll);
      }
      showToast('تم إطلاق التصويت المباشر للمشاهدين 📊');
      return true;
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'تعذر إنشاء التصويت.');
      return false;
    }
  };

  const voteInLivePoll = async (pollUid: string, optionId: string): Promise<void> => {
    if (!currentUser || !activeLiveRoom?.streamUid) return;
    const streamUid = activeLiveRoom.streamUid;
    liveStateMutationVersionRef.current += 1;
    try {
      const operation = livePollMutationQueueRef.current.then(() =>
        voteLivePoll(currentUser, streamUid, pollUid, optionId),
      );
      livePollMutationQueueRef.current = operation.then(() => undefined, () => undefined);
      const poll = await operation;
      if (activeStreamUidRef.current === streamUid) {
        liveStateMutationVersionRef.current += 1;
        setActiveLivePoll(poll);
      }
      soundEffects.playLikePop();
      showToast('تم تسجيل صوتك بنجاح ✅');
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'تعذر تسجيل صوتك.');
    }
  };

  const closePollInLive = async (pollUid: string): Promise<void> => {
    if (!currentUser || !activeLiveRoom?.streamUid) return;
    const streamUid = activeLiveRoom.streamUid;
    liveStateMutationVersionRef.current += 1;
    try {
      const operation = livePollMutationQueueRef.current.then(() =>
        closeLivePoll(currentUser, streamUid, pollUid),
      );
      livePollMutationQueueRef.current = operation.then(() => undefined, () => undefined);
      const poll = await operation;
      if (activeStreamUidRef.current === streamUid) {
        liveStateMutationVersionRef.current += 1;
        setActiveLivePoll(poll);
      }
      showToast('تم إغلاق التصويت وإعلان النتيجة النهائية');
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'تعذر إغلاق التصويت.');
    }
  };

  const requestGuestSlot = async (): Promise<void> => {
    if (!currentUser || !activeLiveRoom?.streamUid) return;
    try {
      const guests = await requestToJoinLiveAsGuest(currentUser, activeLiveRoom.streamUid);
      setLiveGuests(guests);
      showToast('تم إرسال طلب الانضمام كضيف إلى المضيف 🎙️');
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'تعذر إرسال طلب الضيف.');
    }
  };

  const inviteGuestSlot = async (targetUid: string): Promise<void> => {
    if (!currentUser || !activeLiveRoom?.streamUid) return;
    try {
      const guests = await inviteUserToLiveAsGuest(currentUser, activeLiveRoom.streamUid, targetUid);
      setLiveGuests(guests);
      setIsInviteGuestDrawerOpen(false);
      showToast('تم إرسال دعوة الانضمام كضيف بنجاح.');
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'تعذر إرسال الدعوة.');
    }
  };

  const acceptGuestSlot = async (targetUid: string): Promise<void> => {
    if (!currentUser || !activeLiveRoom?.streamUid) return;
    try {
      const guests = await acceptLiveGuest(currentUser, activeLiveRoom.streamUid, targetUid);
      setLiveGuests(guests);
      syncCoHostFromGuests(guests);
      showToast('تم قبول الضيف وتفعيل صلاحية البث له في LiveKit ✅');
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'تعذر قبول الضيف.');
    }
  };

  const removeGuestSlot = async (targetUid: string): Promise<void> => {
    if (!currentUser || !activeLiveRoom?.streamUid) return;
    try {
      const guests = await removeLiveGuest(currentUser, activeLiveRoom.streamUid, targetUid);
      setLiveGuests(guests);
      syncCoHostFromGuests(guests);
      if (targetUid === currentUser.uid) {
        await stopAllLiveLocalMedia(liveKitRoomRef.current);
      }
      showToast('تمت إزالة الضيف وسحب صلاحية البث.');
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'تعذر إزالة الضيف.');
    }
  };

  const banUserInLive = async (targetUid: string, reason?: string): Promise<void> => {
    if (!currentUser || !activeLiveRoom?.streamUid) return;
    try {
      await banUserFromLiveStream(currentUser, activeLiveRoom.streamUid, targetUid, reason);
      setLiveGuests((prev) => prev.filter((g) => g.uid !== targetUid));
      setActiveLiveComments((prev) => prev.filter((c) => c.userId !== targetUid));
      showToast('تم حظر المستخدم وإبعاده من غرفة البث 🚫');
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'تعذر حظر المستخدم.');
    }
  };

  const reportTargetInLive = async (input: {
    targetUid?: string;
    commentId?: number;
    reason: string;
    details?: string;
  }): Promise<boolean> => {
    if (!currentUser || !activeLiveRoom?.streamUid) return false;
    try {
      await reportLiveStreamTarget(currentUser, activeLiveRoom.streamUid, input);
      showToast('تم إرسال البلاغ وحفظه في سجل الإشراف.');
      return true;
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'تعذر إرسال البلاغ.');
      return false;
    }
  };

  const updateLiveSettingsInRoom = async (settings: Partial<LiveStreamSettings>): Promise<void> => {
    if (!currentUser || !activeLiveRoom?.streamUid) return;
    const streamUid = activeLiveRoom.streamUid;
    liveStateMutationVersionRef.current += 1;
    try {
      const operation = liveSettingsUpdateQueueRef.current.then(() =>
        updateLiveStreamSettings(currentUser, streamUid, settings),
      );
      liveSettingsUpdateQueueRef.current = operation.then(() => undefined, () => undefined);
      const updated = await operation;
      if (activeStreamUidRef.current === streamUid) {
        liveStateMutationVersionRef.current += 1;
        setActiveLiveRoom((prev) =>
          prev && prev.streamUid === streamUid ? { ...prev, settings: updated } : prev,
        );
      }
      showToast('تم تحديث إعدادات البث المباشر ✅');
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'تعذر تحديث إعدادات البث.');
    }
  };

  const inviteCoHost = (creator: Creator) => {
    if (!creator?.id) return;
    void inviteGuestSlot(creator.id);
  };

  const endCoHost = () => {
    const accepted = liveGuests.find((g) => g.status === 'accepted');
    if (accepted) {
      void removeGuestSlot(accepted.uid);
    } else if (activeLiveRoom?.coHost?.id) {
      void removeGuestSlot(activeLiveRoom.coHost.id);
    }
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

    let recipientProfile: Awaited<ReturnType<typeof getUserProfile>> = null;
    try {
      recipientProfile = await getUserProfile(partner.id);
    } catch (error) {
      console.warn('[Tok Fxe] Could not load call recipient privacy settings:', error);
    }
    if (!recipientProfile) {
      showToast('تعذر التحقق من إعدادات خصوصية المستلم. لم تبدأ المكالمة.');
      return;
    }

    const recipientCallPolicy = recipientProfile.whoCanCall ?? 'friends';
    if (recipientCallPolicy === 'no_one') {
      showToast('هذا العضو لا يستقبل المكالمات حالياً.');
      return;
    }
    if (recipientCallPolicy === 'friends') {
      try {
        const [outgoingStatus, incomingStatus] = await Promise.all([
          getFollowStatus(currentUser.uid, partner.id),
          getFollowStatus(partner.id, currentUser.uid),
        ]);
        if (outgoingStatus !== 'following' || incomingStatus !== 'following') {
          showToast('يمكن الاتصال بهذا العضو من الأصدقاء المتبادلين فقط.');
          return;
        }
      } catch (error) {
        console.warn('[Tok Fxe] Could not verify mutual follow for call:', error);
        showToast('تعذر التحقق من صلة المتابعة. لم تبدأ المكالمة.');
        return;
      }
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
      const actionSignature = `${currentUser.uid}:purchase:${giftId}:1`;
      const idempotencyKey = pendingWalletActionKeysRef.current.get(actionSignature) ?? crypto.randomUUID();
      pendingWalletActionKeysRef.current.set(actionSignature, idempotencyKey);
      const result = await purchaseWalletGift(currentUser, giftId, 1, idempotencyKey);
      if (result.coinBalance !== undefined) setWalletBalance(result.coinBalance);
      await refreshWallet();
      pendingWalletActionKeysRef.current.delete(actionSignature);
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
      const partnerProfile = await getUserProfile(partner.id);
      if (!partnerProfile) {
        showToast('هذا الحساب غير موجود أو لم يعد متاحاً.');
        return false;
      }

      const messagePolicy = partnerProfile.whoCanMessage ?? 'everyone';
      if (messagePolicy === 'no_one') {
        showToast('هذا العضو لا يستقبل الرسائل الخاصة.');
        return false;
      }
      if (messagePolicy === 'friends') {
        const [outgoingStatus, incomingStatus] = await Promise.all([
          getFollowStatus(currentUser.uid, partner.id),
          getFollowStatus(partner.id, currentUser.uid),
        ]);
        if (outgoingStatus !== 'following' || incomingStatus !== 'following') {
          showToast('يمكن مراسلة هذا العضو من الأصدقاء المتبادلين فقط.');
          return false;
        }
      }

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

  const submitReport = async (reason: string, details?: string): Promise<boolean> => {
    if (!reportTarget) return false;
    if (!currentUser?.uid || !db) {
      showToast('سجّل الدخول لإرسال بلاغ إلى فريق الإشراف.');
      return false;
    }

    try {
      await createContentReport({
        targetType: reportTarget.type,
        targetId: reportTarget.id,
        reporterUid: currentUser.uid,
        reporterName: userProfile.name,
        reason,
        details,
      });
      setIsReportModalOpen(false);
      setReportTarget(null);
      showToast('تم إرسال البلاغ إلى فريق الإشراف بنجاح.');
      return true;
    } catch (error) {
      console.warn('[Tok Fxe] Could not submit content report:', error);
      showToast('تعذر إرسال البلاغ إلى الخادم. لم يتم حفظه.');
      return false;
    }
  };

  const resolveReport = async (
    reportId: string,
    action: 'delete_content' | 'ban_user' | 'dismiss'
  ): Promise<void> => {
    if (!currentUser?.uid || !userProfile.isAdmin) {
      showToast('مراجعة البلاغات متاحة للإدارة فقط.');
      return;
    }
    if (action !== 'dismiss') {
      showToast('الحذف الإداري والحظر النهائي يحتاجان إلى خدمة خادم مستقلة. لم يتم تنفيذ الإجراء.');
      return;
    }

    try {
      await markContentReportReviewed(reportId, currentUser.uid);
      showToast('تم تسجيل البلاغ كمُراجع. لم يتم حذف محتوى أو حظر حساب.');
    } catch (error) {
      console.warn('[Tok Fxe] Could not mark report as reviewed:', error);
      showToast('تعذر تحديث حالة البلاغ على الخادم.');
    }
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

  const markNotificationAsRead = async (id: string): Promise<void> => {
    const notification = notifications.find((item) => item.id === id);
    if (!notification || notification.isRead) return;

    if (id.startsWith('gift-remote-')) {
      try {
        await markGiftNotificationAsRead(id);
      } catch (error) {
        console.warn('[Tok Fxe] Notification read state was not saved:', error);
        showToast('تعذر حفظ حالة الإشعار. تحقق من الاتصال وحاول مرة أخرى.');
        return;
      }
    }

    setNotifications((previous) =>
      previous.map((item) => (item.id === id ? { ...item, isRead: true } : item)),
    );
  };

  const updateProfile = async (profile: Partial<UserProfile>): Promise<boolean> => {
    if (profile.username !== undefined && profile.username.trim() !== userProfile.username) {
      showToast('تغيير اسم المستخدم يحتاج إلى حجز آمن وفحص التوفر؛ لم يتم تغيير الاسم.');
      return false;
    }
    const updated: UserProfile = { ...userProfile, ...profile };

    if (!currentUser || !db) {
      showToast('سجّل الدخول للتمكن من حفظ إعدادات الملف الشخصي.');
      return false;
    }

    try {
      await updateFirestoreUserProfile(currentUser.uid, {
        displayName: updated.name,
        bio: updated.bio,
        photoURL: updated.avatar,
        coverImage: updated.coverImage,
        website: updated.website,
        isPrivate: updated.securitySettings.isPrivateAccount,
        notificationSettings: updated.notificationSettings,
        allowDownloadMyVideos: updated.securitySettings.allowDownloadMyVideos,
        whoCanComment: updated.securitySettings.whoCanComment,
        whoCanMessage: updated.securitySettings.whoCanMessage,
        whoCanCall: updated.securitySettings.whoCanCall,
      });
      let backendSynced = true;
      try {
        await syncUserProfileWithBackend(currentUser.uid);
      } catch (syncError) {
        backendSynced = false;
        console.warn('[Tok Fxe] Profile saved in Firestore; PostgreSQL sync is pending:', syncError);
      }
      setUserProfile(updated);
      showToast(backendSynced
        ? 'تم حفظ إعدادات الملف الشخصي ومزامنتها بنجاح.'
        : 'تم حفظ الملف الشخصي. مزامنة الخادم ستُعاد عند الاتصال.');
      return true;
    } catch (error) {
      console.warn('[Tok Fxe] Firestore updateProfile warning:', error);
      showToast('لم يتم حفظ الإعدادات على الخادم. بقيت القيم السابقة دون تغيير.');
      return false;
    }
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
        selectedSound,
        setSelectedSound,
        liveRooms,
        activeLiveRoom,
        isBroadcasting,
        isSetupLiveModalOpen,
        setIsSetupLiveModalOpen,
        isEndStreamModalOpen,
        setIsEndStreamModalOpen,
        hasEndedStream,
        lastStreamReplay,
        isGiftDrawerOpen,
        setIsGiftDrawerOpen,
        isInviteGuestDrawerOpen,
        setIsInviteGuestDrawerOpen,
        activeLiveComments,
        pinnedLiveComment,
        activeLivePoll,
        liveGuests,
        liveViewers,
        liveConnectionState,
        isScreenSharing,
        isLiveMicMuted,
        isLiveCameraOff,
        activeGiftBanner,
        userCameraStream,
        liveKitRoom,
        lastStreamSummary,
        startBroadcasting,
        switchLiveCamera,
        toggleLiveMic,
        toggleLiveCamera,
        toggleScreenShare,
        endBroadcasting,
        confirmEndStreamAndSave,
        joinLiveRoom,
        leaveLiveRoom,
        sendLiveComment,
        sendLiveGift,
        sendLiveHeart,
        pinCommentInLive,
        createPollInLive,
        voteInLivePoll,
        closePollInLive,
        requestGuestSlot,
        inviteGuestSlot,
        acceptGuestSlot,
        removeGuestSlot,
        banUserInLive,
        reportTargetInLive,
        updateLiveSettingsInRoom,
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
        logoutAllDevices,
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
