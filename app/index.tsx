// app/index.tsx — MEET
import React, { useState, useCallback, useEffect, useRef } from 'react';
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
import i18next from '../i18n';
import { SUPPORTED_LANGUAGES, AppLanguage, saveStoredLanguage } from '../services/storage';

const SESSION_STORAGE_KEY = '@new_relation_user_session';
const SEARCH_DEBOUNCE_MS = 350;

// Mise en page adaptative des cartes
const LIST_PADDING = 16;
const CARD_GAP = 14;
const MAX_CONTENT_WIDTH = 1400;
const MIN_CARD_WIDTH = 320;

type ObjectiveCategory = 'business' | 'love' | 'friendship';
type AccountType = 'public' | 'private';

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
  views_count: number;
  comments_count: number;
  my_star: number | null;
}

interface InteractionUser {
  id: string;
  full_name: string;
  avatar_url: string | null;
  is_verified: boolean;
  account_type: AccountType;
}

interface ProfileStarItem {
  id: string;
  stars: number;
  created_at: string;
  updated_at: string;
  user: InteractionUser | null;
}

interface ProfileReplyItem {
  id: string;
  comment_id: string;
  content: string;
  created_at: string;
  updated_at: string;
  user: InteractionUser | null;
}

interface ProfileCommentItem {
  id: string;
  content: string;
  created_at: string;
  user: InteractionUser | null;
  replies: ProfileReplyItem[];
}

interface StarsSummary {
  stars_avg: number;
  stars_count: number;
  stars_sum: number;
  views_count: number;
}

interface AuthSession {
  access_token: string;
  refresh_token: string;
  user: {
    id: string;
    email: string;
  };
  profile: {
    id: string;
    full_name: string;
    email: string;
    account_type: AccountType;
    objective_category: ObjectiveCategory | null;
    objective_description: string | null;
    is_verified: boolean;
    avatar_url: string | null;
  } | null;
}

const CATEGORY_CONFIG: Record<
  ObjectiveCategory,
  { label: string; icon: keyof typeof Ionicons.glyphMap; color: string; bg: string }
> = {
  business: {
    label: 'Affaires',
    icon: 'briefcase-outline',
    color: '#F59E0B',
    bg: 'rgba(245, 158, 11, 0.15)',
  },
  love: {
    label: 'Amour',
    icon: 'heart-outline',
    color: '#EC4899',
    bg: 'rgba(236, 72, 153, 0.15)',
  },
  friendship: {
    label: 'Amitié',
    icon: 'people-outline',
    color: '#3B82F6',
    bg: 'rgba(59, 130, 246, 0.15)',
  },
};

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
            color={n <= value ? '#FBBF24' : '#64748B'}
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

