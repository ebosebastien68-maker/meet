// components/FeedScreen.tsx — MEET
import React, { useState, useCallback, useEffect, useRef, useMemo } from 'react';
import {
  StyleSheet,
  Text,
  View,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  TextInput,
  Platform,
  SafeAreaView,
  StatusBar,
  ScrollView,
  Alert,
  Image,
  Modal,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { useRouter, useFocusEffect } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { API_BASE_URL } from '../lib/api';
import i18next from '../i18n';
import {
  SUPPORTED_LANGUAGES,
  AppLanguage,
  saveStoredLanguage,
} from '../services/storage';
import AuthModal, {
  CATEGORY_CONFIG,
  ObjectiveCategory,
  AccountType,
  AuthSession,
} from '../components/AuthModal';
import ProfileCard, {
  PublicProfile,
  callProfilesApi,
  notifyInfo,
} from '../components/ProfileCard';
import AnnouncementCard, { AnnouncementItem } from '../components/AnnouncementCard';

const SESSION_STORAGE_KEY = '@new_relation_user_session';
const FEED_CACHE_PREFIX = '@meet_feed_cache_v1';
const FEED_CACHE_TTL_MS = 5 * 60 * 1000;
const SEARCH_DEBOUNCE_MS = 350;

const PROFILES_PAGE_SIZE = 15;
const ANNOUNCEMENTS_PAGE_SIZE = 10;
const ANNOUNCEMENT_INTERVAL = 3;

const CARD_GAP = 14;

const LANGUAGE_LABELS: Record<AppLanguage, string> = {
  fr: 'Français',
  en: 'English',
  es: 'Español',
  pt: 'Português',
};

type FeedEntry =
  | { type: 'profile'; key: string; data: PublicProfile }
  | { type: 'announcement'; key: string; data: AnnouncementItem };

interface FeedCachePayload {
  profiles: PublicProfile[];
  announcements: AnnouncementItem[];
  hasMoreProfiles: boolean;
  hasMoreAnnouncements: boolean;
  profilesOffset: number;
  announcementsOffset: number;
  savedAt: number;
}

const memoryFeedCache = new Map<string, FeedCachePayload>();

function buildCacheKey(userId: string | null, category: ObjectiveCategory | 'all') {
  return `${FEED_CACHE_PREFIX}:${userId ?? 'guest'}:${category}`;
}

async function readFeedCache(key: string): Promise<FeedCachePayload | null> {
  const inMemory = memoryFeedCache.get(key);
  if (inMemory) return inMemory;
  try {
    const raw = await AsyncStorage.getItem(key);
    if (!raw) return null;
    const parsed: FeedCachePayload = JSON.parse(raw);
    if (Array.isArray(parsed?.profiles) && Array.isArray(parsed?.announcements)) {
      memoryFeedCache.set(key, parsed);
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

async function writeFeedCache(key: string, payload: FeedCachePayload) {
  memoryFeedCache.set(key, payload);
  try {
    await AsyncStorage.setItem(key, JSON.stringify(payload));
  } catch {
    // Ignorer
  }
}

async function clearUserFeedCache(userId: string | null) {
  const prefix = `${FEED_CACHE_PREFIX}:${userId ?? 'guest'}:`;
  for (const k of Array.from(memoryFeedCache.keys())) {
    if (k.startsWith(prefix)) memoryFeedCache.delete(k);
  }
  try {
    const allKeys = await AsyncStorage.getAllKeys();
    const toRemove = allKeys.filter((k) => k.startsWith(prefix));
    if (toRemove.length > 0) await AsyncStorage.multiRemove(toRemove);
  } catch {
    // Ignorer
  }
}

export default function FeedScreen() {
  const router = useRouter();
  const { t, i18n } = useTranslation();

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

  const [authModalVisible, setAuthModalVisible] = useState<boolean>(false);
  const [authInitialMode, setAuthInitialMode] = useState<'login' | 'register'>('register');
  const [authInitialAccountType, setAuthInitialAccountType] = useState<AccountType>('public');
  const [pendingChatTarget, setPendingChatTarget] = useState<PublicProfile | null>(null);

  const [langModalVisible, setLangModalVisible] = useState<boolean>(false);

  const requestSeqRef = useRef<number>(0);
  const hasMountedRef = useRef<boolean>(false);
  const loadingMoreRef = useRef<boolean>(false);
  const profilesOffsetRef = useRef<number>(0);
  const announcementsOffsetRef = useRef<number>(0);
  const hasDataRef = useRef<boolean>(false);
  const activeUserIdRef = useRef<string | null>(null);

  useEffect(() => {
    hasDataRef.current = profiles.length > 0 || announcements.length > 0;
  }, [profiles.length, announcements.length]);

  const handleSelectLanguage = async (lang: AppLanguage) => {
    setLangModalVisible(false);
    if (lang === i18n.language) return;
    await i18next.changeLanguage(lang);
    await saveStoredLanguage(lang);
    if (session?.access_token) {
      try {
        const updatedSession: AuthSession = {
          ...session,
          profile: session.profile ? { ...session.profile, language: lang } : session.profile,
        };
        setSession(updatedSession);
        await AsyncStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(updatedSession));
        await fetch(`${API_BASE_URL}/profile`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${session.access_token}`,
          },
          body: JSON.stringify({ action: 'update', language: lang }),
        });
      } catch {
        // Ignorer
      }
    }
  };

  const applyCachePayload = useCallback((cached: FeedCachePayload) => {
    setProfiles(cached.profiles);
    setAnnouncements(cached.announcements);
    setHasMoreProfiles(cached.hasMoreProfiles);
    setHasMoreAnnouncements(cached.hasMoreAnnouncements);
    profilesOffsetRef.current = cached.profilesOffset;
    announcementsOffsetRef.current = cached.announcementsOffset;
    setFetchError(null);
    setLoading(false);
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
    } catch {
      // Ignorer
    }
  }, []);

  const syncSessionFromStorage = useCallback(async (): Promise<AuthSession | null> => {
    try {
      const stored = await AsyncStorage.getItem(SESSION_STORAGE_KEY);
      if (stored) {
        const parsed: AuthSession = JSON.parse(stored);
        if (parsed?.access_token && parsed?.user?.id) {
          setSession(parsed);
          activeUserIdRef.current = parsed.user.id;
          return parsed;
        }
      }
      setSession(null);
      activeUserIdRef.current = null;
      return null;
    } catch {
      return null;
    }
  }, []);

  const persistSession = async (newSession: AuthSession) => {
    setSession(newSession);
    activeUserIdRef.current = newSession.user.id;
    try {
      await AsyncStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(newSession));
    } catch {
      // Ignorer
    }
  };

  const loadFeed = useCallback(
    async (options?: {
      isRefresh?: boolean;
      isSearch?: boolean;
      overrideToken?: string | null;
      overrideUserId?: string | null;
      category?: ObjectiveCategory | 'all';
      search?: string;
    }) => {
      const seq = ++requestSeqRef.current;
      const isRefresh = Boolean(options?.isRefresh);
      const isSearch = Boolean(options?.isSearch);
      const activeCategory = options?.category ?? selectedCategory;
      const activeSearch = (options?.search ?? searchQuery).trim();
      const activeToken =
        options?.overrideToken !== undefined ? options.overrideToken : session?.access_token ?? null;
      const activeUserId =
        options?.overrideUserId !== undefined
          ? options.overrideUserId
          : activeToken
          ? activeUserIdRef.current ?? session?.user?.id ?? null
          : null;

      const cacheKey = !activeSearch ? buildCacheKey(activeUserId, activeCategory) : null;
      let showedCache = false;

      if (!isRefresh && cacheKey) {
        const cached = await readFeedCache(cacheKey);
        if (seq !== requestSeqRef.current) return;
        if (cached) {
          applyCachePayload(cached);
          showedCache = true;
          const isFresh = Date.now() - cached.savedAt < FEED_CACHE_TTL_MS;
          if (isFresh) {
            if (activeToken) fetchUnreadCount(activeToken);
            return;
          }
        }
      }

      if (isRefresh) {
        setRefreshing(true);
      } else if (isSearch || showedCache) {
        setSearching(true);
      } else if (!hasDataRef.current) {
        setLoading(true);
      } else {
        setSearching(true);
      }

      setFetchError(null);

      try {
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
          throw new Error(profilesRes.json.error || t('feed.errors.load_profiles'));
        }

        if (seq !== requestSeqRef.current) return;

        const newProfiles: PublicProfile[] = profilesRes.json.profiles || [];
        const newAnnouncements: AnnouncementItem[] = announcementsRes.ok
          ? announcementsRes.json.announcements || []
          : [];
        const nextHasMoreProfiles = newProfiles.length === PROFILES_PAGE_SIZE;
        const nextHasMoreAnnouncements = !activeSearch && newAnnouncements.length === ANNOUNCEMENTS_PAGE_SIZE;

        setFailedAvatars({});
        setProfiles(newProfiles);
        profilesOffsetRef.current = newProfiles.length;
        setHasMoreProfiles(nextHasMoreProfiles);

        if (!activeSearch) {
          setAnnouncements(newAnnouncements);
          announcementsOffsetRef.current = newAnnouncements.length;
          setHasMoreAnnouncements(nextHasMoreAnnouncements);

          if (cacheKey) {
            writeFeedCache(cacheKey, {
              profiles: newProfiles,
              announcements: newAnnouncements,
              hasMoreProfiles: nextHasMoreProfiles,
              hasMoreAnnouncements: nextHasMoreAnnouncements,
              profilesOffset: newProfiles.length,
              announcementsOffset: newAnnouncements.length,
              savedAt: Date.now(),
            });
          }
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
        if (!showedCache) {
          setFetchError(err.message || t('feed.errors.server_unreachable'));
        }
      } finally {
        if (seq === requestSeqRef.current) {
          setLoading(false);
          setSearching(false);
          setRefreshing(false);
        }
      }
    },
    [selectedCategory, searchQuery, session?.access_token, session?.user?.id, fetchUnreadCount, applyCachePayload, t]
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
        const incoming: PublicProfile[] = profilesRes.json.profiles || [];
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
    } catch {
      // Ignorer
    } finally {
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
  ]);

  const handleLogout = async () => {
    const performLogout = async () => {
      const previousUserId = session?.user?.id ?? null;
      setSession(null);
      activeUserIdRef.current = null;
      setUnreadCount(0);
      await clearUserFeedCache(previousUserId);
      try {
        await AsyncStorage.removeItem(SESSION_STORAGE_KEY);
      } catch {
        // Ignorer
      }
      loadFeed({ isRefresh: true, overrideToken: null, overrideUserId: null });
    };

    if (Platform.OS === 'web') {
      await performLogout();
      return;
    }

    Alert.alert(t('feed.logout_confirm.title'), t('feed.logout_confirm.body'), [
      { text: t('feed.logout_confirm.cancel'), style: 'cancel' },
      { text: t('feed.logout_confirm.confirm'), style: 'destructive', onPress: performLogout },
    ]);
  };

  const loadFeedRef = useRef(loadFeed);
  loadFeedRef.current = loadFeed;

  useFocusEffect(
    useCallback(() => {
      syncSessionFromStorage().then((restored) => {
        loadFeedRef.current({
          overrideToken: restored?.access_token ?? null,
          overrideUserId: restored?.user?.id ?? null,
        });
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
    loadFeed({
      isRefresh: true,
      overrideToken: newSession.access_token,
      overrideUserId: newSession.user.id,
    });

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
    if (session?.access_token) {
      if (session.user.id === target.id) {
        notifyInfo(t('feed.self_chat.title'), t('feed.self_chat.body'));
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

  // ===== Système "vu" =====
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

  const updateCurrentCache = useCallback(
    (nextProfiles: PublicProfile[], nextAnnouncements: AnnouncementItem[]) => {
      if (searchQuery.trim()) return;
      const cacheKey = buildCacheKey(session?.user?.id ?? null, selectedCategory);
      const existing = memoryFeedCache.get(cacheKey);
      if (!existing) return;
      writeFeedCache(cacheKey, {
        ...existing,
        profiles: nextProfiles,
        announcements: nextAnnouncements,
      });
    },
    [searchQuery, session?.user?.id, selectedCategory]
  );

  const updateProfile = (profileId: string, update: (p: PublicProfile) => PublicProfile) => {
    setProfiles((prev) => {
      const next = prev.map((p) => (p.id === profileId ? update(p) : p));
      updateCurrentCache(next, announcements);
      return next;
    });
  };

  const updateAnnouncement = (id: string, update: (a: AnnouncementItem) => AnnouncementItem) => {
    setAnnouncements((prev) => {
      const next = prev.map((a) => (a.id === id ? update(a) : a));
      updateCurrentCache(profiles, next);
      return next;
    });
  };

  const renderProfileCard = (item: PublicProfile) => (
    <ProfileCard
      item={item}
      session={session}
      avatarFailed={Boolean(failedAvatars[item.id])}
      onAvatarError={() => setFailedAvatars((prev) => ({ ...prev, [item.id]: true }))}
      onLayout={(e) => {
        itemLayoutsRef.current[item.id] = {
          y: e.nativeEvent.layout.y,
          h: e.nativeEvent.layout.height,
        };
        checkVisibleProfiles();
      }}
      onMarkSeen={markSeen}
      onOpenChat={handleOpenChat}
      onRequireAuth={() => openAuthModal('login', null)}
      onUpdate={updateProfile}
      onHidden={(id) =>
        setProfiles((prev) => {
          const next = prev.filter((p) => p.id !== id);
          updateCurrentCache(next, announcements);
          return next;
        })
      }
    />
  );

  const renderAnnouncementCard = (ann: AnnouncementItem) => (
    <AnnouncementCard
      ann={ann}
      session={session}
      onRequireAuth={() => openAuthModal('login', null)}
      onUpdate={updateAnnouncement}
    />
  );

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="light-content" backgroundColor="#070E26" />

      <View style={styles.header}>
        <View>
          <Text style={styles.brandTitle}>MEET</Text>
          <Text style={styles.brandSubtitle}>{t('feed.brand_subtitle')}</Text>
        </View>

        {session ? (
          <View style={styles.headerActions}>
            <TouchableOpacity
              style={styles.iconActionBtn}
              accessibilityLabel={t('feed.a11y.change_language')}
              onPress={() => setLangModalVisible(true)}
            >
              <Ionicons name="language" size={18} color="#FFFFFF" />
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.iconActionBtn}
              accessibilityLabel={t('feed.a11y.friends_messages')}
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
              accessibilityLabel={t('feed.a11y.notifications')}
              onPress={() => router.push('/notifications')}
            >
              <Ionicons name="notifications" size={19} color="#FFFFFF" />
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.iconActionBtn}
              accessibilityLabel={t('feed.a11y.my_profile')}
              onPress={() => router.push('/profile')}
            >
              {session.profile?.avatar_url ? (
                <Image
                  source={{ uri: session.profile.avatar_url }}
                  style={styles.headerAvatarImg}
                />
              ) : (
                <Ionicons name="person-circle" size={21} color="#FFFFFF" />
              )}
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.logoutIconBtn}
              accessibilityLabel={t('feed.a11y.logout')}
              onPress={handleLogout}
            >
              <Ionicons name="log-out-outline" size={19} color="#FCA5A5" />
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.headerActions}>
            <TouchableOpacity
              style={styles.iconActionBtn}
              accessibilityLabel={t('feed.a11y.change_language')}
              onPress={() => setLangModalVisible(true)}
            >
              <Ionicons name="language" size={18} color="#FFFFFF" />
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.loginBtn}
              onPress={() => openAuthModal('login', null)}
            >
              <Text style={styles.loginBtnText}>{t('feed.buttons.login')}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.registerBtn}
              onPress={() => openAuthModal('register', null, 'public')}
            >
              <Text style={styles.registerBtnText}>{t('feed.buttons.register')}</Text>
            </TouchableOpacity>
          </View>
        )}
      </View>

      <View style={styles.filterBar}>
        <View style={styles.searchBar}>
          <Ionicons name="search" size={18} color="#64748B" />
          <TextInput
            style={styles.searchInput}
            placeholder={t('feed.search_placeholder')}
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
              accessibilityLabel={t('feed.a11y.clear_search')}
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
              {t('feed.buttons.all')}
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
                  size={14}
                  color={active ? '#FFFFFF' : '#94A3B8'}
                  style={{ marginRight: 6 }}
                />
                <Text style={[styles.filterChipText, active && styles.filterChipTextActive]}>
                  {t(cfg.label)}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {loading ? (
        <View style={styles.centerState}>
          <ActivityIndicator size="large" color="#3B82F6" />
          <Text style={styles.stateText}>{t('feed.loading_profiles')}</Text>
        </View>
      ) : fetchError ? (
        <View style={styles.centerState}>
          <Ionicons name="cloud-offline-outline" size={42} color="#EF4444" />
          <Text style={styles.errorText}>{fetchError}</Text>
          <TouchableOpacity
            style={styles.retryButton}
            onPress={() =>
              loadFeed({
                isRefresh: true,
                category: selectedCategory,
                search: searchQuery,
              })
            }
          >
            <Text style={styles.retryButtonText}>{t('feed.buttons.retry')}</Text>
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
                <Text style={styles.stateText}>{t('feed.empty.no_search_results')}</Text>
              </View>
            ) : (
              <>
                <View style={styles.emptyProfilesBanner}>
                  {session ? (
                    <>
                      <Ionicons name="checkmark-done-circle-outline" size={46} color="#10B981" />
                      <Text style={styles.allSeenTitle}>{t('feed.empty.all_seen_title')}</Text>
                      <Text style={styles.stateText}>
                        {selectedCategory === 'all'
                          ? t('feed.empty.all_seen_all')
                          : t('feed.empty.all_seen_category')}
                      </Text>
                    </>
                  ) : (
                    <>
                      <Ionicons name="people-outline" size={40} color="#64748B" />
                      <Text style={styles.stateText}>{t('feed.empty.no_public_profiles')}</Text>
                    </>
                  )}
                  <TouchableOpacity
                    style={styles.retryButton}
                    onPress={() =>
                      loadFeed({ isRefresh: true, category: selectedCategory, search: searchQuery })
                    }
                  >
                    <Text style={styles.retryButtonText}>{t('feed.buttons.refresh')}</Text>
                  </TouchableOpacity>
                </View>

                {announcements.length > 0 && (
                  <View style={{ width: '100%' }}>
                    <View style={styles.announcementsSectionHeader}>
                      <Ionicons name="megaphone" size={16} color="#F59E0B" />
                      <Text style={styles.announcementsSectionTitle}>
                        {t('feed.announcements_count', { count: announcements.length })}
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
                    <Text style={styles.allSeenTitle}>{t('feed.end_of_list.title')}</Text>
                    <Text style={styles.stateText}>{t('feed.end_of_list.body')}</Text>
                  </View>
                )}
            </>
          )}
        </ScrollView>
      )}

      {/* MODALE AUTH */}
      <AuthModal
        visible={authModalVisible}
        initialMode={authInitialMode}
        initialAccountType={authInitialAccountType}
        pendingChatTarget={pendingChatTarget}
        onClose={() => setAuthModalVisible(false)}
        onLoginSuccess={handleAuthLoginSuccess}
      />

      {/* MODALE LANGUE */}
      <Modal
        visible={langModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setLangModalVisible(false)}
      >
        <TouchableOpacity
          style={styles.langOverlay}
          activeOpacity={1}
          onPress={() => setLangModalVisible(false)}
        >
          <View style={styles.langCard}>
            <Text style={styles.langTitle}>{t('feed.language_modal_title')}</Text>
            {SUPPORTED_LANGUAGES.map((code) => {
              const selected = i18n.language === code;
              return (
                <TouchableOpacity
                  key={code}
                  style={[styles.langOption, selected && styles.langOptionActive]}
                  onPress={() => handleSelectLanguage(code)}
                >
                  <Text style={[styles.langOptionText, selected && styles.langOptionTextActive]}>
                    {LANGUAGE_LABELS[code]}
                  </Text>
                  {selected && <Ionicons name="checkmark" size={18} color="#3B82F6" />}
                </TouchableOpacity>
              );
            })}
          </View>
        </TouchableOpacity>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#050B1E',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 14,
    backgroundColor: '#0D1B4B',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(59, 130, 246, 0.25)',
  },
  brandTitle: {
    fontSize: 20,
    fontWeight: '900',
    color: '#FFFFFF',
    letterSpacing: 1.2,
  },
  brandSubtitle: {
    fontSize: 11,
    color: '#FBBF24',
    fontWeight: '700',
    marginTop: 2,
    letterSpacing: 0.4,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  loginBtn: {
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.35)',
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
    borderRadius: 12,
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
    borderColor: '#0D1B4B',
  },
  headerUnreadText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
  },
  headerAvatarImg: {
    width: 36,
    height: 36,
    borderRadius: 11,
  },
  logoutIconBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: 'rgba(239, 68, 68, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.32)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterBar: {
    paddingVertical: 12,
    backgroundColor: '#091230',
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
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.09)',
  },
  filterChipActive: {
    backgroundColor: '#3B82F6',
    borderColor: '#3B82F6',
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 16,
    marginBottom: 10,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: '#050B1E',
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.22)',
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
    paddingHorizontal: 12,
    paddingTop: 14,
    paddingBottom: 40,
    gap: CARD_GAP,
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
    backgroundColor: '#0B1638',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: 'rgba(59, 130, 246, 0.2)',
  },
  announcementsSectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 4,
    paddingTop: 16,
    paddingBottom: 8,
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
  langOverlay: {
    flex: 1,
    backgroundColor: 'rgba(3, 7, 18, 0.78)',
    justifyContent: 'center',
    padding: 24,
  },
  langCard: {
    backgroundColor: '#0D1B4B',
    borderRadius: 18,
    padding: 18,
    borderWidth: 1,
    borderColor: 'rgba(59, 130, 246, 0.35)',
    maxWidth: 340,
    width: '100%',
    alignSelf: 'center',
    gap: 8,
  },
  langTitle: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
    marginBottom: 4,
  },
  langOption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: '#070E26',
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.2)',
  },
  langOptionActive: {
    borderColor: '#3B82F6',
    backgroundColor: 'rgba(59, 130, 246, 0.16)',
  },
  langOptionText: {
    color: '#CBD5E1',
    fontSize: 14,
    fontWeight: '600',
  },
  langOptionTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
});
