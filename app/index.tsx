// app/index.tsx — MEET
import React, { useState, useCallback, useEffect, useRef, useMemo } from 'react';
import {
  StyleSheet,
  Text,
  View,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  Modal,
  TextInput,
  KeyboardAvoidingView,
  Platform,
  SafeAreaView,
  StatusBar,
  ScrollView,
  Alert,
  Image,
  Linking,
  Share,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { useRouter, useFocusEffect } from 'expo-router';
import { API_BASE_URL } from '../lib/api';
import AuthModal, {
  CATEGORY_CONFIG,
  ObjectiveCategory,
  AccountType,
  AuthSession,
} from '../components/AuthModal';

const SESSION_STORAGE_KEY = '@new_relation_user_session';
const SEARCH_DEBOUNCE_MS = 350;

const PROFILES_PAGE_SIZE = 15;
const ANNOUNCEMENTS_PAGE_SIZE = 10;
const ANNOUNCEMENT_INTERVAL = 3;

interface PublicProfile {
  id: string;
  slug: string | null;
  full_name: string;
  account_type: AccountType;
  objective_category: ObjectiveCategory | null;
  objective_description: string | null;
  is_verified: boolean;
  is_online: boolean;
  last_seen_at: string | null;
  avatar_url: string | null;
  created_at: string;
  stars_avg: number;
  stars_count: number;
  stars_sum: number;
  views_count: number;
  comments_count: number;
  my_star: number | null;
}

interface AnnouncementItem {
  id: string;
  profile_id: string;
  profile_full_name?: string | null;
  profile_slug?: string | null;
  profile_avatar_url?: string | null;
  profile_is_verified?: boolean;
  profile_language?: string | null;
  title: string;
  content: string;
  image_urls: string[];
  video_urls: string[];
  link_url: string | null;
  link_title: string | null;
  likes_count: number;
  comments_count: number;
  liked_by_me: boolean;
  created_at: string;
  updated_at: string;
}

interface InteractionUser {
  id: string;
  full_name: string;
  is_verified: boolean;
  account_type: AccountType;
  language?: string;
}

interface ProfileStarItem {
  id: string;
  author_id?: string;
  full_name?: string;
  stars: number;
  created_at: string;
  updated_at: string;
  user: InteractionUser | null;
}

interface ProfileReplyItem {
  id: string;
  comment_id: string;
  author_id?: string;
  full_name?: string;
  content: string;
  created_at: string;
  updated_at: string;
  user: InteractionUser | null;
}

interface ProfileCommentItem {
  id: string;
  author_id?: string;
  full_name?: string;
  content: string;
  created_at: string;
  user: InteractionUser | null;
  replies: ProfileReplyItem[];
}

interface AnnouncementLikeItem {
  id: string;
  announcement_id: string;
  author_id: string;
  full_name: string;
  created_at: string;
  user: InteractionUser | null;
}

interface AnnouncementReplyItem {
  id: string;
  comment_id: string;
  author_id?: string;
  full_name?: string;
  content: string;
  created_at: string;
  updated_at: string;
  user: InteractionUser | null;
}

interface AnnouncementCommentItem {
  id: string;
  announcement_id?: string;
  author_id?: string;
  full_name?: string;
  content: string;
  created_at: string;
  user: InteractionUser | null;
  replies: AnnouncementReplyItem[];
}

type FeedEntry =
  | { type: 'profile'; key: string; data: PublicProfile }
  | { type: 'announcement'; key: string; data: AnnouncementItem };

const URL_SPLIT_REGEX = /(https?:\/\/[^\s]+|www\.[^\s]+)/gi;
const URL_TEST_REGEX = /^(https?:\/\/|www\.)/i;

function RenderVerifiedLinksText({
  text,
  isAuthorVerified,
  textStyle,
  numberOfLines,
}: {
  text: string;
  isAuthorVerified: boolean;
  textStyle: any;
  numberOfLines?: number;
}) {
  if (!isAuthorVerified) {
    return (
      <Text style={textStyle} numberOfLines={numberOfLines}>
        {text}
      </Text>
    );
  }

  const parts = text.split(URL_SPLIT_REGEX);

  return (
    <Text style={textStyle} numberOfLines={numberOfLines}>
      {parts.map((part, index) => {
        if (URL_TEST_REGEX.test(part)) {
          const href = part.startsWith('http') ? part : `https://${part}`;
          return (
            <Text
              key={`link-${index}`}
              style={styles.verifiedLink}
              onPress={() => Linking.openURL(href).catch(() => {})}
            >
              {part}
            </Text>
          );
        }
        return <Text key={`txt-${index}`}>{part}</Text>;
      })}
    </Text>
  );
}

function StarRow({
  value,
  size = 18,
  onSelect,
  disabled,
}: {
  value: number;
  size?: number;
  onSelect?: (n: number) => void;
  disabled?: boolean;
}) {
  return (
    <View style={{ flexDirection: 'row', gap: 4 }}>
      {[1, 2, 3, 4, 5].map((n) => {
        const icon = (
          <Ionicons
            name={n <= value ? 'star' : 'star-outline'}
            size={size}
            color={n <= value ? '#FBBF24' : '#475569'}
          />
        );
        return onSelect ? (
          <TouchableOpacity
            key={n}
            disabled={disabled}
            accessibilityLabel={`${n} étoile${n > 1 ? 's' : ''}`}
            hitSlop={{ top: 6, bottom: 6, left: 3, right: 3 }}
            onPress={() => onSelect(n)}
          >
            {icon}
          </TouchableOpacity>
        ) : (
          <View key={n}>{icon}</View>
        );
      })}
    </View>
  );
}

function AnnouncementFullImage({
  url,
  onPress,
}: {
  url: string;
  onPress: () => void;
}) {
  const [aspectRatio, setAspectRatio] = useState<number>(16 / 9);

  useEffect(() => {
    let active = true;
    Image.getSize(
      url,
      (width, height) => {
        if (active && width > 0 && height > 0) {
          setAspectRatio(width / height);
        }
      },
      () => {}
    );
    return () => {
      active = false;
    };
  }, [url]);

  return (
    <TouchableOpacity
      activeOpacity={0.92}
      onPress={onPress}
      style={styles.announcementImageFrame}
    >
      <Image
        source={{ uri: url }}
        style={[styles.announcementFullImage, { aspectRatio }]}
        resizeMode="contain"
      />
    </TouchableOpacity>
  );
}

function formatTotalStars(value: number): string {
  const n = Number(value ?? 0);
  if (!Number.isFinite(n) || n <= 0) return '0';
  return n.toLocaleString('fr-FR');
}

export default function IndexScreen() {
  const router = useRouter();

  const [profiles, setProfiles] = useState<PublicProfile[]>([]);
  const [announcements, setAnnouncements] = useState<AnnouncementItem[]>([]);
  const [hasMoreProfiles, setHasMoreProfiles] = useState<boolean>(true);
  const [hasMoreAnnouncements, setHasMoreAnnouncements] = useState<boolean>(true);
  const [loadingMore, setLoadingMore] = useState<boolean>(false);

  const [loading, setLoading] = useState<boolean>(true);
  const [searching, setSearching] = useState<boolean>(false);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [selectedCategory, setSelectedCategory] = useState<ObjectiveCategory | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [failedAvatars, setFailedAvatars] = useState<Record<string, boolean>>({});

  const [session, setSession] = useState<AuthSession | null>(null);
  const [unreadCount, setUnreadCount] = useState<number>(0);

  const [expandedProfile, setExpandedProfile] = useState<PublicProfile | null>(null);
  const [zoomedImageUrl, setZoomedImageUrl] = useState<string | null>(null);

  const [authModalVisible, setAuthModalVisible] = useState<boolean>(false);
  const [authInitialMode, setAuthInitialMode] = useState<'login' | 'register'>('register');
  const [authInitialAccountType, setAuthInitialAccountType] = useState<AccountType>('public');
  const [pendingChatTarget, setPendingChatTarget] = useState<PublicProfile | null>(null);

  const [interactionsTarget, setInteractionsTarget] = useState<PublicProfile | null>(null);
  const [interactionsTab, setInteractionsTab] = useState<'comments' | 'stars'>('comments');
  const [loadingInteractions, setLoadingInteractions] = useState<boolean>(false);
  const [starsList, setStarsList] = useState<ProfileStarItem[]>([]);
  const [commentsList, setCommentsList] = useState<ProfileCommentItem[]>([]);
  const [commentInput, setCommentInput] = useState<string>('');
  const [submittingComment, setSubmittingComment] = useState<boolean>(false);
  const [submittingStar, setSubmittingStar] = useState<boolean>(false);
  const [replyTarget, setReplyTarget] = useState<ProfileCommentItem | null>(null);

  const [announcementTarget, setAnnouncementTarget] = useState<AnnouncementItem | null>(null);
  const [announcementTab, setAnnouncementTab] = useState<'comments' | 'likes'>('comments');
  const [loadingAnnouncementInteractions, setLoadingAnnouncementInteractions] = useState<boolean>(false);
  const [announcementLikesList, setAnnouncementLikesList] = useState<AnnouncementLikeItem[]>([]);
  const [announcementCommentsList, setAnnouncementCommentsList] = useState<AnnouncementCommentItem[]>([]);
  const [announcementCommentInput, setAnnouncementCommentInput] = useState<string>('');
  const [submittingAnnouncementComment, setSubmittingAnnouncementComment] = useState<boolean>(false);
  const [announcementReplyTarget, setAnnouncementReplyTarget] = useState<AnnouncementCommentItem | null>(null);
  const [likingAnnouncementIds, setLikingAnnouncementIds] = useState<Record<string, boolean>>({});

  const [reportTarget, setReportTarget] = useState<PublicProfile | null>(null);
  const [reportLoading, setReportLoading] = useState<boolean>(false);

  const requestSeqRef = useRef<number>(0);
  const hasMountedRef = useRef<boolean>(false);
  const loadingMoreRef = useRef<boolean>(false);
  const profilesOffsetRef = useRef<number>(0);
  const announcementsOffsetRef = useRef<number>(0);
  const hasDataRef = useRef<boolean>(false);
  const openAnnouncementIdRef = useRef<string | null>(null);

  useEffect(() => {
    hasDataRef.current = profiles.length > 0 || announcements.length > 0;
  }, [profiles.length, announcements.length]);

  const notifyAlert = useCallback((title: string, message: string) => {
    if (Platform.OS === 'web') {
      window.alert(message);
    } else {
      Alert.alert(title, message);
    }
  }, []);

  const fetchUnreadCount = useCallback(async (token?: string | null) => {
    if (!token) {
      setUnreadCount(0);
      return;
    }
    try {
      const res = await fetch(`${API_BASE_URL}/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ action: 'unread_count' }),
      });
      const json = await res.json();
      if (res.ok) {
        setUnreadCount(Number(json.unread_count ?? 0));
      }
    } catch {}
  }, []);

  const syncSessionFromStorage = useCallback(async (): Promise<AuthSession | null> => {
    try {
      const stored = await AsyncStorage.getItem(SESSION_STORAGE_KEY);
      if (stored) {
        const parsed: AuthSession = JSON.parse(stored);
        if (parsed?.access_token && parsed?.user?.id) {
          setSession(parsed);
          return parsed;
        }
      }
      setSession(null);
      return null;
    } catch {
      return null;
    }
  }, []);

  const persistSession = async (newSession: AuthSession) => {
    setSession(newSession);
    try {
      await AsyncStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(newSession));
    } catch {}
  };

  const callProfilesApi = useCallback(async (body: Record<string, any>, token?: string | null) => {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(`${API_BASE_URL}/profiles/public`, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    });
    const json: any = await res.json().catch(() => ({}));
    return { ok: res.ok, json };
  }, []);

  const loadFeed = useCallback(
    async (options?: {
      isRefresh?: boolean;
      isSearch?: boolean;
      overrideToken?: string | null;
      category?: ObjectiveCategory | 'all';
      search?: string;
    }) => {
      const seq = ++requestSeqRef.current;
      const isRefresh = Boolean(options?.isRefresh);
      const isSearch = Boolean(options?.isSearch);
      const activeCategory = options?.category ?? selectedCategory;
      const activeSearch = (options?.search ?? searchQuery).trim();

      if (isRefresh) {
        setRefreshing(true);
      } else if (isSearch) {
        setSearching(true);
      } else if (!hasDataRef.current) {
        setLoading(true);
      } else {
        setSearching(true);
      }

      setFetchError(null);

      try {
        const activeToken =
          options?.overrideToken !== undefined ? options.overrideToken : session?.access_token ?? null;

        const profilePayload: Record<string, any> = {
          action: 'list',
          limit: PROFILES_PAGE_SIZE,
          offset: 0,
        };
        if (activeCategory !== 'all') profilePayload.category = activeCategory;
        if (activeSearch) profilePayload.search = activeSearch;

        const announcementsPromise = activeSearch
          ? Promise.resolve({ ok: true, json: { announcements: [] } })
          : callProfilesApi(
              {
                action: 'list_announcements',
                limit: ANNOUNCEMENTS_PAGE_SIZE,
                offset: 0,
              },
              activeToken
            );

        const [profilesRes, announcementsRes] = await Promise.all([
          callProfilesApi(profilePayload, activeToken),
          announcementsPromise,
        ]);

        if (!profilesRes.ok) {
          throw new Error(profilesRes.json.error || 'Erreur lors du chargement des profils.');
        }

        if (seq !== requestSeqRef.current) return;

        const newProfiles: PublicProfile[] = (profilesRes.json.profiles || []).map((p: any) => ({
          ...p,
          stars_avg: Number(p.stars_avg ?? 0),
          stars_count: Number(p.stars_count ?? 0),
          stars_sum: Number(p.stars_sum ?? 0),
          views_count: Number(p.views_count ?? 0),
          comments_count: Number(p.comments_count ?? 0),
        }));

        const newAnnouncements: AnnouncementItem[] = announcementsRes.ok
          ? announcementsRes.json.announcements || []
          : [];

        setFailedAvatars({});
        setProfiles(newProfiles);
        profilesOffsetRef.current = newProfiles.length;
        setHasMoreProfiles(newProfiles.length === PROFILES_PAGE_SIZE);

        if (!activeSearch) {
          setAnnouncements(newAnnouncements);
          announcementsOffsetRef.current = newAnnouncements.length;
          setHasMoreAnnouncements(newAnnouncements.length === ANNOUNCEMENTS_PAGE_SIZE);
        } else {
          setAnnouncements([]);
          announcementsOffsetRef.current = 0;
          setHasMoreAnnouncements(false);
        }

        if (activeToken) {
          fetchUnreadCount(activeToken);
        }
      } catch (err: any) {
        if (seq !== requestSeqRef.current) return;
        setFetchError(err.message || 'Impossible de contacter le serveur.');
      } finally {
        if (seq === requestSeqRef.current) {
          setLoading(false);
          setSearching(false);
          setRefreshing(false);
        }
      }
    },
    [selectedCategory, searchQuery, session?.access_token, fetchUnreadCount, callProfilesApi]
  );

  const loadMoreFeed = useCallback(async () => {
    if (loadingMoreRef.current || loading || refreshing || searching) return;
    const isSearching = Boolean(searchQuery.trim());
    if (!hasMoreProfiles && (isSearching || !hasMoreAnnouncements)) return;

    loadingMoreRef.current = true;
    setLoadingMore(true);

    try {
      const token = session?.access_token ?? null;
      const tasks: Promise<any>[] = [];

      if (hasMoreProfiles) {
        const profilePayload: Record<string, any> = {
          action: 'list',
          limit: PROFILES_PAGE_SIZE,
          offset: profilesOffsetRef.current,
        };
        if (selectedCategory !== 'all') profilePayload.category = selectedCategory;
        if (isSearching) profilePayload.search = searchQuery.trim();
        tasks.push(callProfilesApi(profilePayload, token));
      } else {
        tasks.push(Promise.resolve(null));
      }

      if (!isSearching && hasMoreAnnouncements) {
        tasks.push(
          callProfilesApi(
            {
              action: 'list_announcements',
              limit: ANNOUNCEMENTS_PAGE_SIZE,
              offset: announcementsOffsetRef.current,
            },
            token
          )
        );
      } else {
        tasks.push(Promise.resolve(null));
      }

      const [profilesRes, announcementsRes] = await Promise.all(tasks);

      if (profilesRes?.ok) {
        const incoming: PublicProfile[] = (profilesRes.json.profiles || []).map((p: any) => ({
          ...p,
          stars_avg: Number(p.stars_avg ?? 0),
          stars_count: Number(p.stars_count ?? 0),
          stars_sum: Number(p.stars_sum ?? 0),
          views_count: Number(p.views_count ?? 0),
          comments_count: Number(p.comments_count ?? 0),
        }));
        profilesOffsetRef.current += incoming.length;
        setHasMoreProfiles(incoming.length === PROFILES_PAGE_SIZE);
        if (incoming.length > 0) {
          setProfiles((prev) => {
            const seen = new Set(prev.map((p) => p.id));
            return [...prev, ...incoming.filter((p) => !seen.has(p.id))];
          });
        }
      }

      if (announcementsRes?.ok) {
        const incomingAnn: AnnouncementItem[] = announcementsRes.json.announcements || [];
        announcementsOffsetRef.current += incomingAnn.length;
        setHasMoreAnnouncements(incomingAnn.length === ANNOUNCEMENTS_PAGE_SIZE);
        if (incomingAnn.length > 0) {
          setAnnouncements((prev) => {
            const seen = new Set(prev.map((a) => a.id));
            return [...prev, ...incomingAnn.filter((a) => !seen.has(a.id))];
          });
        }
      }
    } catch {} finally {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
  }, [
    loading,
    refreshing,
    searching,
    hasMoreProfiles,
    hasMoreAnnouncements,
    selectedCategory,
    searchQuery,
    session?.access_token,
    callProfilesApi,
  ]);

  const handleLogout = async () => {
    const performLogout = async () => {
      setSession(null);
      setUnreadCount(0);
      try {
        await AsyncStorage.removeItem(SESSION_STORAGE_KEY);
      } catch {}
      loadFeed({ isRefresh: true, overrideToken: null });
    };

    if (Platform.OS === 'web') {
      await performLogout();
      return;
    }

    Alert.alert('Déconnexion', 'Voulez-vous vous déconnecter de votre compte ?', [
      { text: 'Annuler', style: 'cancel' },
      { text: 'Déconnexion', style: 'destructive', onPress: performLogout },
    ]);
  };

  const loadFeedRef = useRef(loadFeed);
  loadFeedRef.current = loadFeed;

  useFocusEffect(
    useCallback(() => {
      syncSessionFromStorage().then((restored) => {
        loadFeedRef.current({ overrideToken: restored?.access_token ?? null });
      });
    }, [syncSessionFromStorage])
  );

  useEffect(() => {
    if (!hasMountedRef.current) {
      hasMountedRef.current = true;
      return;
    }
    const timer = setTimeout(() => {
      loadFeedRef.current({ isSearch: true });
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [searchQuery, selectedCategory]);

  const feedEntries = useMemo<FeedEntry[]>(() => {
    const entries: FeedEntry[] = [];
    let annIdx = 0;

    profiles.forEach((profile, index) => {
      entries.push({ type: 'profile', key: `p-${profile.id}`, data: profile });

      if (
        !searchQuery.trim() &&
        (index + 1) % ANNOUNCEMENT_INTERVAL === 0 &&
        annIdx < announcements.length
      ) {
        const ann = announcements[annIdx++];
        entries.push({ type: 'announcement', key: `a-${ann.id}`, data: ann });
      }
    });

    if (!searchQuery.trim() && !hasMoreProfiles && annIdx < announcements.length) {
      while (annIdx < announcements.length) {
        const ann = announcements[annIdx++];
        entries.push({ type: 'announcement', key: `a-${ann.id}`, data: ann });
      }
    }

    return entries;
  }, [profiles, announcements, searchQuery, hasMoreProfiles]);

  const openAuthModal = (
    mode: 'login' | 'register',
    targetProfile: PublicProfile | null = null,
    accType: AccountType = 'public'
  ) => {
    setPendingChatTarget(targetProfile);
    setAuthInitialMode(mode);
    setAuthInitialAccountType(accType);
    setAuthModalVisible(true);
  };

  const handleAuthLoginSuccess = async (newSession: AuthSession) => {
    await persistSession(newSession);
    setAuthModalVisible(false);
    loadFeed({ isRefresh: true, overrideToken: newSession.access_token });

    if (pendingChatTarget) {
      const target = pendingChatTarget;
      setPendingChatTarget(null);
      router.push({
        pathname: '/chat/[id]',
        params: {
          id: target.id,
          name: target.full_name,
          verified: target.is_verified ? '1' : '0',
        },
      });
    }
  };

  const handleOpenChat = (target: PublicProfile) => {
    setExpandedProfile(null);

    if (session?.access_token) {
      if (session.user.id === target.id) {
        notifyAlert('Information', 'Vous ne pouvez pas démarrer une conversation avec vous-même.');
        return;
      }
      markSeen(target.id);
      router.push({
        pathname: '/chat/[id]',
        params: {
          id: target.id,
          name: target.full_name,
          verified: target.is_verified ? '1' : '0',
        },
      });
      return;
    }

    openAuthModal('register', target, 'private');
  };

  const handleShareProfile = async (target: PublicProfile) => {
    const slugCode = target.slug || target.id;
    const baseUrl =
      Platform.OS === 'web' && typeof window !== 'undefined'
        ? window.location.origin
        : API_BASE_URL;
    const shareUrl = `${baseUrl}/${slugCode}`;
    const shareIntro = `Découvrez le profil de ${target.full_name} pour répondre à son objectif :`;
    const shareMessage = `${shareIntro} ${shareUrl}`;

    if (Platform.OS === 'web') {
      try {
        const nav: any = navigator;
        if (nav.share) {
          await nav.share({ title: target.full_name, text: shareIntro, url: shareUrl });
          return;
        }
        if (nav.clipboard) {
          await nav.clipboard.writeText(shareMessage);
          window.alert(`Message copié :\n${shareMessage}`);
          return;
        }
      } catch {}
      window.alert(shareMessage);
      return;
    }

    try {
      await Share.share({
        message: shareMessage,
        url: shareUrl,
      });
    } catch {}
  };

  const handleReportProfile = (target: PublicProfile) => {
    setReportTarget(target);
  };

  const confirmReportProfile = async () => {
    if (!reportTarget) return;
    setReportLoading(true);
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (session?.access_token) {
        headers.Authorization = `Bearer ${session.access_token}`;
      }

      const res = await fetch(`${API_BASE_URL}/profiles/public`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          action: 'report',
          profile_id: reportTarget.id,
          reason: 'Signalement utilisateur',
        }),
      });

      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Signalement impossible.');

      if (json.hidden) {
        setProfiles((prev) => prev.filter((p) => p.id !== reportTarget.id));
        setExpandedProfile(null);
      }

      setReportTarget(null);
      notifyAlert('Signalement', json.message || 'Profil signalé.');
    } catch (err: any) {
      notifyAlert('Erreur', err.message || 'Impossible de signaler ce profil.');
    } finally {
      setReportLoading(false);
    }
  };

  const itemLayoutsRef = useRef<Record<string, { y: number; h: number }>>({});
  const scrollMetricsRef = useRef<{ y: number; h: number }>({ y: 0, h: 0 });
  const seenIdsRef = useRef<Set<string>>(new Set());
  const pendingSeenRef = useRef<Set<string>>(new Set());
  const seenTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const flushSeen = () => {
    seenTimerRef.current = null;
    const token = session?.access_token;
    if (!token || pendingSeenRef.current.size === 0) return;

    const ids = Array.from(pendingSeenRef.current);
    pendingSeenRef.current.clear();

    callProfilesApi({ action: 'mark_seen', profile_ids: ids }, token)
      .then(({ ok }) => {
        if (!ok) ids.forEach((id) => seenIdsRef.current.delete(id));
      })
      .catch(() => {
        ids.forEach((id) => seenIdsRef.current.delete(id));
      });
  };

  const markSeen = (profileId: string) => {
    if (!session?.access_token) return;
    if (seenIdsRef.current.has(profileId)) return;
    seenIdsRef.current.add(profileId);
    pendingSeenRef.current.add(profileId);
    if (!seenTimerRef.current) {
      seenTimerRef.current = setTimeout(flushSeen, 700);
    }
  };

  const checkVisibleProfiles = () => {
    const { y, h } = scrollMetricsRef.current;
    if (!h) return;
    const viewportBottom = y + h;

    for (const p of profiles) {
      const layout = itemLayoutsRef.current[p.id];
      if (!layout) continue;
      if (layout.y + Math.min(layout.h * 0.4, 120) <= viewportBottom) {
        markSeen(p.id);
      }
    }
  };

  useEffect(() => {
    seenIdsRef.current.clear();
    pendingSeenRef.current.clear();
  }, [session?.user?.id]);

  useEffect(() => {
    checkVisibleProfiles();
  }, [profiles, session?.access_token]);

  const openExpandedProfile = (target: PublicProfile) => {
    setExpandedProfile(target);
    markSeen(target.id);
  };

  const patchProfile = (profileId: string, patch: Partial<PublicProfile>) => {
    setProfiles((prev) => prev.map((p) => (p.id === profileId ? { ...p, ...patch } : p)));
    setExpandedProfile((prev) => (prev && prev.id === profileId ? { ...prev, ...patch } : prev));
    setInteractionsTarget((prev) =>
      prev && prev.id === profileId ? { ...prev, ...patch } : prev
    );
  };

  const bumpCommentsCount = (profileId: string, delta: number) => {
    setProfiles((prev) =>
      prev.map((p) =>
        p.id === profileId
          ? { ...p, comments_count: Math.max(0, (p.comments_count || 0) + delta) }
          : p
      )
    );
    setInteractionsTarget((prev) =>
      prev && prev.id === profileId
        ? { ...prev, comments_count: Math.max(0, (prev.comments_count || 0) + delta) }
        : prev
    );
  };

  const fetchInteractions = async (profileId: string) => {
    setLoadingInteractions(true);
    try {
      const [starsRes, commentsRes] = await Promise.all([
        callProfilesApi({ action: 'get_stars', profile_id: profileId }),
        callProfilesApi({ action: 'list_comments', profile_id: profileId }),
      ]);
      if (starsRes.ok) {
        setStarsList(starsRes.json.stars || []);
        if (starsRes.json.summary) {
          patchProfile(profileId, {
            stars_avg: Number(starsRes.json.summary.stars_avg ?? 0),
            stars_count: Number(starsRes.json.summary.stars_count ?? 0),
            stars_sum: Number(starsRes.json.summary.stars_sum ?? 0),
          });
        }
      }
      if (commentsRes.ok) setCommentsList(commentsRes.json.comments || []);
    } catch {} finally {
      setLoadingInteractions(false);
    }
  };

  const openInteractionsModal = (target: PublicProfile, initialTab: 'comments' | 'stars') => {
    setExpandedProfile(null);
    setInteractionsTarget(target);
    setInteractionsTab(initialTab);
    setCommentInput('');
    setReplyTarget(null);
    setStarsList([]);
    setCommentsList([]);
    fetchInteractions(target.id);
  };

  const handleSetStar = async (stars: number) => {
    if (!interactionsTarget) return;
    if (!session?.access_token) {
      setInteractionsTarget(null);
      openAuthModal('login', null);
      return;
    }

    setSubmittingStar(true);
    try {
      const { ok, json } = await callProfilesApi(
        { action: 'set_star', profile_id: interactionsTarget.id, stars },
        session.access_token
      );
      if (!ok) throw new Error(json.error || 'Impossible d’enregistrer la note.');

      patchProfile(interactionsTarget.id, {
        stars_avg: Number(json.summary?.stars_avg ?? 0),
        stars_count: Number(json.summary?.stars_count ?? 0),
        stars_sum: Number(json.summary?.stars_sum ?? 0),
        my_star: stars,
      });
      markSeen(interactionsTarget.id);
      fetchInteractions(interactionsTarget.id);
    } catch (err: any) {
      notifyAlert('Erreur', err.message || 'Impossible d’enregistrer la note.');
    } finally {
      setSubmittingStar(false);
    }
  };

  const handleDeleteStar = async () => {
    if (!interactionsTarget || !session?.access_token) return;

    setSubmittingStar(true);
    try {
      const { ok, json } = await callProfilesApi(
        { action: 'delete_star', profile_id: interactionsTarget.id },
        session.access_token
      );
      if (!ok) throw new Error(json.error || 'Impossible de retirer la note.');

      patchProfile(interactionsTarget.id, {
        stars_avg: Number(json.summary?.stars_avg ?? 0),
        stars_count: Number(json.summary?.stars_count ?? 0),
        stars_sum: Number(json.summary?.stars_sum ?? 0),
        my_star: null,
      });
      fetchInteractions(interactionsTarget.id);
    } catch (err: any) {
      notifyAlert('Erreur', err.message || 'Impossible de retirer la note.');
    } finally {
      setSubmittingStar(false);
    }
  };

  const handleSendComment = async () => {
    if (!interactionsTarget) return;
    if (!session?.access_token) {
      setInteractionsTarget(null);
      openAuthModal('login', null);
      return;
    }

    const trimmed = commentInput.trim();
    if (!trimmed) return;

    setSubmittingComment(true);
    try {
      if (replyTarget) {
        const targetCommentId = replyTarget.id;
        const { ok, json } = await callProfilesApi(
          { action: 'add_reply', comment_id: targetCommentId, content: trimmed },
          session.access_token
        );
        if (!ok) throw new Error(json.error || 'Impossible d’envoyer la réponse.');

        if (json.reply) {
          setCommentsList((prev) =>
            prev.map((c) =>
              c.id === targetCommentId
                ? { ...c, replies: [...(c.replies || []), json.reply] }
                : c
            )
          );
        }
        setReplyTarget(null);
      } else {
        const { ok, json } = await callProfilesApi(
          { action: 'add_comment', profile_id: interactionsTarget.id, content: trimmed },
          session.access_token
        );
        if (!ok) throw new Error(json.error || 'Impossible d’envoyer le commentaire.');

        if (json.comment) setCommentsList((prev) => [...prev, json.comment]);
        bumpCommentsCount(interactionsTarget.id, 1);
      }
      setCommentInput('');
    } catch (err: any) {
      notifyAlert('Erreur', err.message || 'Impossible de publier le message.');
    } finally {
      setSubmittingComment(false);
    }
  };

  const handleDeleteComment = async (commentId: string) => {
    if (!session?.access_token || !interactionsTarget) return;

    try {
      const { ok } = await callProfilesApi(
        { action: 'delete_comment', comment_id: commentId },
        session.access_token
      );
      if (ok) {
        setCommentsList((prev) => prev.filter((c) => c.id !== commentId));
        bumpCommentsCount(interactionsTarget.id, -1);
        if (replyTarget?.id === commentId) setReplyTarget(null);
      }
    } catch {}
  };

  const handleDeleteReply = async (commentId: string, replyId: string) => {
    if (!session?.access_token) return;

    try {
      const { ok } = await callProfilesApi(
        { action: 'delete_reply', reply_id: replyId },
        session.access_token
      );
      if (ok) {
        setCommentsList((prev) =>
          prev.map((c) =>
            c.id === commentId
              ? { ...c, replies: (c.replies || []).filter((r) => r.id !== replyId) }
              : c
          )
        );
      }
    } catch {}
  };

  const patchAnnouncement = (id: string, patch: Partial<AnnouncementItem>) => {
    setAnnouncements((prev) => prev.map((a) => (a.id === id ? { ...a, ...patch } : a)));
    setAnnouncementTarget((prev) => (prev && prev.id === id ? { ...prev, ...patch } : prev));
  };

  const bumpAnnouncementComments = (id: string, delta: number) => {
    const bump = (a: AnnouncementItem) =>
      a.id === id
        ? { ...a, comments_count: Math.max(0, (a.comments_count || 0) + delta) }
        : a;
    setAnnouncements((prev) => prev.map(bump));
    setAnnouncementTarget((prev) => (prev ? bump(prev) : prev));
  };

  const fetchAnnouncementInteractions = async (id: string) => {
    setLoadingAnnouncementInteractions(true);
    try {
      const token = session?.access_token;
      const [likesRes, commentsRes] = await Promise.all([
        callProfilesApi({ action: 'list_announcement_likes', announcement_id: id }, token),
        callProfilesApi({ action: 'list_announcement_comments', announcement_id: id }, token),
      ]);
      if (openAnnouncementIdRef.current !== id) return;
      if (likesRes.ok) setAnnouncementLikesList(likesRes.json.likes || []);
      if (commentsRes.ok) setAnnouncementCommentsList(commentsRes.json.comments || []);
      if (!likesRes.ok || !commentsRes.ok) notifyAlert('Erreur', 'Chargement incomplet.');
    } catch {
      if (openAnnouncementIdRef.current === id) notifyAlert('Erreur', 'Chargement impossible.');
    } finally {
      if (openAnnouncementIdRef.current === id) setLoadingAnnouncementInteractions(false);
    }
  };

  const handleToggleAnnouncementLike = async (ann: AnnouncementItem) => {
    if (!session?.access_token) {
      setAnnouncementTarget(null);
      openAuthModal('login', null);
      return;
    }
    if (likingAnnouncementIds[ann.id]) return;

    setLikingAnnouncementIds((prev) => ({ ...prev, [ann.id]: true }));
    try {
      const { ok, json } = await callProfilesApi(
        { action: 'toggle_announcement_like', announcement_id: ann.id },
        session.access_token
      );
      if (!ok) throw new Error(json.error || 'Impossible de modifier le like.');
      patchAnnouncement(ann.id, {
        liked_by_me: Boolean(json.liked_by_me),
        likes_count: Number(json.likes_count ?? ann.likes_count),
      });
      if (openAnnouncementIdRef.current === ann.id && announcementTab === 'likes') {
        fetchAnnouncementInteractions(ann.id);
      }
    } catch (err: any) {
      notifyAlert('Erreur', err.message || 'Impossible de modifier le like.');
    } finally {
      setLikingAnnouncementIds((prev) => ({ ...prev, [ann.id]: false }));
    }
  };

  const openAnnouncementModal = (ann: AnnouncementItem, tab: 'comments' | 'likes') => {
    openAnnouncementIdRef.current = ann.id;
    setAnnouncementTarget(ann);
    setAnnouncementTab(tab);
    setAnnouncementCommentInput('');
    setAnnouncementReplyTarget(null);
    setAnnouncementLikesList([]);
    setAnnouncementCommentsList([]);
    fetchAnnouncementInteractions(ann.id);
  };

  const handleSendAnnouncementComment = async () => {
    if (!announcementTarget) return;
    if (!session?.access_token) {
      setAnnouncementTarget(null);
      openAuthModal('login', null);
      return;
    }
    const content = announcementCommentInput.trim();
    if (!content) return;

    const id = announcementTarget.id;
    const parentId = announcementReplyTarget?.id;
    setSubmittingAnnouncementComment(true);
    try {
      const { ok, json } = await callProfilesApi(
        parentId
          ? { action: 'add_announcement_reply', comment_id: parentId, content }
          : { action: 'add_announcement_comment', announcement_id: id, content },
        session.access_token
      );
      if (!ok) throw new Error(json.error || 'Envoi impossible.');

      if (!parentId) bumpAnnouncementComments(id, 1);
      if (openAnnouncementIdRef.current !== id) return;

      if (parentId && json.reply) {
        setAnnouncementCommentsList((prev) =>
          prev.map((c) =>
            c.id === parentId ? { ...c, replies: [...(c.replies || []), json.reply] } : c
          )
        );
      } else if (!parentId && json.comment) {
        setAnnouncementCommentsList((prev) => [...prev, json.comment]);
      }
      setAnnouncementReplyTarget(null);
      setAnnouncementCommentInput('');
    } catch (err: any) {
      notifyAlert('Erreur', err.message || 'Impossible de publier le message.');
    } finally {
      setSubmittingAnnouncementComment(false);
    }
  };

  const handleDeleteAnnouncementComment = async (commentId: string) => {
    if (!session?.access_token || !announcementTarget) return;
    const id = announcementTarget.id;
    try {
      const { ok, json } = await callProfilesApi(
        { action: 'delete_announcement_comment', comment_id: commentId },
        session.access_token
      );
      if (!ok) throw new Error(json.error || 'Suppression impossible.');
      setAnnouncementCommentsList((prev) => prev.filter((c) => c.id !== commentId));
      bumpAnnouncementComments(id, -1);
      if (announcementReplyTarget?.id === commentId) setAnnouncementReplyTarget(null);
    } catch (err: any) {
      notifyAlert('Erreur', err.message || 'Suppression impossible.');
    }
  };

  const handleDeleteAnnouncementReply = async (commentId: string, replyId: string) => {
    if (!session?.access_token) return;
    try {
      const { ok, json } = await callProfilesApi(
        { action: 'delete_announcement_reply', reply_id: replyId },
        session.access_token
      );
      if (!ok) throw new Error(json.error || 'Suppression impossible.');
      setAnnouncementCommentsList((prev) =>
        prev.map((c) =>
          c.id === commentId
            ? { ...c, replies: (c.replies || []).filter((r) => r.id !== replyId) }
            : c
        )
      );
    } catch (err: any) {
      notifyAlert('Erreur', err.message || 'Suppression impossible.');
    }
  };

  const isRecentProfile = (isoDate: string) => {
    return Date.now() - new Date(isoDate).getTime() <= 48 * 3600 * 1000;
  };

  const renderProfileCard = (item: PublicProfile) => {
    const cat = item.objective_category ? CATEGORY_CONFIG[item.objective_category] : null;
    const initials = item.full_name
      .split(' ')
      .map((part) => part[0])
      .join('')
      .slice(0, 2)
      .toUpperCase();
    const showAvatarImage = Boolean(item.avatar_url && !failedAvatars[item.id]);
    const isNew = isRecentProfile(item.created_at);
    const accent = cat?.color ?? '#3B82F6';
    const totalStars = Number(item.stars_sum ?? 0);

    return (
      <View
        style={styles.profileCard}
        onLayout={(e) => {
          itemLayoutsRef.current[item.id] = {
            y: e.nativeEvent.layout.y,
            h: e.nativeEvent.layout.height,
          };
          checkVisibleProfiles();
        }}
      >
        <View style={styles.cardHeaderRow}>
          <TouchableOpacity
            style={[styles.itemAvatar, { borderColor: totalStars > 0 ? '#D4AF37' : accent }]}
            activeOpacity={0.85}
            onPress={() => openExpandedProfile(item)}
          >
            {showAvatarImage ? (
              <Image
                source={{ uri: item.avatar_url! }}
                style={styles.avatarImage}
                onError={() =>
                  setFailedAvatars((prev) => ({
                    ...prev,
                    [item.id]: true,
                  }))
                }
              />
            ) : (
              <Text style={styles.avatarText}>{initials || 'U'}</Text>
            )}
            {item.is_online && <View style={styles.onlineDotCard} />}
          </TouchableOpacity>

          <View style={styles.identityBlock}>
            <View style={styles.nameRow}>
              <Text style={styles.itemName} numberOfLines={1}>
                {item.full_name}
              </Text>
              {item.is_verified && (
                <Ionicons
                  name="checkmark-circle"
                  size={17}
                  color="#3B82F6"
                  style={styles.verifiedIcon}
                />
              )}
              {isNew && (
                <View style={styles.newBadge}>
                  <Text style={styles.newBadgeText}>Nouveau</Text>
                </View>
              )}
            </View>

            <View style={styles.itemMetaRow}>
              {cat && (
                <View style={[styles.inlineCatPill, { backgroundColor: `${cat.color}18` }]}>
                  <Ionicons name={cat.icon} size={12} color={cat.color} />
                  <Text style={[styles.itemCategory, { color: cat.color }]}>{cat.label}</Text>
                </View>
              )}
              {item.is_online && (
                <View style={styles.onlineBadge}>
                  <View style={styles.onlineMiniDot} />
                  <Text style={styles.onlineLabelText}>En ligne</Text>
                </View>
              )}
            </View>
          </View>

          <View style={styles.headerUtilityIcons}>
            <TouchableOpacity
              style={styles.ghostBtn}
              accessibilityLabel="Partager le profil"
              onPress={() => handleShareProfile(item)}
            >
              <Ionicons name="share-social-outline" size={18} color="#94A3B8" />
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.ghostBtn}
              accessibilityLabel="Signaler"
              onPress={() => handleReportProfile(item)}
            >
              <Ionicons name="flag-outline" size={17} color="#64748B" />
            </TouchableOpacity>
          </View>
        </View>

        <View style={styles.starsShowcaseStrip}>
          <TouchableOpacity
            style={styles.starsShowcaseLeft}
            activeOpacity={0.8}
            accessibilityLabel="Voir les étoiles reçues"
            onPress={() => openInteractionsModal(item, 'stars')}
          >
            <View style={styles.goldIconEmblem}>
              <Ionicons name="star" size={16} color="#FDE68A" />
            </View>
            <View>
              <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 5 }}>
                <Text style={styles.starsShowcaseValue}>{formatTotalStars(totalStars)}</Text>
                <Text style={styles.starsShowcaseUnit}>
                  {totalStars > 1 ? 'étoiles' : 'étoile'}
                </Text>
              </View>
              <Text style={styles.starsShowcaseSub}>
                {item.stars_count > 0
                  ? `${item.stars_count} avis · moy. ${Number(item.stars_avg).toFixed(1)}`
                  : 'Soyez le premier à noter'}
              </Text>
            </View>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.ratePillBtn}
            activeOpacity={0.85}
            onPress={() => openInteractionsModal(item, 'stars')}
          >
            <Ionicons
              name={item.my_star ? 'star' : 'star-outline'}
              size={14}
              color="#FBBF24"
            />
            <Text style={styles.ratePillText}>
              {item.my_star ? `Ma note : ${item.my_star}` : 'Noter'}
            </Text>
          </TouchableOpacity>
        </View>

        <View style={[styles.itemObjective, { borderLeftColor: accent }]}>
          <Text style={[styles.itemObjectiveLabel, { color: accent }]}>Objectif</Text>
          <RenderVerifiedLinksText
            text={item.objective_description || 'Aucune description renseignée.'}
            isAuthorVerified={item.is_verified}
            textStyle={styles.itemObjectiveText}
          />
        </View>

        <View style={styles.itemFooter}>
          <TouchableOpacity
            style={styles.commentStatPill}
            accessibilityLabel="Commentaires"
            onPress={() => openInteractionsModal(item, 'comments')}
          >
            <Ionicons name="chatbubble-outline" size={16} color="#94A3B8" />
            <Text style={styles.statText}>
              {item.comments_count || 0}
            </Text>
          </TouchableOpacity>

          <View style={styles.itemActions}>
            <TouchableOpacity
              style={styles.expandIconBtn}
              accessibilityLabel="Agrandir le profil"
              onPress={() => openExpandedProfile(item)}
            >
              <Ionicons name="expand-outline" size={17} color="#CBD5E1" />
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.itemMessageBtn}
              activeOpacity={0.88}
              onPress={() => handleOpenChat(item)}
            >
              <Ionicons name="chatbubble-ellipses" size={16} color="#FFFFFF" />
              <Text style={styles.itemMessageText}>Message</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    );
  };

  const renderAnnouncementCard = (ann: AnnouncementItem) => {
    const hasImages = Array.isArray(ann.image_urls) && ann.image_urls.length > 0;
    const hasVideos = Array.isArray(ann.video_urls) && ann.video_urls.length > 0;

    return (
      <View style={styles.announcementCard}>
        <View style={styles.announcementHeader}>
          <View style={styles.announcementBadge}>
            <Ionicons name="megaphone" size={12} color="#FBBF24" />
            <Text style={styles.announcementBadgeText}>Annonce</Text>
          </View>
          {ann.profile_full_name ? (
            <TouchableOpacity
              style={{ flexDirection: 'row', alignItems: 'center', flex: 1, marginLeft: 10 }}
              onPress={() => {
                if (ann.profile_slug) router.push(`/${ann.profile_slug}` as any);
              }}
            >
              <Text style={styles.announcementAuthorName} numberOfLines={1}>
                {ann.profile_full_name}
              </Text>
              {ann.profile_is_verified && (
                <Ionicons
                  name="checkmark-circle"
                  size={14}
                  color="#3B82F6"
                  style={{ marginLeft: 4 }}
                />
              )}
            </TouchableOpacity>
          ) : null}
        </View>

        <Text style={styles.announcementTitle}>{ann.title}</Text>
        <RenderVerifiedLinksText
          text={ann.content}
          isAuthorVerified={Boolean(ann.profile_is_verified)}
          textStyle={styles.announcementBody}
        />

        {hasImages && (
          <View style={styles.announcementImagesContainer}>
            {ann.image_urls.map((url, idx) => (
              <AnnouncementFullImage
                key={`ann-img-${ann.id}-${idx}`}
                url={url}
                onPress={() => setZoomedImageUrl(url)}
              />
            ))}
          </View>
        )}

        {hasVideos && (
          <View style={{ marginTop: 10, gap: 6 }}>
            {ann.video_urls.map((url, idx) => (
              <TouchableOpacity
                key={`ann-vid-${ann.id}-${idx}`}
                style={styles.announcementVideoBtn}
                onPress={() => Linking.openURL(url).catch(() => {})}
              >
                <Ionicons name="play-circle" size={20} color="#F59E0B" />
                <Text style={styles.announcementVideoText}>
                  Voir la vidéo {ann.video_urls.length > 1 ? idx + 1 : ''}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        )}

        {ann.link_url ? (
          <TouchableOpacity
            style={styles.announcementLinkBtn}
            onPress={() => {
              const href = ann.link_url!.startsWith('http')
                ? ann.link_url!
                : `https://${ann.link_url!}`;
              Linking.openURL(href).catch(() => {});
            }}
          >
            <Ionicons name="link-outline" size={16} color="#93C5FD" />
            <Text style={styles.announcementLinkText} numberOfLines={1}>
              {ann.link_title || ann.link_url}
            </Text>
            <Ionicons name="open-outline" size={14} color="#93C5FD" />
          </TouchableOpacity>
        ) : null}

        <View style={styles.itemFooter}>
          <View style={styles.itemStats}>
            <TouchableOpacity
              style={styles.commentStatPill}
              accessibilityLabel="Liker l'annonce"
              onPress={() => handleToggleAnnouncementLike(ann)}
              disabled={Boolean(likingAnnouncementIds[ann.id])}
            >
              <Ionicons
                name={ann.liked_by_me ? 'heart' : 'heart-outline'}
                size={18}
                color={ann.liked_by_me ? '#EF4444' : '#94A3B8'}
              />
              <Text style={styles.statText}>{ann.likes_count || 0}</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.commentStatPill}
              accessibilityLabel="Voir les likes"
              onPress={() => openAnnouncementModal(ann, 'likes')}
            >
              <Text style={styles.statSubText}>Likes</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.commentStatPill}
              accessibilityLabel="Commentaires de l'annonce"
              onPress={() => openAnnouncementModal(ann, 'comments')}
            >
              <Ionicons name="chatbubble-outline" size={16} color="#94A3B8" />
              <Text style={styles.statText}>{ann.comments_count || 0}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    );
  };

  const expandedCat = expandedProfile?.objective_category
    ? CATEGORY_CONFIG[expandedProfile.objective_category]
    : null;
  const expandedInitials = (expandedProfile?.full_name || 'U')
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
  const expandedHasValidImg = Boolean(
    expandedProfile?.avatar_url && !failedAvatars[expandedProfile.id]
  );

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="light-content" backgroundColor="#060C1F" />

      <View style={styles.header}>
        <View>
          <Text style={styles.brandTitle}>MEET</Text>
          <Text style={styles.brandSubtitle}>Affaires • Amour • Amitié</Text>
        </View>

        {session ? (
          <View style={styles.headerActions}>
            <TouchableOpacity
              style={styles.iconActionBtn}
              accessibilityLabel="Amis et messages"
              onPress={() => router.push('/conversations')}
            >
              <Ionicons name="people" size={19} color="#FFFFFF" />
              {unreadCount > 0 && (
                <View style={styles.headerUnreadDot}>
                  <Text style={styles.headerUnreadText}>
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </Text>
                </View>
              )}
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.iconActionBtn}
              accessibilityLabel="Notifications"
              onPress={() => router.push('/notifications')}
            >
              <Ionicons name="notifications" size={19} color="#FFFFFF" />
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.iconActionBtn}
              accessibilityLabel="Mon profil"
              onPress={() => router.push('/profile')}
            >
              {session.profile?.avatar_url ? (
                <Image
                  source={{ uri: session.profile.avatar_url }}
                  style={styles.headerAvatarImg}
                />
              ) : (
                <Ionicons name="person-circle" size={22} color="#FFFFFF" />
              )}
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.logoutIconBtn}
              accessibilityLabel="Déconnexion"
              onPress={handleLogout}
            >
              <Ionicons name="log-out-outline" size={19} color="#FCA5A5" />
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.headerActions}>
            <TouchableOpacity
              style={styles.loginBtn}
              onPress={() => openAuthModal('login', null)}
            >
              <Text style={styles.loginBtnText}>Connexion</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.registerBtn}
              onPress={() => openAuthModal('register', null, 'public')}
            >
              <Text style={styles.registerBtnText}>Inscription</Text>
            </TouchableOpacity>
          </View>
        )}
      </View>

      <View style={styles.filterBar}>
        <View style={styles.searchBar}>
          <Ionicons name="search" size={17} color="#64748B" />
          <TextInput
            style={styles.searchInput}
            placeholder="Rechercher par nom complet..."
            placeholderTextColor="#64748B"
            value={searchQuery}
            onChangeText={setSearchQuery}
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="search"
            onSubmitEditing={() =>
              loadFeed({
                isSearch: true,
                category: selectedCategory,
                search: searchQuery,
              })
            }
          />
          {searching && <ActivityIndicator size="small" color="#3B82F6" />}
          {searchQuery.length > 0 && (
            <TouchableOpacity
              accessibilityLabel="Effacer la recherche"
              onPress={() => setSearchQuery('')}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Ionicons name="close-circle" size={18} color="#94A3B8" />
            </TouchableOpacity>
          )}
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterScroll}
        >
          <TouchableOpacity
            style={[styles.filterChip, selectedCategory === 'all' && styles.filterChipActive]}
            onPress={() => setSelectedCategory('all')}
          >
            <Text
              style={[
                styles.filterChipText,
                selectedCategory === 'all' && styles.filterChipTextActive,
              ]}
            >
              Tous
            </Text>
          </TouchableOpacity>

          {(Object.keys(CATEGORY_CONFIG) as ObjectiveCategory[]).map((key) => {
            const cfg = CATEGORY_CONFIG[key];
            const active = selectedCategory === key;
            return (
              <TouchableOpacity
                key={key}
                style={[styles.filterChip, active && styles.filterChipActive]}
                onPress={() => setSelectedCategory(key)}
              >
                <Ionicons
                  name={cfg.icon}
                  size={13}
                  color={active ? '#FFFFFF' : '#94A3B8'}
                  style={{ marginRight: 6 }}
                />
                <Text style={[styles.filterChipText, active && styles.filterChipTextActive]}>
                  {cfg.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {loading ? (
        <View style={styles.centerState}>
          <ActivityIndicator size="large" color="#3B82F6" />
          <Text style={styles.stateText}>Chargement des profils publics...</Text>
        </View>
      ) : fetchError ? (
        <View style={styles.centerState}>
          <Ionicons name="cloud-offline-outline" size={42} color="#EF4444" />
          <Text style={styles.errorText}>{fetchError}</Text>
          <TouchableOpacity
            style={styles.retryButton}
            onPress={() =>
              loadFeed({
                category: selectedCategory,
                search: searchQuery,
              })
            }
          >
            <Text style={styles.retryButtonText}>Réessayer</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={styles.gridContainer}
          scrollEventThrottle={100}
          onLayout={(e) => {
            scrollMetricsRef.current.h = e.nativeEvent.layout.height;
            checkVisibleProfiles();
          }}
          onScroll={(e) => {
            const { contentOffset, layoutMeasurement, contentSize } = e.nativeEvent;
            scrollMetricsRef.current.y = contentOffset.y;
            scrollMetricsRef.current.h = layoutMeasurement.height;
            checkVisibleProfiles();

            const distanceFromBottom =
              contentSize.height - (contentOffset.y + layoutMeasurement.height);
            if (distanceFromBottom < 350) {
              loadMoreFeed();
            }
          }}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() =>
                loadFeed({
                  isRefresh: true,
                  category: selectedCategory,
                  search: searchQuery,
                })
              }
              tintColor="#3B82F6"
            />
          }
        >
          {profiles.length === 0 ? (
            searchQuery.trim() ? (
              <View style={[styles.centerState, { width: '100%' }]}>
                <Ionicons name="search-outline" size={44} color="#64748B" />
                <Text style={styles.stateText}>Aucun profil ne correspond à votre recherche.</Text>
              </View>
            ) : (
              <>
                <View style={styles.emptyProfilesBanner}>
                  {session ? (
                    <>
                      <Ionicons name="checkmark-done-circle-outline" size={46} color="#10B981" />
                      <Text style={styles.allSeenTitle}>Vous avez vu tous les profils !</Text>
                      <Text style={styles.stateText}>
                        {selectedCategory === 'all'
                          ? 'De nouveaux profils arrivent bientôt. En attendant, découvrez les annonces ci-dessous.'
                          : 'Essayez une autre catégorie ou consultez les annonces ci-dessous.'}
                      </Text>
                    </>
                  ) : (
                    <>
                      <Ionicons name="people-outline" size={40} color="#64748B" />
                      <Text style={styles.stateText}>
                        Aucun compte public ne correspond à ce filtre.
                      </Text>
                    </>
                  )}
                  <TouchableOpacity
                    style={styles.retryButton}
                    onPress={() =>
                      loadFeed({ isRefresh: true, category: selectedCategory, search: searchQuery })
                    }
                  >
                    <Text style={styles.retryButtonText}>Actualiser</Text>
                  </TouchableOpacity>
                </View>

                {announcements.length > 0 && (
                  <View style={{ width: '100%' }}>
                    <View style={styles.announcementsSectionHeader}>
                      <Ionicons name="megaphone" size={16} color="#F59E0B" />
                      <Text style={styles.announcementsSectionTitle}>
                        Annonces ({announcements.length})
                      </Text>
                    </View>
                    {announcements.map((ann) => (
                      <React.Fragment key={`a-only-${ann.id}`}>
                        {renderAnnouncementCard(ann)}
                      </React.Fragment>
                    ))}
                  </View>
                )}

                {loadingMore && (
                  <View style={{ paddingVertical: 20, alignItems: 'center' }}>
                    <ActivityIndicator size="small" color="#3B82F6" />
                  </View>
                )}
              </>
            )
          ) : (
            <>
              {feedEntries.map((entry) => (
                <React.Fragment key={entry.key}>
                  {entry.type === 'profile'
                    ? renderProfileCard(entry.data)
                    : renderAnnouncementCard(entry.data)}
                </React.Fragment>
              ))}

              {loadingMore && (
                <View style={{ paddingVertical: 20, alignItems: 'center' }}>
                  <ActivityIndicator size="small" color="#3B82F6" />
                </View>
              )}

              {!loadingMore &&
                !hasMoreProfiles &&
                (searchQuery.trim() || !hasMoreAnnouncements) &&
                session && (
                  <View style={styles.endOfListBox}>
                    <Ionicons name="checkmark-done-circle-outline" size={30} color="#10B981" />
                    <Text style={styles.allSeenTitle}>Vous avez parcouru tout le fil</Text>
                    <Text style={styles.stateText}>
                      Il n’y a plus de profils ni d’annonces pour le moment. Revenez bientôt !
                    </Text>
                  </View>
                )}
            </>
          )}
        </ScrollView>
      )}

      <Modal
        visible={Boolean(zoomedImageUrl)}
        animationType="fade"
        transparent
        onRequestClose={() => setZoomedImageUrl(null)}
      >
        <View style={styles.zoomOverlay}>
          <TouchableOpacity
            style={styles.zoomCloseBtn}
            onPress={() => setZoomedImageUrl(null)}
            accessibilityLabel="Fermer l'image"
          >
            <Ionicons name="close" size={26} color="#FFFFFF" />
          </TouchableOpacity>
          {zoomedImageUrl && (
            <Image
              source={{ uri: zoomedImageUrl }}
              style={styles.zoomImage}
              resizeMode="contain"
            />
          )}
        </View>
      </Modal>

      <Modal
        visible={Boolean(expandedProfile)}
        animationType="fade"
        transparent
        onRequestClose={() => setExpandedProfile(null)}
      >
        <View style={styles.expandedOverlay}>
          <View style={styles.expandedCard}>
            <View style={styles.expandedTopBar}>
              <Text style={styles.expandedHeaderTitle}>Profil complet</Text>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                {expandedProfile && (
                  <TouchableOpacity
                    style={styles.miniIconBtn}
                    onPress={() => handleShareProfile(expandedProfile)}
                  >
                    <Ionicons name="share-social-outline" size={18} color="#93C5FD" />
                  </TouchableOpacity>
                )}
                {expandedProfile && (
                  <TouchableOpacity
                    style={styles.miniIconBtn}
                    onPress={() => handleReportProfile(expandedProfile)}
                  >
                    <Ionicons name="flag-outline" size={18} color="#FCA5A5" />
                  </TouchableOpacity>
                )}
                <TouchableOpacity
                  style={styles.shrinkBtn}
                  onPress={() => setExpandedProfile(null)}
                >
                  <Ionicons name="contract-outline" size={18} color="#FFFFFF" />
                  <Text style={styles.shrinkBtnText}>Rétrécir</Text>
                </TouchableOpacity>
              </View>
            </View>

            <ScrollView showsVerticalScrollIndicator={false}>
              <View style={styles.expandedImageWrapper}>
                {expandedHasValidImg ? (
                  <Image
                    source={{ uri: expandedProfile!.avatar_url! }}
                    style={styles.expandedFullImage}
                    resizeMode="contain"
                  />
                ) : (
                  <View style={styles.expandedFallbackAvatar}>
                    <Text style={styles.expandedFallbackInitials}>{expandedInitials}</Text>
                  </View>
                )}
              </View>

              <View style={styles.expandedInfoBody}>
                <View style={styles.expandedNameRow}>
                  <Text style={styles.expandedName}>{expandedProfile?.full_name}</Text>
                  {expandedProfile?.is_verified && (
                    <Ionicons
                      name="checkmark-circle"
                      size={22}
                      color="#3B82F6"
                      style={{ marginLeft: 8 }}
                    />
                  )}
                </View>

                <View style={[styles.metaRow, { marginTop: 8 }]}>
                  {expandedCat && (
                    <View
                      style={[styles.categoryBadge, { backgroundColor: expandedCat.bg }]}
                    >
                      <Ionicons name={expandedCat.icon} size={14} color={expandedCat.color} />
                      <Text style={[styles.categoryText, { color: expandedCat.color, fontSize: 13 }]}>
                        {expandedCat.label}
                      </Text>
                    </View>
                  )}
                  {expandedProfile?.is_online && (
                    <View style={styles.onlineBadge}>
                      <View style={styles.onlineMiniDot} />
                      <Text style={styles.onlineLabelText}>En ligne</Text>
                    </View>
                  )}
                </View>

                {expandedProfile && (
                  <TouchableOpacity
                    style={styles.expandedStarsHero}
                    activeOpacity={0.85}
                    onPress={() => openInteractionsModal(expandedProfile, 'stars')}
                  >
                    <View style={styles.goldIconEmblemLarge}>
                      <Ionicons name="star" size={22} color="#FDE68A" />
                    </View>
                    <View style={{ flex: 1 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6 }}>
                        <Text style={styles.expandedStarsValue}>
                          {formatTotalStars(expandedProfile.stars_sum)}
                        </Text>
                        <Text style={styles.expandedStarsLabel}>
                          {Number(expandedProfile.stars_sum ?? 0) > 1
                            ? 'étoiles reçues'
                            : 'étoile reçue'}
                        </Text>
                      </View>
                      <Text style={styles.starsShowcaseSub}>
                        {expandedProfile.stars_count > 0
                          ? `${expandedProfile.stars_count} avis · moy. ${Number(expandedProfile.stars_avg).toFixed(1)} · ${expandedProfile.comments_count || 0} commentaires`
                          : `Aucun avis · ${expandedProfile.comments_count || 0} commentaires`}
                      </Text>
                    </View>
                    <Ionicons name="chevron-forward" size={18} color="#D4AF37" />
                  </TouchableOpacity>
                )}

                <View style={styles.expandedObjectiveBox}>
                  <Text style={styles.objectiveLabel}>OBJECTIF</Text>
                  <RenderVerifiedLinksText
                    text={
                      expandedProfile?.objective_description || 'Aucune description renseignée.'
                    }
                    isAuthorVerified={Boolean(expandedProfile?.is_verified)}
                    textStyle={styles.expandedObjectiveText}
                  />
                </View>

                {expandedProfile && (
                  <TouchableOpacity
                    style={[styles.messageButton, { marginTop: 16 }]}
                    activeOpacity={0.85}
                    onPress={() => handleOpenChat(expandedProfile)}
                  >
                    <Ionicons name="chatbubble-ellipses" size={18} color="#FFFFFF" />
                    <Text style={styles.messageButtonText}>Envoyer un message</Text>
                  </TouchableOpacity>
                )}
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>

      <Modal
        visible={Boolean(interactionsTarget)}
        animationType="slide"
        transparent
        onRequestClose={() => setInteractionsTarget(null)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalOverlay}
        >
          <View style={[styles.modalCard, { maxHeight: '85%' }]}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle} numberOfLines={1}>
                {interactionsTarget?.full_name}
              </Text>
              <TouchableOpacity onPress={() => setInteractionsTarget(null)}>
                <Ionicons name="close" size={24} color="#94A3B8" />
              </TouchableOpacity>
            </View>

            <View style={styles.tabRow}>
              <TouchableOpacity
                style={[styles.tabBtn, interactionsTab === 'comments' && styles.tabBtnActive]}
                onPress={() => setInteractionsTab('comments')}
              >
                <Text
                  style={[
                    styles.tabBtnText,
                    interactionsTab === 'comments' && styles.tabBtnTextActive,
                  ]}
                >
                  Commentaires ({interactionsTarget?.comments_count || 0})
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.tabBtn, interactionsTab === 'stars' && styles.tabBtnActive]}
                onPress={() => setInteractionsTab('stars')}
              >
                <Text
                  style={[
                    styles.tabBtnText,
                    interactionsTab === 'stars' && styles.tabBtnTextActive,
                  ]}
                >
                  Étoiles ({formatTotalStars(interactionsTarget?.stars_sum ?? 0)})
                </Text>
              </TouchableOpacity>
            </View>

            {loadingInteractions ? (
              <View style={{ paddingVertical: 36, alignItems: 'center' }}>
                <ActivityIndicator color="#3B82F6" />
              </View>
            ) : interactionsTab === 'stars' ? (
              <ScrollView style={{ maxHeight: 400 }}>
                <View style={styles.ratingSummaryBox}>
                  <View style={styles.ratingTotalBadge}>
                    <Ionicons name="star" size={22} color="#FDE68A" />
                    <Text style={styles.ratingTotalText}>
                      {formatTotalStars(interactionsTarget?.stars_sum ?? 0)}
                    </Text>
                  </View>
                  <View style={{ flex: 1, marginLeft: 14 }}>
                    <StarRow
                      value={Math.round(Number(interactionsTarget?.stars_avg || 0))}
                      size={18}
                    />
                    <Text style={styles.ratingMetaText}>
                      {Number(interactionsTarget?.stars_sum ?? 0) > 1
                        ? 'étoiles reçues'
                        : 'étoile reçue'}{' '}
                      · {interactionsTarget?.stars_count || 0} avis
                      {(interactionsTarget?.stars_count || 0) > 0
                        ? ` (moy. ${Number(interactionsTarget?.stars_avg).toFixed(1)})`
                        : ''}
                    </Text>
                  </View>
                </View>

                <View style={styles.myRatingBox}>
                  <Text style={styles.myRatingLabel}>
                    {session ? 'Votre note' : 'Connectez-vous pour noter ce profil'}
                  </Text>
                  <StarRow
                    value={interactionsTarget?.my_star || 0}
                    size={30}
                    onSelect={handleSetStar}
                    disabled={submittingStar}
                  />
                  {session && interactionsTarget?.my_star ? (
                    <TouchableOpacity onPress={handleDeleteStar} disabled={submittingStar}>
                      <Text style={styles.removeRatingText}>Retirer ma note</Text>
                    </TouchableOpacity>
                  ) : null}
                </View>

                {starsList.length === 0 ? (
                  <Text style={styles.emptyInteractionText}>Aucune note pour le moment.</Text>
                ) : (
                  starsList.map((row) => {
                    const displayName = row.user?.full_name || row.full_name || 'Utilisateur';
                    return (
                      <View key={row.id} style={styles.interactionRow}>
                        <View style={styles.smallAvatar}>
                          <Text style={styles.smallAvatarText}>
                            {displayName.slice(0, 1).toUpperCase()}
                          </Text>
                        </View>
                        <Text style={[styles.interactionAuthor, { flex: 1 }]} numberOfLines={1}>
                          {displayName}
                        </Text>
                        {row.user?.is_verified && (
                          <Ionicons
                            name="checkmark-circle"
                            size={16}
                            color="#3B82F6"
                            style={{ marginRight: 8 }}
                          />
                        )}
                        <StarRow value={row.stars} size={14} />
                      </View>
                    );
                  })
                )}
              </ScrollView>
            ) : (
              <>
                <ScrollView style={{ maxHeight: 320 }}>
                  {commentsList.length === 0 ? (
                    <Text style={styles.emptyInteractionText}>
                      Aucun commentaire. Soyez le premier à commenter.
                    </Text>
                  ) : (
                    commentsList.map((c) => {
                      const isVerifiedAuthor = Boolean(c.user?.is_verified);
                      const authorId = c.user?.id || c.author_id;
                      const displayName = c.user?.full_name || c.full_name || 'Utilisateur';
                      const isOwnComment = Boolean(session?.user?.id && session.user.id === authorId);
                      return (
                        <View key={c.id} style={styles.commentItem}>
                          <View style={styles.commentHeader}>
                            <View style={styles.smallAvatar}>
                              <Text style={styles.smallAvatarText}>
                                {displayName.slice(0, 1).toUpperCase()}
                              </Text>
                            </View>

                            <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center' }}>
                              <Text style={styles.interactionAuthor}>{displayName}</Text>
                              {isVerifiedAuthor && (
                                <Ionicons
                                  name="checkmark-circle"
                                  size={15}
                                  color="#3B82F6"
                                  style={{ marginLeft: 5 }}
                                />
                              )}
                            </View>

                            {isOwnComment && (
                              <TouchableOpacity onPress={() => handleDeleteComment(c.id)}>
                                <Ionicons name="trash-outline" size={16} color="#EF4444" />
                              </TouchableOpacity>
                            )}
                          </View>

                          <RenderVerifiedLinksText
                            text={c.content}
                            isAuthorVerified={isVerifiedAuthor}
                            textStyle={styles.commentBody}
                          />

                          {session && (
                            <TouchableOpacity
                              style={styles.replyBtn}
                              onPress={() => setReplyTarget(c)}
                            >
                              <Text style={styles.replyBtnText}>Répondre</Text>
                            </TouchableOpacity>
                          )}

                          {(c.replies || []).map((r) => {
                            const replyVerified = Boolean(r.user?.is_verified);
                            const replyAuthorId = r.user?.id || r.author_id;
                            const replyName = r.user?.full_name || r.full_name || 'Utilisateur';
                            const isOwnReply = Boolean(
                              session?.user?.id && session.user.id === replyAuthorId
                            );
                            return (
                              <View key={r.id} style={styles.replyItem}>
                                <View
                                  style={{
                                    flexDirection: 'row',
                                    alignItems: 'center',
                                    justifyContent: 'space-between',
                                    marginBottom: 4,
                                  }}
                                >
                                  <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1 }}>
                                    <Text style={styles.replyAuthor}>{replyName}</Text>
                                    {replyVerified && (
                                      <Ionicons
                                        name="checkmark-circle"
                                        size={14}
                                        color="#3B82F6"
                                        style={{ marginLeft: 4 }}
                                      />
                                    )}
                                  </View>
                                  {isOwnReply && (
                                    <TouchableOpacity onPress={() => handleDeleteReply(c.id, r.id)}>
                                      <Ionicons name="trash-outline" size={15} color="#EF4444" />
                                    </TouchableOpacity>
                                  )}
                                </View>
                                <RenderVerifiedLinksText
                                  text={r.content}
                                  isAuthorVerified={replyVerified}
                                  textStyle={styles.commentBody}
                                />
                              </View>
                            );
                          })}
                        </View>
                      );
                    })
                  )}
                </ScrollView>

                {session ? (
                  <View>
                    {replyTarget && (
                      <View style={styles.replyChip}>
                        <Text style={styles.replyChipText} numberOfLines={1}>
                          Réponse à {replyTarget.user?.full_name || replyTarget.full_name || 'Utilisateur'}
                        </Text>
                        <TouchableOpacity onPress={() => setReplyTarget(null)}>
                          <Ionicons name="close-circle" size={18} color="#94A3B8" />
                        </TouchableOpacity>
                      </View>
                    )}
                    <View style={styles.commentComposer}>
                      <TextInput
                        style={styles.commentInput}
                        placeholder={
                          replyTarget ? 'Écrire une réponse...' : 'Écrire un commentaire...'
                        }
                        placeholderTextColor="#64748B"
                        value={commentInput}
                        onChangeText={setCommentInput}
                        multiline
                      />
                      <TouchableOpacity
                        style={styles.sendCommentBtn}
                        onPress={handleSendComment}
                        disabled={submittingComment}
                      >
                        {submittingComment ? (
                          <ActivityIndicator size="small" color="#FFFFFF" />
                        ) : (
                          <Ionicons name="send" size={18} color="#FFFFFF" />
                        )}
                      </TouchableOpacity>
                    </View>
                  </View>
                ) : (
                  <TouchableOpacity
                    style={styles.loginToCommentBtn}
                    onPress={() => {
                      setInteractionsTarget(null);
                      openAuthModal('login', null);
                    }}
                  >
                    <Text style={styles.loginToCommentText}>
                      Connectez-vous pour noter ou commenter
                    </Text>
                  </TouchableOpacity>
                )}
              </>
            )}
          </View>
        </KeyboardAvoidingView>
      </Modal>

      <Modal
        visible={Boolean(announcementTarget)}
        animationType="slide"
        transparent
        onRequestClose={() => setAnnouncementTarget(null)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalOverlay}
        >
          <View style={[styles.modalCard, { maxHeight: '85%' }]}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle} numberOfLines={1}>
                {announcementTarget?.title || 'Annonce'}
              </Text>
              <TouchableOpacity onPress={() => setAnnouncementTarget(null)}>
                <Ionicons name="close" size={24} color="#94A3B8" />
              </TouchableOpacity>
            </View>

            {announcementTarget && (
              <TouchableOpacity
                style={[styles.commentStatPill, { alignSelf: 'flex-start', marginBottom: 12 }]}
                disabled={Boolean(likingAnnouncementIds[announcementTarget.id])}
                onPress={() => handleToggleAnnouncementLike(announcementTarget)}
              >
                <Ionicons
                  name={announcementTarget.liked_by_me ? 'heart' : 'heart-outline'}
                  size={20}
                  color={announcementTarget.liked_by_me ? '#EF4444' : '#94A3B8'}
                />
                <Text style={styles.statText}>
                  {announcementTarget.liked_by_me ? 'Retirer mon like' : 'Liker'}
                </Text>
              </TouchableOpacity>
            )}

            <View style={styles.tabRow}>
              <TouchableOpacity
                style={[styles.tabBtn, announcementTab === 'comments' && styles.tabBtnActive]}
                onPress={() => setAnnouncementTab('comments')}
              >
                <Text
                  style={[
                    styles.tabBtnText,
                    announcementTab === 'comments' && styles.tabBtnTextActive,
                  ]}
                >
                  Commentaires ({announcementTarget?.comments_count || 0})
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.tabBtn, announcementTab === 'likes' && styles.tabBtnActive]}
                onPress={() => setAnnouncementTab('likes')}
              >
                <Text
                  style={[
                    styles.tabBtnText,
                    announcementTab === 'likes' && styles.tabBtnTextActive,
                  ]}
                >
                  Likes ({announcementTarget?.likes_count || 0})
                </Text>
              </TouchableOpacity>
            </View>

            {loadingAnnouncementInteractions ? (
              <View style={{ paddingVertical: 36, alignItems: 'center' }}>
                <ActivityIndicator color="#3B82F6" />
              </View>
            ) : announcementTab === 'likes' ? (
              <ScrollView style={{ maxHeight: 380 }}>
                {announcementLikesList.length === 0 ? (
                  <Text style={styles.emptyInteractionText}>Aucun like pour le moment.</Text>
                ) : (
                  announcementLikesList.map((row) => {
                    const displayName = row.user?.full_name || row.full_name || 'Utilisateur';
                    return (
                      <View key={row.id} style={styles.interactionRow}>
                        <View style={styles.smallAvatar}>
                          <Text style={styles.smallAvatarText}>
                            {displayName.slice(0, 1).toUpperCase()}
                          </Text>
                        </View>
                        <Text style={[styles.interactionAuthor, { flex: 1 }]} numberOfLines={1}>
                          {displayName}
                        </Text>
                        {row.user?.is_verified && (
                          <Ionicons
                            name="checkmark-circle"
                            size={16}
                            color="#3B82F6"
                            style={{ marginRight: 8 }}
                          />
                        )}
                        <Ionicons name="heart" size={16} color="#EF4444" />
                      </View>
                    );
                  })
                )}
              </ScrollView>
            ) : (
              <>
                <ScrollView style={{ maxHeight: 320 }}>
                  {announcementCommentsList.length === 0 ? (
                    <Text style={styles.emptyInteractionText}>
                      Aucun commentaire sur cette annonce.
                    </Text>
                  ) : (
                    announcementCommentsList.map((c) => {
                      const isVerifiedAuthor = Boolean(c.user?.is_verified);
                      const authorId = c.user?.id || c.author_id;
                      const displayName = c.user?.full_name || c.full_name || 'Utilisateur';
                      const isOwnComment = Boolean(session?.user?.id && session.user.id === authorId);
                      return (
                        <View key={c.id} style={styles.commentItem}>
                          <View style={styles.commentHeader}>
                            <View style={styles.smallAvatar}>
                              <Text style={styles.smallAvatarText}>
                                {displayName.slice(0, 1).toUpperCase()}
                              </Text>
                            </View>

                            <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center' }}>
                              <Text style={styles.interactionAuthor}>{displayName}</Text>
                              {isVerifiedAuthor && (
                                <Ionicons
                                  name="checkmark-circle"
                                  size={15}
                                  color="#3B82F6"
                                  style={{ marginLeft: 5 }}
                                />
                              )}
                            </View>

                            {isOwnComment && (
                              <TouchableOpacity
                                onPress={() => handleDeleteAnnouncementComment(c.id)}
                              >
                                <Ionicons name="trash-outline" size={16} color="#EF4444" />
                              </TouchableOpacity>
                            )}
                          </View>

                          <RenderVerifiedLinksText
                            text={c.content}
                            isAuthorVerified={isVerifiedAuthor}
                            textStyle={styles.commentBody}
                          />

                          {session && (
                            <TouchableOpacity
                              style={styles.replyBtn}
                              onPress={() => setAnnouncementReplyTarget(c)}
                            >
                              <Text style={styles.replyBtnText}>Répondre</Text>
                            </TouchableOpacity>
                          )}

                          {(c.replies || []).map((r) => {
                            const replyVerified = Boolean(r.user?.is_verified);
                            const replyAuthorId = r.user?.id || r.author_id;
                            const replyName = r.user?.full_name || r.full_name || 'Utilisateur';
                            const isOwnReply = Boolean(
                              session?.user?.id && session.user.id === replyAuthorId
                            );
                            return (
                              <View key={r.id} style={styles.replyItem}>
                                <View
                                  style={{
                                    flexDirection: 'row',
                                    alignItems: 'center',
                                    justifyContent: 'space-between',
                                    marginBottom: 4,
                                  }}
                                >
                                  <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1 }}>
                                    <Text style={styles.replyAuthor}>{replyName}</Text>
                                    {replyVerified && (
                                      <Ionicons
                                        name="checkmark-circle"
                                        size={14}
                                        color="#3B82F6"
                                        style={{ marginLeft: 4 }}
                                      />
                                    )}
                                  </View>
                                  {isOwnReply && (
                                    <TouchableOpacity
                                      onPress={() => handleDeleteAnnouncementReply(c.id, r.id)}
                                    >
                                      <Ionicons name="trash-outline" size={15} color="#EF4444" />
                                    </TouchableOpacity>
                                  )}
                                </View>
                                <RenderVerifiedLinksText
                                  text={r.content}
                                  isAuthorVerified={replyVerified}
                                  textStyle={styles.commentBody}
                                />
                              </View>
                            );
                          })}
                        </View>
                      );
                    })
                  )}
                </ScrollView>

                {session ? (
                  <View>
                    {announcementReplyTarget && (
                      <View style={styles.replyChip}>
                        <Text style={styles.replyChipText} numberOfLines={1}>
                          Réponse à{' '}
                          {announcementReplyTarget.user?.full_name ||
                            announcementReplyTarget.full_name ||
                            'Utilisateur'}
                        </Text>
                        <TouchableOpacity onPress={() => setAnnouncementReplyTarget(null)}>
                          <Ionicons name="close-circle" size={18} color="#94A3B8" />
                        </TouchableOpacity>
                      </View>
                    )}
                    <View style={styles.commentComposer}>
                      <TextInput
                        style={styles.commentInput}
                        placeholder={
                          announcementReplyTarget
                            ? 'Écrire une réponse...'
                            : 'Écrire un commentaire...'
                        }
                        placeholderTextColor="#64748B"
                        value={announcementCommentInput}
                        onChangeText={setAnnouncementCommentInput}
                        multiline
                      />
                      <TouchableOpacity
                        style={styles.sendCommentBtn}
                        onPress={handleSendAnnouncementComment}
                        disabled={submittingAnnouncementComment}
                      >
                        {submittingAnnouncementComment ? (
                          <ActivityIndicator size="small" color="#FFFFFF" />
                        ) : (
                          <Ionicons name="send" size={18} color="#FFFFFF" />
                        )}
                      </TouchableOpacity>
                    </View>
                  </View>
                ) : (
                  <TouchableOpacity
                    style={styles.loginToCommentBtn}
                    onPress={() => {
                      setAnnouncementTarget(null);
                      openAuthModal('login', null);
                    }}
                  >
                    <Text style={styles.loginToCommentText}>
                      Connectez-vous pour liker ou commenter
                    </Text>
                  </TouchableOpacity>
                )}
              </>
            )}
          </View>
        </KeyboardAvoidingView>
      </Modal>

      <AuthModal
        visible={authModalVisible}
        initialMode={authInitialMode}
        initialAccountType={authInitialAccountType}
        pendingChatTarget={pendingChatTarget}
        onClose={() => setAuthModalVisible(false)}
        onLoginSuccess={handleAuthLoginSuccess}
      />

      <Modal
        visible={Boolean(reportTarget)}
        animationType="fade"
        transparent
        onRequestClose={() => setReportTarget(null)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Confirmer le signalement</Text>
              <TouchableOpacity onPress={() => setReportTarget(null)}>
                <Ionicons name="close" size={24} color="#94A3B8" />
              </TouchableOpacity>
            </View>

            <Text style={styles.helperText}>
              Êtes-vous sûr de vouloir signaler le profil de{' '}
              <Text style={styles.emailHighlight}>{reportTarget?.full_name}</Text> ?
              À partir de 3 signalements, ce profil sera automatiquement masqué.
            </Text>

            <View style={{ flexDirection: 'row', gap: 10, marginTop: 10 }}>
              <TouchableOpacity
                style={[styles.detailsButton, { flex: 1 }]}
                onPress={() => setReportTarget(null)}
                disabled={reportLoading}
              >
                <Text style={styles.detailsButtonText}>Annuler</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.messageButton, { flex: 1, backgroundColor: '#EF4444' }]}
                onPress={confirmReportProfile}
                disabled={reportLoading}
              >
                {reportLoading ? (
                  <ActivityIndicator color="#FFFFFF" size="small" />
                ) : (
                  <Text style={styles.messageButtonText}>Oui, signaler</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#060C1F',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 14,
    backgroundColor: '#0A153A',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(212, 175, 55, 0.18)',
  },
  brandTitle: {
    fontSize: 20,
    fontWeight: '900',
    color: '#FFFFFF',
    letterSpacing: 1.4,
  },
  brandSubtitle: {
    fontSize: 11,
    color: '#D4AF37',
    fontWeight: '700',
    letterSpacing: 0.4,
    marginTop: 1,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  loginBtn: {
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.3)',
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
  },
  loginBtnText: {
    color: '#E2E8F0',
    fontSize: 13,
    fontWeight: '600',
  },
  registerBtn: {
    backgroundColor: '#3B82F6',
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: 10,
  },
  registerBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  iconActionBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(59, 130, 246, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(59, 130, 246, 0.35)',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  headerUnreadDot: {
    position: 'absolute',
    top: -4,
    right: -4,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: '#EF4444',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
    borderWidth: 1.5,
    borderColor: '#0A153A',
  },
  headerUnreadText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
  },
  headerAvatarImg: {
    width: 36,
    height: 36,
    borderRadius: 18,
  },
  logoutIconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(239, 68, 68, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.3)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterBar: {
    paddingVertical: 12,
    backgroundColor: '#08102C',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.06)',
  },
  filterScroll: {
    paddingHorizontal: 16,
    gap: 8,
  },
  filterChip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.09)',
  },
  filterChipActive: {
    backgroundColor: '#3B82F6',
    borderColor: '#60A5FA',
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 16,
    marginBottom: 10,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: '#060C1F',
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.2)',
  },
  searchInput: {
    flex: 1,
    paddingVertical: 10,
    color: '#FFFFFF',
    fontSize: 14,
  },
  filterChipText: {
    color: '#94A3B8',
    fontSize: 13,
    fontWeight: '600',
  },
  filterChipTextActive: {
    color: '#FFFFFF',
  },
  gridContainer: {
    paddingHorizontal: 14,
    paddingTop: 14,
    paddingBottom: 40,
    gap: 14,
  },
  profileCard: {
    width: '100%',
    backgroundColor: '#0B163C',
    borderRadius: 20,
    padding: 18,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  headerUtilityIcons: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  itemAvatar: {
    width: 58,
    height: 58,
    borderRadius: 29,
    borderWidth: 2,
    backgroundColor: 'rgba(59, 130, 246, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 13,
    position: 'relative',
  },
  avatarImage: {
    width: '100%',
    height: '100%',
    borderRadius: 28,
  },
  avatarText: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '800',
  },
  onlineDotCard: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: '#10B981',
    borderWidth: 2.5,
    borderColor: '#0B163C',
  },
  identityBlock: {
    flex: 1,
    paddingRight: 6,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
  },
  itemName: {
    fontSize: 18,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: -0.3,
    flexShrink: 1,
  },
  verifiedIcon: {
    marginLeft: 5,
  },
  newBadge: {
    marginLeft: 7,
    backgroundColor: 'rgba(16, 185, 129, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(16, 185, 129, 0.6)',
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
  newBadgeText: {
    color: '#6EE7B7',
    fontSize: 10,
    fontWeight: '700',
  },
  itemMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 5,
  },
  inlineCatPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  itemCategory: {
    fontSize: 12,
    fontWeight: '700',
  },
  onlineBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  onlineMiniDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#10B981',
  },
  onlineLabelText: {
    color: '#34D399',
    fontSize: 11,
    fontWeight: '700',
  },
  ghostBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  starsShowcaseStrip: {
    marginTop: 14,
    paddingVertical: 11,
    paddingHorizontal: 13,
    borderRadius: 14,
    backgroundColor: 'rgba(212, 175, 55, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(212, 175, 55, 0.34)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  starsShowcaseLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    flex: 1,
  },
  goldIconEmblem: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: 'rgba(212, 175, 55, 0.2)',
    borderWidth: 1,
    borderColor: 'rgba(253, 230, 138, 0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  goldIconEmblemLarge: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: 'rgba(212, 175, 55, 0.22)',
    borderWidth: 1,
    borderColor: 'rgba(253, 230, 138, 0.5)',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  starsShowcaseValue: {
    color: '#FDE68A',
    fontSize: 20,
    fontWeight: '900',
    letterSpacing: -0.3,
  },
  starsShowcaseUnit: {
    color: '#EAB308',
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  starsShowcaseSub: {
    color: '#CBD5E1',
    fontSize: 11,
    fontWeight: '500',
    marginTop: 1,
  },
  ratePillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: 'rgba(6, 12, 31, 0.65)',
    borderWidth: 1,
    borderColor: 'rgba(251, 191, 36, 0.38)',
  },
  ratePillText: {
    color: '#FDE68A',
    fontSize: 12,
    fontWeight: '700',
  },
  itemObjective: {
    marginTop: 14,
    paddingLeft: 12,
    borderLeftWidth: 2.5,
  },
  itemObjectiveLabel: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.1,
    textTransform: 'uppercase',
    marginBottom: 4,
  },
  itemObjectiveText: {
    fontSize: 14,
    lineHeight: 22,
    color: '#E2E8F0',
  },
  itemFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 16,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.06)',
  },
  itemStats: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  commentStatPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  statText: {
    color: '#CBD5E1',
    fontSize: 13,
    fontWeight: '700',
  },
  statSubText: {
    color: '#94A3B8',
    fontSize: 12,
    fontWeight: '600',
  },
  itemActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  expandIconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemMessageBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: '#3B82F6',
    borderRadius: 999,
    paddingHorizontal: 18,
    paddingVertical: 10,
  },
  itemMessageText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  announcementCard: {
    width: '100%',
    paddingVertical: 18,
    paddingHorizontal: 18,
    borderRadius: 20,
    backgroundColor: 'rgba(245, 158, 11, 0.07)',
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.3)',
  },
  announcementHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 10,
  },
  announcementBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: 'rgba(245, 158, 11, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.45)',
  },
  announcementBadgeText: {
    color: '#FBBF24',
    fontSize: 10,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.7,
  },
  announcementAuthorName: {
    color: '#E2E8F0',
    fontSize: 13,
    fontWeight: '700',
    flexShrink: 1,
  },
  announcementTitle: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '800',
    marginBottom: 6,
  },
  announcementBody: {
    color: '#E2E8F0',
    fontSize: 14,
    lineHeight: 21,
  },
  announcementImagesContainer: {
    marginTop: 14,
    gap: 12,
  },
  announcementImageFrame: {
    width: '100%',
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: '#040918',
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.22)',
  },
  announcementFullImage: {
    width: '100%',
    maxHeight: 520,
  },
  announcementVideoBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: 'rgba(245, 158, 11, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.35)',
  },
  announcementVideoText: {
    color: '#FCD34D',
    fontSize: 13,
    fontWeight: '700',
  },
  announcementLinkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 12,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: 'rgba(59, 130, 246, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(59, 130, 246, 0.35)',
  },
  announcementLinkText: {
    color: '#93C5FD',
    fontSize: 13,
    fontWeight: '700',
    flex: 1,
  },
  allSeenTitle: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '800',
    marginTop: 12,
    textAlign: 'center',
  },
  emptyProfilesBanner: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 28,
    paddingHorizontal: 22,
    borderRadius: 20,
    backgroundColor: '#0B163C',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  announcementsSectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 6,
    paddingTop: 18,
    paddingBottom: 10,
  },
  announcementsSectionTitle: {
    color: '#FBBF24',
    fontSize: 13,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.7,
  },
  endOfListBox: {
    width: '100%',
    alignItems: 'center',
    paddingVertical: 28,
    paddingHorizontal: 24,
  },
  zoomOverlay: {
    flex: 1,
    backgroundColor: 'rgba(2, 6, 16, 0.96)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 12,
  },
  zoomCloseBtn: {
    position: 'absolute',
    top: 24,
    right: 20,
    zIndex: 10,
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  zoomImage: {
    width: '100%',
    height: '88%',
  },
  expandedOverlay: {
    flex: 1,
    backgroundColor: 'rgba(3, 7, 18, 0.94)',
    justifyContent: 'center',
    padding: 14,
  },
  expandedCard: {
    backgroundColor: '#0B163C',
    borderRadius: 24,
    maxHeight: '92%',
    maxWidth: 680,
    width: '100%',
    alignSelf: 'center',
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(212, 175, 55, 0.35)',
  },
  expandedTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#060C1F',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.08)',
  },
  expandedHeaderTitle: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
  },
  miniIconBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  shrinkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(59, 130, 246, 0.22)',
    borderWidth: 1,
    borderColor: '#3B82F6',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
  },
  shrinkBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  expandedImageWrapper: {
    width: '100%',
    height: 340,
    backgroundColor: '#040918',
    alignItems: 'center',
    justifyContent: 'center',
  },
  expandedFullImage: {
    width: '100%',
    height: '100%',
  },
  expandedFallbackAvatar: {
    width: 140,
    height: 140,
    borderRadius: 70,
    backgroundColor: 'rgba(59, 130, 246, 0.2)',
    borderWidth: 2,
    borderColor: '#D4AF37',
    alignItems: 'center',
    justifyContent: 'center',
  },
  expandedFallbackInitials: {
    color: '#FFFFFF',
    fontSize: 48,
    fontWeight: '800',
  },
  expandedInfoBody: {
    padding: 18,
  },
  expandedNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  expandedName: {
    color: '#FFFFFF',
    fontSize: 23,
    fontWeight: '800',
    flexShrink: 1,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  categoryBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    gap: 5,
  },
  categoryText: {
    fontSize: 12,
    fontWeight: '700',
  },
  expandedStarsHero: {
    marginTop: 16,
    padding: 14,
    borderRadius: 16,
    backgroundColor: 'rgba(212, 175, 55, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(212, 175, 55, 0.4)',
    flexDirection: 'row',
    alignItems: 'center',
  },
  expandedStarsValue: {
    color: '#FDE68A',
    fontSize: 26,
    fontWeight: '900',
  },
  expandedStarsLabel: {
    color: '#EAB308',
    fontSize: 13,
    fontWeight: '700',
  },
  expandedObjectiveBox: {
    marginTop: 14,
    padding: 14,
    borderRadius: 14,
    backgroundColor: 'rgba(6, 12, 31, 0.72)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  objectiveLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: '#D4AF37',
    letterSpacing: 1,
    marginBottom: 5,
  },
  expandedObjectiveText: {
    color: '#F1F5F9',
    fontSize: 15,
    lineHeight: 22,
  },
  detailsButton: {
    backgroundColor: 'rgba(255, 255, 255, 0.07)',
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.25)',
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  detailsButtonText: {
    color: '#E2E8F0',
    fontSize: 14,
    fontWeight: '700',
  },
  messageButton: {
    backgroundColor: '#3B82F6',
    borderRadius: 12,
    paddingVertical: 13,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  messageButtonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  centerState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  stateText: {
    color: '#94A3B8',
    fontSize: 14,
    marginTop: 10,
    textAlign: 'center',
  },
  errorText: {
    color: '#FCA5A5',
    fontSize: 14,
    marginTop: 10,
    textAlign: 'center',
  },
  retryButton: {
    marginTop: 14,
    backgroundColor: '#3B82F6',
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 10,
  },
  retryButtonText: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(3, 7, 18, 0.84)',
    justifyContent: 'center',
    padding: 16,
  },
  modalCard: {
    backgroundColor: '#0B163C',
    borderRadius: 22,
    padding: 20,
    maxHeight: '90%',
    maxWidth: 480,
    width: '100%',
    alignSelf: 'center',
    borderWidth: 1,
    borderColor: 'rgba(212, 175, 55, 0.25)',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#FFFFFF',
    flex: 1,
    paddingRight: 8,
  },
  tabRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 14,
  },
  tabBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: '#060C1F',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.18)',
  },
  tabBtnActive: {
    backgroundColor: 'rgba(59, 130, 246, 0.2)',
    borderColor: '#3B82F6',
  },
  tabBtnText: {
    color: '#94A3B8',
    fontSize: 13,
    fontWeight: '700',
  },
  tabBtnTextActive: {
    color: '#FFFFFF',
  },
  ratingSummaryBox: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    borderRadius: 16,
    backgroundColor: 'rgba(212, 175, 55, 0.09)',
    borderWidth: 1,
    borderColor: 'rgba(212, 175, 55, 0.35)',
    marginBottom: 10,
  },
  ratingTotalBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 14,
    backgroundColor: 'rgba(212, 175, 55, 0.18)',
    borderWidth: 1,
    borderColor: 'rgba(253, 230, 138, 0.45)',
  },
  ratingTotalText: {
    color: '#FDE68A',
    fontSize: 28,
    fontWeight: '900',
    letterSpacing: -0.5,
  },
  ratingMetaText: {
    color: '#CBD5E1',
    fontSize: 12,
    fontWeight: '600',
    marginTop: 5,
  },
  myRatingBox: {
    alignItems: 'flex-start',
    gap: 10,
    paddingVertical: 14,
    marginBottom: 6,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  myRatingLabel: {
    color: '#CBD5E1',
    fontSize: 13,
    fontWeight: '700',
  },
  removeRatingText: {
    color: '#FCA5A5',
    fontSize: 13,
    fontWeight: '600',
  },
  emptyInteractionText: {
    color: '#94A3B8',
    fontSize: 13,
    textAlign: 'center',
    paddingVertical: 24,
  },
  interactionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.06)',
  },
  smallAvatar: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(59, 130, 246, 0.25)',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
    overflow: 'hidden',
  },
  smallAvatarText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  interactionAuthor: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  commentItem: {
    backgroundColor: 'rgba(6, 12, 31, 0.7)',
    borderRadius: 14,
    padding: 12,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.06)',
  },
  commentHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 6,
  },
  commentBody: {
    color: '#E2E8F0',
    fontSize: 13,
    lineHeight: 19,
  },
  verifiedLink: {
    color: '#60A5FA',
    textDecorationLine: 'underline',
    fontWeight: '700',
  },
  replyBtn: {
    alignSelf: 'flex-start',
    marginTop: 8,
    paddingVertical: 2,
  },
  replyBtnText: {
    color: '#93C5FD',
    fontSize: 12,
    fontWeight: '700',
  },
  replyItem: {
    marginTop: 10,
    marginLeft: 12,
    paddingLeft: 10,
    borderLeftWidth: 2,
    borderLeftColor: 'rgba(148, 163, 184, 0.25)',
  },
  replyAuthor: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  replyChip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: 'rgba(59, 130, 246, 0.15)',
  },
  replyChipText: {
    color: '#93C5FD',
    fontSize: 12,
    fontWeight: '600',
    flex: 1,
    paddingRight: 8,
  },
  commentComposer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.08)',
  },
  commentInput: {
    flex: 1,
    backgroundColor: '#060C1F',
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.25)',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: '#FFFFFF',
    fontSize: 14,
    maxHeight: 90,
  },
  sendCommentBtn: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: '#3B82F6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  loginToCommentBtn: {
    marginTop: 12,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: 'rgba(59, 130, 246, 0.18)',
    borderWidth: 1,
    borderColor: '#3B82F6',
    alignItems: 'center',
  },
  loginToCommentText: {
    color: '#93C5FD',
    fontSize: 13,
    fontWeight: '700',
  },
  helperText: {
    color: '#CBD5E1',
    fontSize: 13,
    lineHeight: 19,
    marginBottom: 14,
  },
  emailHighlight: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
});