export default function IndexScreen() {
  const router = useRouter();

  const [profiles, setProfiles] = useState<PublicProfile[]>([]);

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

  const [authModalVisible, setAuthModalVisible] = useState<boolean>(false);
  const [authMode, setAuthMode] = useState<
    'login' | 'register' | 'confirm_sent' | 'forgot' | 'forgot_sent'
  >('register');
  const [authLoading, setAuthLoading] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [fullName, setFullName] = useState<string>('');
  const [email, setEmail] = useState<string>('');
  const [password, setPassword] = useState<string>('');
  const [accountType, setAccountType] = useState<AccountType>('public');
  const [objectiveCategory, setObjectiveCategory] = useState<ObjectiveCategory>('business');
  const [objectiveDescription, setObjectiveDescription] = useState<string>('');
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

  const [reportTarget, setReportTarget] = useState<PublicProfile | null>(null);
  const [reportLoading, setReportLoading] = useState<boolean>(false);

  const requestSeqRef = useRef<number>(0);
  const hasMountedRef = useRef<boolean>(false);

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
    } catch {
      // Ignorer
    }
  };

  const loadProfiles = useCallback(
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
      } else if (profiles.length === 0) {
        setLoading(true);
      } else {
        setSearching(true);
      }

      setFetchError(null);

      try {
        const activeToken =
          options?.overrideToken !== undefined ? options.overrideToken : session?.access_token ?? null;

        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (activeToken) headers.Authorization = `Bearer ${activeToken}`;

        const payload: Record<string, any> = {
          action: 'list',
          limit: 100,
          offset: 0,
        };

        if (activeCategory !== 'all') {
          payload.category = activeCategory;
        }

        if (activeSearch) {
          payload.search = activeSearch;
        }

        const response = await fetch(`${API_BASE_URL}/profiles/public`, {
          method: 'POST',
          headers,
          body: JSON.stringify(payload),
        });

        const json = await response.json();
        if (!response.ok) {
          throw new Error(json.error || 'Erreur lors du chargement des profils.');
        }

        if (seq !== requestSeqRef.current) return;

        setFailedAvatars({});
        setProfiles(json.profiles || []);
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
    [selectedCategory, searchQuery, session?.access_token, fetchUnreadCount, profiles.length]
  );

  const handleLogout = async () => {
    const performLogout = async () => {
      setSession(null);
      setUnreadCount(0);
      try {
        await AsyncStorage.removeItem(SESSION_STORAGE_KEY);
      } catch {
        // Ignorer
      }
      loadProfiles({ isRefresh: true, overrideToken: null });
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

  useFocusEffect(
    useCallback(() => {
      syncSessionFromStorage().then((restored) => {
        loadProfiles({
          overrideToken: restored?.access_token ?? null,
          category: selectedCategory,
          search: searchQuery,
        });
      });
    }, [syncSessionFromStorage, loadProfiles, selectedCategory, searchQuery])
  );

  // Requête réseau debounced à chaque changement de recherche ou de catégorie
  useEffect(() => {
    if (!hasMountedRef.current) {
      hasMountedRef.current = true;
      return;
    }

    const timer = setTimeout(() => {
      loadProfiles({
        isSearch: true,
        category: selectedCategory,
        search: searchQuery,
      });
    }, SEARCH_DEBOUNCE_MS);

    return () => clearTimeout(timer);
  }, [searchQuery, selectedCategory, loadProfiles]);

  const openAuthModal = (
    mode: 'login' | 'register' | 'confirm_sent' | 'forgot' | 'forgot_sent',
    targetProfile: PublicProfile | null = null
  ) => {
    setAuthError(null);
    setPendingChatTarget(targetProfile);
    setAuthMode(mode);
    setAuthModalVisible(true);
  };

  const handleOpenChat = (target: PublicProfile) => {
    setExpandedProfile(null);

    if (session?.access_token) {
      if (session.user.id === target.id) {
        Alert.alert('Information', 'Vous ne pouvez pas démarrer une conversation avec vous-même.');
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

    setAccountType('private');
    openAuthModal('register', target);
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
      } catch {
        // Ignorer
      }
      window.alert(shareMessage);
      return;
    }

    try {
      await Share.share({
        message: shareMessage,
        url: shareUrl,
      });
    } catch {
      // Ignorer
    }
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
      Alert.alert('Signalement', json.message || 'Profil signalé.');
    } catch (err: any) {
      Alert.alert('Erreur', err.message || 'Impossible de signaler ce profil.');
    } finally {
      setReportLoading(false);
    }
  };

  const callProfilesApi = async (body: Record<string, any>, token?: string | null) => {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(`${API_BASE_URL}/profiles/public`, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    });
    const json: any = await res.json().catch(() => ({}));
    return { ok: res.ok, json };
  };

  // ===== Système "vu" =====
  // Un profil est vu dès qu'il entre à l'écran, ou quand il est passé sous le header en défilant.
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
      // Vu si au moins 40 % (max 120 px) du profil est entré à l'écran,
      // y compris tous ceux déjà passés au-dessus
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
      if (starsRes.ok) setStarsList(starsRes.json.stars || []);
      if (commentsRes.ok) setCommentsList(commentsRes.json.comments || []);
    } catch {
      // Ignorer
    } finally {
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
        my_star: stars,
      });
      markSeen(interactionsTarget.id);
      fetchInteractions(interactionsTarget.id);
    } catch (err: any) {
      Alert.alert('Erreur', err.message || 'Impossible d’enregistrer la note.');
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
        my_star: null,
      });
      fetchInteractions(interactionsTarget.id);
    } catch (err: any) {
      Alert.alert('Erreur', err.message || 'Impossible de retirer la note.');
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
      Alert.alert('Erreur', err.message || 'Impossible de publier le message.');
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
    } catch {
      // Ignorer
    }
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
    } catch {
      // Ignorer
    }
  };

  const handleRegister = async () => {
    setAuthError(null);
    setAuthLoading(true);
    try {
      const response = await fetch(`${API_BASE_URL}/auth`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'register',
          full_name: fullName.trim(),
          email: email.trim().toLowerCase(),
          password,
          language: i18next.language,
          account_type: accountType,
          objective_category: accountType === 'public' ? objectiveCategory : undefined,
          objective_description: accountType === 'public' ? objectiveDescription.trim() : undefined,
        }),
      });

      const json = await response.json();
      if (!response.ok) throw new Error(json.error || 'Échec de l’inscription.');

      setAuthMode('confirm_sent');
    } catch (err: any) {
      setAuthError(err.message);
    } finally {
      setAuthLoading(false);
    }
  };

  const handleResendConfirmation = async () => {
    setAuthError(null);
    setAuthLoading(true);
    try {
      const response = await fetch(`${API_BASE_URL}/auth`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'resend_confirmation',
          email: email.trim().toLowerCase(),
        }),
      });

      const json = await response.json();
      if (!response.ok) throw new Error(json.error || 'Impossible de renvoyer l’email.');
      Alert.alert('Email envoyé', 'Un nouvel email de confirmation vient d’être envoyé.');
    } catch (err: any) {
      setAuthError(err.message);
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogin = async () => {
    setAuthError(null);
    setAuthLoading(true);
    try {
      const response = await fetch(`${API_BASE_URL}/auth`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'login',
          email: email.trim().toLowerCase(),
          password,
        }),
      });

      const json = await response.json();
      if (!response.ok) throw new Error(json.error || 'Identifiants incorrects.');

      const newSession: AuthSession = {
        access_token: json.access_token,
        refresh_token: json.refresh_token,
        user: json.user,
        profile: json.profile,
      };

      await persistSession(newSession);

      // La langue enregistrée sur le compte s'applique à la connexion
      const accountLanguage = json.profile?.language;
      if (
        typeof accountLanguage === 'string' &&
        (SUPPORTED_LANGUAGES as readonly string[]).includes(accountLanguage)
      ) {
        i18next.changeLanguage(accountLanguage);
        saveStoredLanguage(accountLanguage as AppLanguage);
      }
      setAuthModalVisible(false);
      loadProfiles({ isRefresh: true, overrideToken: newSession.access_token });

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
    } catch (err: any) {
      setAuthError(err.message);
    } finally {
      setAuthLoading(false);
    }
  };

  const handleForgotPassword = async () => {
    setAuthError(null);
    setAuthLoading(true);
    try {
      const response = await fetch(`${API_BASE_URL}/auth`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'forgot_password',
          email: email.trim().toLowerCase(),
        }),
      });

      const json = await response.json();
      if (!response.ok) throw new Error(json.error || 'Erreur lors de la demande.');

      setAuthMode('forgot_sent');
    } catch (err: any) {
      setAuthError(err.message);
    } finally {
      setAuthLoading(false);
    }
  };

  const isRecentProfile = (isoDate: string) => {
    return Date.now() - new Date(isoDate).getTime() <= 48 * 3600 * 1000;
  };

  const renderProfileCard = ({ item }: { item: PublicProfile }) => {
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

    return (
      <View
        style={styles.item}
        onLayout={(e) => {
          itemLayoutsRef.current[item.id] = {
            y: e.nativeEvent.layout.y,
            h: e.nativeEvent.layout.height,
          };
          checkVisibleProfiles();
        }}
      >
        <View style={styles.itemHeader}>
          <TouchableOpacity
            style={[styles.itemAvatar, { borderColor: accent }]}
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
                  size={18}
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
                <>
                  <Ionicons name={cat.icon} size={14} color={cat.color} />
                  <Text style={[styles.itemCategory, { color: cat.color }]}>{cat.label}</Text>
                </>
              )}
              {item.is_online && <Text style={styles.onlineLabelText}>• En ligne</Text>}
            </View>
          </View>

          <TouchableOpacity
            style={styles.ghostBtn}
            accessibilityLabel="Partager le profil"
            onPress={() => handleShareProfile(item)}
          >
            <Ionicons name="share-social-outline" size={19} color="#93C5FD" />
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.ghostBtn}
            accessibilityLabel="Signaler"
            onPress={() => handleReportProfile(item)}
          >
            <Ionicons name="flag-outline" size={18} color="#94A3B8" />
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
          <View style={styles.itemStats}>
            <TouchableOpacity
              style={styles.statBtn}
              accessibilityLabel="Voir les notes"
              onPress={() => openInteractionsModal(item, 'stars')}
            >
              <Ionicons name="star" size={19} color="#FBBF24" />
              <Text style={styles.statText}>
                {item.stars_count > 0 ? Number(item.stars_avg).toFixed(1) : '–'}
              </Text>
              <Text style={styles.statSubText}>({item.stars_count || 0})</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.statBtn}
              accessibilityLabel="Commentaires"
              onPress={() => openInteractionsModal(item, 'comments')}
            >
              <Ionicons name="chatbubble-outline" size={20} color="#94A3B8" />
              <Text style={styles.statText}>{item.comments_count || 0}</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.itemActions}>
            <TouchableOpacity
              style={styles.ghostBtn}
              accessibilityLabel="Agrandir le profil"
              onPress={() => openExpandedProfile(item)}
            >
              <Ionicons name="expand-outline" size={19} color="#CBD5E1" />
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.itemMessageBtn}
              activeOpacity={0.85}
              onPress={() => handleOpenChat(item)}
            >
              <Ionicons name="chatbubble-ellipses" size={17} color="#FFFFFF" />
              <Text style={styles.itemMessageText}>Message</Text>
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
      <StatusBar barStyle="light-content" backgroundColor="#070E26" />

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
              <Ionicons name="people" size={20} color="#FFFFFF" />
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
              <Ionicons name="notifications" size={20} color="#FFFFFF" />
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
              <Ionicons name="log-out-outline" size={20} color="#FCA5A5" />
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
              onPress={() => {
                setAccountType('public');
                openAuthModal('register', null);
              }}
            >
              <Text style={styles.registerBtnText}>Inscription</Text>
            </TouchableOpacity>
          </View>
        )}
      </View>

      {/* RECHERCHE RÉSEAU + FILTRES */}
      <View style={styles.filterBar}>
        <View style={styles.searchBar}>
          <Ionicons name="search" size={18} color="#64748B" />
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
              loadProfiles({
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
                  size={14}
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
              loadProfiles({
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
            scrollMetricsRef.current.y = e.nativeEvent.contentOffset.y;
            checkVisibleProfiles();
          }}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() =>
                loadProfiles({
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
            ) : session ? (
              <View style={[styles.centerState, { width: '100%' }]}>
                <Ionicons name="checkmark-done-circle-outline" size={56} color="#10B981" />
                <Text style={styles.allSeenTitle}>Vous avez tout vu !</Text>
                <Text style={styles.stateText}>
                  {selectedCategory === 'all'
                    ? 'Vous avez regardé tous les profils disponibles. De nouveaux profils arrivent bientôt.'
                    : 'Vous avez regardé tous les profils de cette catégorie. Essayez une autre catégorie ou revenez plus tard.'}
                </Text>
                <TouchableOpacity
                  style={styles.retryButton}
                  onPress={() =>
                    loadProfiles({ isRefresh: true, category: selectedCategory, search: searchQuery })
                  }
                >
                  <Text style={styles.retryButtonText}>Actualiser</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <View style={[styles.centerState, { width: '100%' }]}>
                <Ionicons name="people-outline" size={44} color="#64748B" />
                <Text style={styles.stateText}>Aucun compte public ne correspond à ce filtre.</Text>
              </View>
            )
          ) : (
            <>
              {profiles.map((item) => (
                <React.Fragment key={item.id}>{renderProfileCard({ item })}</React.Fragment>
              ))}

              {session && !searchQuery.trim() && profiles.length < 100 && (
                <View style={styles.endOfListBox}>
                  <Ionicons name="checkmark-done-circle-outline" size={30} color="#10B981" />
                  <Text style={styles.allSeenTitle}>Vous avez parcouru tous les profils</Text>
                  <Text style={styles.stateText}>
                    Il n’y en a plus à découvrir pour le moment. Revenez bientôt !
                  </Text>
                </View>
              )}
            </>
          )}
        </ScrollView>
      )}

      {/* MODALE PROFIL AGRANDI */}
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
                      style={[styles.categoryBadge, { backgroundColor: expandedCat.bg, marginTop: 0 }]}
                    >
                      <Ionicons name={expandedCat.icon} size={14} color={expandedCat.color} />
                      <Text style={[styles.categoryText, { color: expandedCat.color, fontSize: 13 }]}>
                        {expandedCat.label}
                      </Text>
                    </View>
                  )}
                  {expandedProfile?.is_online && (
                    <Text style={styles.onlineLabelText}>En ligne</Text>
                  )}
                </View>

                {expandedProfile && (
                  <TouchableOpacity
                    style={[styles.statBtn, { marginTop: 12 }]}
                    onPress={() => openInteractionsModal(expandedProfile, 'stars')}
                  >
                    <Ionicons name="star" size={18} color="#FBBF24" />
                    <Text style={styles.statText}>
                      {expandedProfile.stars_count > 0
                        ? Number(expandedProfile.stars_avg).toFixed(1)
                        : '–'}
                    </Text>
                    <Text style={styles.statSubText}>
                      ({expandedProfile.stars_count || 0} avis) · {expandedProfile.comments_count || 0}{' '}
                      commentaires
                    </Text>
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

      {/* MODALE ÉTOILES & COMMENTAIRES */}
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
                  Étoiles ({interactionsTarget?.stars_count || 0})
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
                  <Text style={styles.ratingAvgText}>
                    {(interactionsTarget?.stars_count || 0) > 0
                      ? Number(interactionsTarget?.stars_avg).toFixed(1)
                      : '–'}
                  </Text>
                  <View style={{ marginLeft: 14 }}>
                    <StarRow value={Math.round(Number(interactionsTarget?.stars_avg || 0))} size={20} />
                    <Text style={styles.ratingMetaText}>
                      {interactionsTarget?.stars_count || 0} avis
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
                  starsList.map((row) => (
                    <View key={row.id} style={styles.interactionRow}>
                      <View style={styles.smallAvatar}>
                        {row.user?.avatar_url ? (
                          <Image
                            source={{ uri: row.user.avatar_url }}
                            style={styles.smallAvatarImg}
                          />
                        ) : (
                          <Text style={styles.smallAvatarText}>
                            {(row.user?.full_name || 'U').slice(0, 1).toUpperCase()}
                          </Text>
                        )}
                      </View>
                      <Text style={[styles.interactionAuthor, { flex: 1 }]} numberOfLines={1}>
                        {row.user?.full_name || 'Utilisateur'}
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
                  ))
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
                      const isOwnComment = session?.user?.id === c.user?.id;
                      return (
                        <View key={c.id} style={styles.commentItem}>
                          <View style={styles.commentHeader}>
                            <View style={styles.smallAvatar}>
                              {c.user?.avatar_url ? (
                                <Image
                                  source={{ uri: c.user.avatar_url }}
                                  style={styles.smallAvatarImg}
                                />
                              ) : (
                                <Text style={styles.smallAvatarText}>
                                  {(c.user?.full_name || 'U').slice(0, 1).toUpperCase()}
                                </Text>
                              )}
                            </View>

                            <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center' }}>
                              <Text style={styles.interactionAuthor}>
                                {c.user?.full_name || 'Utilisateur'}
                              </Text>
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
                            const isOwnReply = session?.user?.id === r.user?.id;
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
                                    <Text style={styles.replyAuthor}>
                                      {r.user?.full_name || 'Utilisateur'}
                                    </Text>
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
                          Réponse à {replyTarget.user?.full_name || 'Utilisateur'}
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

      {/* MODALE AUTH */}
      <Modal
        visible={authModalVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setAuthModalVisible(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalOverlay}
        >
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                {authMode === 'register' &&
                  (pendingChatTarget
                    ? `Écrire à ${pendingChatTarget.full_name}`
                    : 'Créer un compte')}
                {authMode === 'confirm_sent' && 'Confirmez votre email'}
                {authMode === 'login' && 'Connexion'}
                {authMode === 'forgot' && 'Mot de passe oublié'}
                {authMode === 'forgot_sent' && 'Email envoyé'}
              </Text>
              <TouchableOpacity onPress={() => setAuthModalVisible(false)}>
                <Ionicons name="close" size={24} color="#94A3B8" />
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false}>
              {authError && (
                <View style={styles.modalErrorBox}>
                  <Text style={styles.modalErrorText}>{authError}</Text>
                </View>
              )}

              {authMode === 'register' && (
                <>
                  <Text style={styles.inputLabel}>Type de compte</Text>
                  <View style={styles.accountTypeSwitch}>
                    <TouchableOpacity
                      style={[
                        styles.typeOption,
                        accountType === 'public' && styles.typeOptionActive,
                      ]}
                      onPress={() => setAccountType('public')}
                    >
                      <Text
                        style={[
                          styles.typeOptionText,
                          accountType === 'public' && styles.typeOptionTextActive,
                        ]}
                      >
                        Compte Public (Visible)
                      </Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={[
                        styles.typeOption,
                        accountType === 'private' && styles.typeOptionActive,
                      ]}
                      onPress={() => setAccountType('private')}
                    >
                      <Text
                        style={[
                          styles.typeOptionText,
                          accountType === 'private' && styles.typeOptionTextActive,
                        ]}
                      >
                        Compte Privé
                      </Text>
                    </TouchableOpacity>
                  </View>

                  <Text style={styles.inputLabel}>Nom complet</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="Ex: Sébastien Ebo"
                    placeholderTextColor="#64748B"
                    value={fullName}
                    onChangeText={setFullName}
                  />

                  <Text style={styles.inputLabel}>Adresse Email</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="exemple@email.com"
                    placeholderTextColor="#64748B"
                    keyboardType="email-address"
                    autoCapitalize="none"
                    value={email}
                    onChangeText={setEmail}
                  />

                  <Text style={styles.inputLabel}>Mot de passe</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="Minimum 6 caractères"
                    placeholderTextColor="#64748B"
                    secureTextEntry
                    value={password}
                    onChangeText={setPassword}
                  />

                  {accountType === 'public' && (
                    <>
                      <Text style={styles.inputLabel}>Votre objectif</Text>
                      <View style={styles.categoryPickerRow}>
                        {(Object.keys(CATEGORY_CONFIG) as ObjectiveCategory[]).map((key) => {
                          const cfg = CATEGORY_CONFIG[key];
                          const selected = objectiveCategory === key;
                          return (
                            <TouchableOpacity
                              key={key}
                              style={[
                                styles.categoryPickBtn,
                                selected && { borderColor: cfg.color, backgroundColor: cfg.bg },
                              ]}
                              onPress={() => setObjectiveCategory(key)}
                            >
                              <Ionicons
                                name={cfg.icon}
                                size={16}
                                color={selected ? cfg.color : '#94A3B8'}
                              />
                              <Text
                                style={[
                                  styles.categoryPickText,
                                  selected && { color: cfg.color },
                                ]}
                              >
                                {cfg.label}
                              </Text>
                            </TouchableOpacity>
                          );
                        })}
                      </View>

                      <Text style={styles.inputLabel}>Description de votre objectif</Text>
                      <TextInput
                        style={[styles.input, styles.textArea]}
                        placeholder="Décrivez clairement la relation recherchée..."
                        placeholderTextColor="#64748B"
                        multiline
                        numberOfLines={3}
                        value={objectiveDescription}
                        onChangeText={setObjectiveDescription}
                      />
                    </>
                  )}

                  <TouchableOpacity
                    style={styles.submitBtn}
                    onPress={handleRegister}
                    disabled={authLoading}
                  >
                    {authLoading ? (
                      <ActivityIndicator color="#FFFFFF" />
                    ) : (
                      <Text style={styles.submitBtnText}>S'inscrire</Text>
                    )}
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.switchLink}
                    onPress={() => {
                      setAuthError(null);
                      setAuthMode('login');
                    }}
                  >
                    <Text style={styles.switchLinkText}>Déjà inscrit ? Se connecter</Text>
                  </TouchableOpacity>
                </>
              )}

              {authMode === 'confirm_sent' && (
                <View style={styles.infoPanel}>
                  <Ionicons name="mail-unread-outline" size={44} color="#3B82F6" />
                  <Text style={styles.infoPanelTitle}>Vérifiez votre boîte mail</Text>
                  <Text style={styles.helperTextCenter}>
                    Un email de confirmation a été envoyé à{' '}
                    <Text style={styles.emailHighlight}>{email}</Text>. Ouvrez le lien dans
                    l’email pour activer votre compte, puis connectez-vous.
                  </Text>

                  <TouchableOpacity
                    style={[styles.submitBtn, { width: '100%' }]}
                    onPress={() => {
                      setAuthError(null);
                      setAuthMode('login');
                    }}
                  >
                    <Text style={styles.submitBtnText}>Aller à la connexion</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.switchLink}
                    onPress={handleResendConfirmation}
                    disabled={authLoading}
                  >
                    <Text style={styles.switchLinkText}>Renvoyer l’email de confirmation</Text>
                  </TouchableOpacity>
                </View>
              )}

              {authMode === 'login' && (
                <>
                  <Text style={styles.inputLabel}>Adresse Email</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="exemple@email.com"
                    placeholderTextColor="#64748B"
                    keyboardType="email-address"
                    autoCapitalize="none"
                    value={email}
                    onChangeText={setEmail}
                  />

                  <Text style={styles.inputLabel}>Mot de passe</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="Votre mot de passe"
                    placeholderTextColor="#64748B"
                    secureTextEntry
                    value={password}
                    onChangeText={setPassword}
                  />

                  <TouchableOpacity
                    style={styles.forgotLink}
                    onPress={() => {
                      setAuthError(null);
                      setAuthMode('forgot');
                    }}
                  >
                    <Text style={styles.forgotLinkText}>Mot de passe oublié ?</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.submitBtn}
                    onPress={handleLogin}
                    disabled={authLoading}
                  >
                    {authLoading ? (
                      <ActivityIndicator color="#FFFFFF" />
                    ) : (
                      <Text style={styles.submitBtnText}>Se connecter</Text>
                    )}
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.switchLink}
                    onPress={() => {
                      setAuthError(null);
                      setAuthMode('register');
                    }}
                  >
                    <Text style={styles.switchLinkText}>Pas encore de compte ? S'inscrire</Text>
                  </TouchableOpacity>
                </>
              )}

              {authMode === 'forgot' && (
                <>
                  <Text style={styles.helperText}>
                    Entrez votre adresse email pour recevoir un lien de réinitialisation de mot de passe.
                  </Text>

                  <Text style={styles.inputLabel}>Adresse Email</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="exemple@email.com"
                    placeholderTextColor="#64748B"
                    keyboardType="email-address"
                    autoCapitalize="none"
                    value={email}
                    onChangeText={setEmail}
                  />

                  <TouchableOpacity
                    style={styles.submitBtn}
                    onPress={handleForgotPassword}
                    disabled={authLoading}
                  >
                    {authLoading ? (
                      <ActivityIndicator color="#FFFFFF" />
                    ) : (
                      <Text style={styles.submitBtnText}>Envoyer l'email</Text>
                    )}
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.switchLink}
                    onPress={() => setAuthMode('login')}
                  >
                    <Text style={styles.switchLinkText}>Retour à la connexion</Text>
                  </TouchableOpacity>
                </>
              )}

              {authMode === 'forgot_sent' && (
                <View style={styles.infoPanel}>
                  <Ionicons name="checkmark-circle-outline" size={44} color="#10B981" />
                  <Text style={styles.infoPanelTitle}>Lien de réinitialisation envoyé</Text>
                  <Text style={styles.helperTextCenter}>
                    Consultez votre boîte mail (<Text style={styles.emailHighlight}>{email}</Text>)
                    et cliquez sur le lien reçu pour définir votre nouveau mot de passe.
                  </Text>

                  <TouchableOpacity
                    style={[styles.submitBtn, { width: '100%' }]}
                    onPress={() => {
                      setAuthError(null);
                      setAuthMode('login');
                    }}
                  >
                    <Text style={styles.submitBtnText}>Retour à la connexion</Text>
                  </TouchableOpacity>
                </View>
              )}
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* MODALE CONFIRMATION SIGNALEMENT (Web & Mobile) */}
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
    backgroundColor: '#070E26',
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
    fontSize: 18,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: 0.8,
  },
  brandSubtitle: {
    fontSize: 12,
    color: '#F59E0B',
    fontWeight: '600',
    marginTop: 2,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  loginBtn: {
    paddingHorizontal: 12,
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
    paddingHorizontal: 12,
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
    backgroundColor: 'rgba(59, 130, 246, 0.22)',
    borderWidth: 1,
    borderColor: 'rgba(59, 130, 246, 0.45)',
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
    width: 38,
    height: 38,
    borderRadius: 19,
  },
  logoutIconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(239, 68, 68, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterBar: {
    paddingVertical: 12,
    backgroundColor: '#0A1437',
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
    borderRadius: 20,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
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
    backgroundColor: '#070E26',
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.25)',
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
  listContainer: {
    padding: LIST_PADDING,
    paddingBottom: 36,
  },
  statSubText: {
    color: '#64748B',
    fontSize: 13,
    fontWeight: '600',
  },
  ratingSummaryBox: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    marginBottom: 6,
  },
  ratingAvgText: {
    color: '#FFFFFF',
    fontSize: 40,
    fontWeight: '800',
    letterSpacing: -1,
  },
  ratingMetaText: {
    color: '#94A3B8',
    fontSize: 13,
    fontWeight: '600',
    marginTop: 4,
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
  itemObjectiveLabel: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1,
    textTransform: 'uppercase',
    marginBottom: 6,
  },
  allSeenTitle: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '800',
    marginTop: 12,
    textAlign: 'center',
  },
  endOfListBox: {
    width: '100%',
    alignItems: 'center',
    paddingVertical: 32,
    paddingHorizontal: 24,
  },
  gridContainer: {
    paddingBottom: 36,
  },
  item: {
    width: '100%',
    paddingVertical: 22,
    paddingHorizontal: 18,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(148, 163, 184, 0.16)',
  },
  itemHeader: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  itemAvatar: {
    width: 58,
    height: 58,
    borderRadius: 29,
    borderWidth: 2,
    backgroundColor: 'rgba(59, 130, 246, 0.18)',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
    position: 'relative',
  },
  itemName: {
    fontSize: 18,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: -0.2,
    flexShrink: 1,
  },
  itemMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 4,
  },
  itemCategory: {
    fontSize: 13,
    fontWeight: '600',
  },
  ghostBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemObjective: {
    marginTop: 16,
    paddingLeft: 14,
    borderLeftWidth: 3,
  },
  itemObjectiveText: {
    fontSize: 15,
    lineHeight: 23,
    color: '#E2E8F0',
  },
  itemFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 18,
  },
  itemStats: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 18,
  },
  statBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 4,
  },
  statText: {
    color: '#94A3B8',
    fontSize: 14,
    fontWeight: '600',
  },
  itemActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  itemMessageBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#3B82F6',
    borderRadius: 999,
    paddingHorizontal: 18,
    paddingVertical: 10,
  },
  itemMessageText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  card: {
    backgroundColor: '#0D1B4B',
    borderRadius: 16,
    padding: 16,
    marginBottom: CARD_GAP,
    borderWidth: 1,
    borderColor: 'rgba(59, 130, 246, 0.25)',
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  avatar: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: 'rgba(59, 130, 246, 0.2)',
    borderWidth: 1.5,
    borderColor: '#3B82F6',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
    position: 'relative',
  },
  avatarImage: {
    width: '100%',
    height: '100%',
    borderRadius: 26,
  },
  avatarText: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '800',
  },
  onlineDotCard: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: 13,
    height: 13,
    borderRadius: 7,
    backgroundColor: '#10B981',
    borderWidth: 2,
    borderColor: '#0D1B4B',
  },
  identityBlock: {
    flex: 1,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
  },
  fullName: {
    fontSize: 17,
    fontWeight: '700',
    color: '#FFFFFF',
    flexShrink: 1,
  },
  verifiedIcon: {
    marginLeft: 6,
  },
  newBadge: {
    marginLeft: 8,
    backgroundColor: 'rgba(16, 185, 129, 0.18)',
    borderWidth: 1,
    borderColor: '#10B981',
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
  newBadgeText: {
    color: '#6EE7B7',
    fontSize: 10,
    fontWeight: '700',
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 6,
  },
  onlineLabelText: {
    color: '#10B981',
    fontSize: 12,
    fontWeight: '700',
  },
  topRightIcons: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginLeft: 6,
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
  categoryBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    gap: 5,
  },
  categoryText: {
    fontSize: 12,
    fontWeight: '700',
  },
  objectiveBox: {
    marginTop: 14,
    padding: 12,
    borderRadius: 12,
    backgroundColor: 'rgba(7, 14, 38, 0.65)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.06)',
  },
  objectiveLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: '#F59E0B',
    letterSpacing: 1,
    marginBottom: 4,
  },
  objectiveDescription: {
    fontSize: 14,
    color: '#E2E8F0',
    lineHeight: 20,
  },
  socialBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.08)',
  },
  socialLeftGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  socialActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 4,
    paddingHorizontal: 4,
  },
  socialCountText: {
    color: '#CBD5E1',
    fontSize: 13,
    fontWeight: '600',
  },
  cardButtonsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 12,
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
    paddingVertical: 12,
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
  expandedOverlay: {
    flex: 1,
    backgroundColor: 'rgba(3, 7, 18, 0.94)',
    justifyContent: 'center',
    padding: 14,
  },
  expandedCard: {
    backgroundColor: '#0D1B4B',
    borderRadius: 22,
    maxHeight: '92%',
    maxWidth: 680,
    width: '100%',
    alignSelf: 'center',
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(59, 130, 246, 0.4)',
  },
  expandedTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#070E26',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.08)',
  },
  expandedHeaderTitle: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
  },
  shrinkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(59, 130, 246, 0.25)',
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
    height: 360,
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
    backgroundColor: 'rgba(59, 130, 246, 0.22)',
    borderWidth: 2,
    borderColor: '#3B82F6',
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
    fontSize: 22,
    fontWeight: '800',
    flexShrink: 1,
  },
  expandedObjectiveBox: {
    marginTop: 14,
    padding: 14,
    borderRadius: 14,
    backgroundColor: 'rgba(7, 14, 38, 0.72)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  expandedObjectiveText: {
    color: '#F1F5F9',
    fontSize: 15,
    lineHeight: 22,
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
    marginTop: 12,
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
    backgroundColor: 'rgba(3, 7, 18, 0.82)',
    justifyContent: 'center',
    padding: 16,
  },
  modalCard: {
    backgroundColor: '#0D1B4B',
    borderRadius: 20,
    padding: 20,
    maxHeight: '90%',
    maxWidth: 480,
    width: '100%',
    alignSelf: 'center',
    borderWidth: 1,
    borderColor: 'rgba(59, 130, 246, 0.35)',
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
    paddingVertical: 9,
    borderRadius: 10,
    backgroundColor: '#070E26',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.2)',
  },
  tabBtnActive: {
    backgroundColor: 'rgba(59, 130, 246, 0.22)',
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
  smallAvatarImg: {
    width: 34,
    height: 34,
    borderRadius: 17,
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
    backgroundColor: 'rgba(7, 14, 38, 0.7)',
    borderRadius: 12,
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
    backgroundColor: '#070E26',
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
  modalErrorBox: {
    backgroundColor: 'rgba(239, 68, 68, 0.15)',
    borderWidth: 1,
    borderColor: '#EF4444',
    padding: 10,
    borderRadius: 10,
    marginBottom: 12,
  },
  modalErrorText: {
    color: '#FCA5A5',
    fontSize: 13,
  },
  infoPanel: {
    alignItems: 'center',
    paddingVertical: 10,
  },
  infoPanelTitle: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '800',
    marginTop: 12,
    marginBottom: 8,
  },
  helperText: {
    color: '#CBD5E1',
    fontSize: 13,
    lineHeight: 19,
    marginBottom: 14,
  },
  helperTextCenter: {
    color: '#CBD5E1',
    fontSize: 13,
    lineHeight: 20,
    textAlign: 'center',
    marginBottom: 12,
  },
  emailHighlight: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  inputLabel: {
    color: '#CBD5E1',
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 6,
    marginTop: 10,
  },
  input: {
    backgroundColor: '#070E26',
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.25)',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: '#FFFFFF',
    fontSize: 14,
  },
  textArea: {
    minHeight: 84,
    textAlignVertical: 'top',
  },
  accountTypeSwitch: {
    flexDirection: 'row',
    gap: 8,
  },
  typeOption: {
    flex: 1,
    paddingVertical: 10,
    paddingHorizontal: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.25)',
    alignItems: 'center',
    backgroundColor: '#070E26',
  },
  typeOptionActive: {
    borderColor: '#3B82F6',
    backgroundColor: 'rgba(59, 130, 246, 0.2)',
  },
  typeOptionText: {
    color: '#94A3B8',
    fontSize: 12,
    fontWeight: '700',
  },
  typeOptionTextActive: {
    color: '#FFFFFF',
  },
  categoryPickerRow: {
    flexDirection: 'row',
    gap: 8,
  },
  categoryPickBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.25)',
    backgroundColor: '#070E26',
  },
  categoryPickText: {
    color: '#94A3B8',
    fontSize: 12,
    fontWeight: '700',
  },
  forgotLink: {
    alignSelf: 'flex-end',
    marginTop: 8,
  },
  forgotLinkText: {
    color: '#F59E0B',
    fontSize: 12,
    fontWeight: '600',
  },
  submitBtn: {
    backgroundColor: '#3B82F6',
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 18,
  },
  submitBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
  },
  switchLink: {
    marginTop: 14,
    alignItems: 'center',
    paddingVertical: 6,
  },
  switchLinkText: {
    color: '#93C5FD',
    fontSize: 13,
    fontWeight: '600',
  },
});
