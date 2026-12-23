// app/profile.tsx
import React, { useState, useEffect, useRef } from 'react';
import {
  StyleSheet,
  Text,
  View,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  SafeAreaView,
  StatusBar,
  ScrollView,
  Image,
  Alert,
  Platform,
  Share,
  Linking,
  Modal,
  KeyboardAvoidingView,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { API_BASE_URL } from '../lib/api';
import i18next from '../i18n';
import { SUPPORTED_LANGUAGES, AppLanguage, saveStoredLanguage } from '../services/storage';

const SESSION_STORAGE_KEY = '@new_relation_user_session';

type ObjectiveCategory = 'business' | 'love' | 'friendship';
type AccountType = 'public' | 'private';

interface UserProfile {
  id: string;
  full_name: string;
  email: string;
  account_type: AccountType;
  objective_category: ObjectiveCategory | null;
  objective_description: string | null;
  is_verified: boolean;
  avatar_url: string | null;
  slug?: string | null;
  stars_avg?: number;
  stars_count?: number;
  stars_sum?: number;
  views_count?: number;
  comments_count?: number;
  language?: string | null;
}

interface ActivityUser {
  id: string;
  full_name: string;
  avatar_url?: string | null;
  is_verified?: boolean;
  account_type?: string | null;
  language?: string | null;
}

interface StarItem {
  id: string;
  stars: number;
  created_at: string;
  updated_at?: string;
  user?: ActivityUser | null;
  full_name?: string | null;
  is_verified?: boolean;
}

interface ReplyItem {
  id: string;
  comment_id?: string;
  author_id?: string;
  content: string;
  created_at: string;
  user?: ActivityUser | null;
  full_name?: string | null;
  is_verified?: boolean;
}

interface CommentItem {
  id: string;
  author_id?: string;
  content: string;
  created_at: string;
  user?: ActivityUser | null;
  full_name?: string | null;
  is_verified?: boolean;
  replies?: ReplyItem[];
}

interface AnnouncementLikeItem {
  id: string;
  announcement_id: string;
  author_id: string;
  full_name: string;
  created_at: string;
  user?: ActivityUser | null;
}

interface AnnouncementReplyItem {
  id: string;
  comment_id: string;
  author_id?: string;
  full_name?: string;
  content: string;
  created_at: string;
  updated_at?: string;
  user?: ActivityUser | null;
}

interface AnnouncementCommentItem {
  id: string;
  announcement_id?: string;
  author_id?: string;
  full_name?: string;
  content: string;
  created_at: string;
  user?: ActivityUser | null;
  replies?: AnnouncementReplyItem[];
}

interface PublishedAnnouncement {
  id: string;
  profile_id: string;
  title: string;
  content: string;
  image_urls?: string[];
  video_urls?: string[];
  link_url?: string | null;
  link_title?: string | null;
  likes_count: number;
  comments_count: number;
  liked_by_me?: boolean;
  created_at: string;
}

interface AuthSession {
  access_token: string;
  refresh_token: string;
  user: {
    id: string;
    email: string;
  };
  profile: UserProfile | null;
}

const CATEGORY_CONFIG: Record<
  ObjectiveCategory,
  { label: string; icon: keyof typeof Ionicons.glyphMap; color: string; bg: string }
> = {
  business: {
    label: 'profile.categories.business',
    icon: 'briefcase-outline',
    color: '#F59E0B',
    bg: 'rgba(245, 158, 11, 0.15)',
  },
  love: {
    label: 'profile.categories.love',
    icon: 'heart-outline',
    color: '#EC4899',
    bg: 'rgba(236, 72, 153, 0.15)',
  },
  friendship: {
    label: 'profile.categories.friendship',
    icon: 'people-outline',
    color: '#3B82F6',
    bg: 'rgba(59, 130, 246, 0.15)',
  },
};

const LANGUAGE_NAMES: Record<AppLanguage, string> = {
  fr: 'Français',
  en: 'English',
  es: 'Español',
  pt: 'Português',
};

const DATE_LOCALES: Record<AppLanguage, string> = {
  fr: 'fr-FR',
  en: 'en-US',
  es: 'es-ES',
  pt: 'pt-BR',
};

function isSupportedLanguage(value: unknown): value is AppLanguage {
  return typeof value === 'string' && (SUPPORTED_LANGUAGES as readonly string[]).includes(value);
}

const URL_SPLIT_REGEX = /(https?:\/\/[^\s]+|www\.[^\s]+)/gi;
const URL_TEST_REGEX = /^(https?:\/\/|www\.)/i;

function RenderVerifiedLinksText({
  text,
  isAuthorVerified,
  textStyle,
}: {
  text: string;
  isAuthorVerified: boolean;
  textStyle: any;
}) {
  if (!isAuthorVerified) {
    return <Text style={textStyle}>{text}</Text>;
  }

  return (
    <Text style={textStyle}>
      {text.split(URL_SPLIT_REGEX).map((part, index) => {
        if (URL_TEST_REGEX.test(part)) {
          const href = part.startsWith('http') ? part : `https://${part}`;
          return (
            <Text
              key={`link-${index}`}
              style={styles.linkText}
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

function StarRow({ value, size = 14 }: { value: number; size?: number }) {
  return (
    <View style={{ flexDirection: 'row', gap: 3 }}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Ionicons
          key={n}
          name={n <= value ? 'star' : 'star-outline'}
          size={size}
          color={n <= value ? '#FBBF24' : '#64748B'}
        />
      ))}
    </View>
  );
}

function formatDate(iso?: string | null, lang: AppLanguage = 'fr'): string {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleDateString(DATE_LOCALES[lang] || 'fr-FR', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return '';
  }
}

function getAuthorName(
  item: { user?: ActivityUser | null; full_name?: string | null },
  fallback: string
): string {
  return item.user?.full_name || item.full_name || fallback;
}

function getAuthorVerified(item: { user?: ActivityUser | null; is_verified?: boolean }): boolean {
  return Boolean(item.user?.is_verified ?? item.is_verified);
}

function getAuthorId(item: { user?: ActivityUser | null; author_id?: string }): string | undefined {
  return item.user?.id || item.author_id;
}

export default function ProfileScreen() {
  const router = useRouter();
  const { t } = useTranslation();

  const [session, setSession] = useState<AuthSession | null>(null);
  const [profileData, setProfileData] = useState<UserProfile | null>(null);
  const [loadingProfile, setLoadingProfile] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);
  const [uploadingAvatar, setUploadingAvatar] = useState<boolean>(false);

  const [fullName, setFullName] = useState<string>('');
  const [email, setEmail] = useState<string>('');
  const [isVerified, setIsVerified] = useState<boolean>(false);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [accountType, setAccountType] = useState<AccountType>('private');
  const [objectiveCategory, setObjectiveCategory] = useState<ObjectiveCategory>('business');
  const [objectiveDescription, setObjectiveDescription] = useState<string>('');
  const [language, setLanguage] = useState<AppLanguage>(
    isSupportedLanguage(i18next.language) ? i18next.language : 'fr'
  );
  const [savingLanguage, setSavingLanguage] = useState<boolean>(false);

  const [statusMessage, setStatusMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  // Étoiles, commentaires et réponses reçus
  const [starsList, setStarsList] = useState<StarItem[]>([]);
  const [comments, setComments] = useState<CommentItem[]>([]);
  const [loadingActivity, setLoadingActivity] = useState<boolean>(false);
  const [activityError, setActivityError] = useState<string | null>(null);
  const [replyTargetId, setReplyTargetId] = useState<string | null>(null);
  const [replyInput, setReplyInput] = useState<string>('');
  const [submittingReply, setSubmittingReply] = useState<boolean>(false);

  // Annonces publiées
  const [publishedAnnouncements, setPublishedAnnouncements] = useState<PublishedAnnouncement[]>([]);
  const [loadingAnnouncements, setLoadingAnnouncements] = useState<boolean>(false);

  // Modale interactions annonce (likes, commentaires & réponses)
  const [announcementTarget, setAnnouncementTarget] = useState<PublishedAnnouncement | null>(null);
  const [announcementTab, setAnnouncementTab] = useState<'comments' | 'likes'>('comments');
  const [loadingAnnouncementInteractions, setLoadingAnnouncementInteractions] = useState<boolean>(false);
  const [announcementLikesList, setAnnouncementLikesList] = useState<AnnouncementLikeItem[]>([]);
  const [announcementCommentsList, setAnnouncementCommentsList] = useState<AnnouncementCommentItem[]>([]);
  const [announcementCommentInput, setAnnouncementCommentInput] = useState<string>('');
  const [submittingAnnouncementComment, setSubmittingAnnouncementComment] = useState<boolean>(false);
  const [announcementReplyTarget, setAnnouncementReplyTarget] = useState<AnnouncementCommentItem | null>(null);
  const [likingAnnouncementIds, setLikingAnnouncementIds] = useState<Record<string, boolean>>({});
  const openAnnouncementIdRef = useRef<string | null>(null);

  const notifyError = (message: string) => {
    if (Platform.OS === 'web') window.alert(message);
    else Alert.alert(t('profile.error_title'), message);
  };

  const goHome = () => router.replace('/');

  const callProfileBackend = async (body: Record<string, any>, token?: string | null) => {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(`${API_BASE_URL}/profile`, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    });
    const json: any = await res.json().catch(() => ({}));
    return { ok: res.ok, json };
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

  useEffect(() => {
    const init = async () => {
      try {
        const stored = await AsyncStorage.getItem(SESSION_STORAGE_KEY);
        if (!stored) {
          router.replace('/');
          return;
        }

        const parsed: AuthSession = JSON.parse(stored);
        if (!parsed?.access_token) {
          router.replace('/');
          return;
        }

        setSession(parsed);

        if (parsed.profile) {
          hydrateForm(parsed.profile);
        }

        const { ok, json } = await callProfileBackend({ action: 'get_me' }, parsed.access_token);
        if (ok && json.profile) {
          hydrateForm(json.profile);
          const updatedSession: AuthSession = { ...parsed, profile: json.profile };
          setSession(updatedSession);
          await AsyncStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(updatedSession));
        }
      } catch (err) {
        console.warn('Erreur chargement profil :', err);
      } finally {
        setLoadingProfile(false);
      }
    };

    init();
  }, [router]);

  const hydrateForm = (p: UserProfile) => {
    setProfileData(p);
    setFullName(p.full_name || '');
    setEmail(p.email || '');
    setIsVerified(Boolean(p.is_verified));
    setAvatarUrl(p.avatar_url || null);
    if (isSupportedLanguage(p.language)) {
      setLanguage(p.language);
      i18next.changeLanguage(p.language);
      saveStoredLanguage(p.language);
    }
    setAccountType(p.account_type || 'private');
    setObjectiveCategory(p.objective_category || 'business');
    setObjectiveDescription(p.objective_description || '');
  };

  const uploadMediaViaSignedUrl = async (
    asset: ImagePicker.ImagePickerAsset,
    context: 'avatar'
  ): Promise<{ signed_url: string; path: string; public_url: string }> => {
    if (!session?.access_token) {
      throw new Error(t('profile.errors.session_expired'));
    }

    const { ok: signOk, json: signJson } = await callProfileBackend(
      { action: 'get-upload-url', context },
      session.access_token
    );
    if (!signOk || !signJson.signed_url || !signJson.path || !signJson.public_url) {
      throw new Error(signJson.error || t('profile.errors.upload_url_failed'));
    }

    const localFileResponse = await fetch(asset.uri);
    const fileBlob = await localFileResponse.blob();
    const contentType = asset.mimeType || fileBlob.type || 'image/jpeg';

    const uploadRes = await fetch(signJson.signed_url, {
      method: 'PUT',
      headers: {
        'Content-Type': contentType,
      },
      body: fileBlob,
    });

    if (!uploadRes.ok) {
      throw new Error(t('profile.errors.upload_storage_failed'));
    }

    return {
      signed_url: signJson.signed_url,
      path: signJson.path,
      public_url: signJson.public_url,
    };
  };

  const pickAndUploadAvatar = async () => {
    if (!session?.access_token) return;
    setStatusMessage(null);

    if (Platform.OS !== 'web') {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        Alert.alert(t('profile.errors.permission_title'), t('profile.errors.permission_photos'));
        return;
      }
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.85,
    });

    if (result.canceled || !result.assets?.[0]) {
      return;
    }

    setUploadingAvatar(true);

    try {
      const uploaded = await uploadMediaViaSignedUrl(result.assets[0], 'avatar');

      const { ok: confirmOk, json: confirmJson } = await callProfileBackend(
        { action: 'confirm-upload', context: 'avatar', path: uploaded.path },
        session.access_token
      );
      if (!confirmOk || !confirmJson.public_url) {
        throw new Error(confirmJson.error || t('profile.errors.avatar_confirm_failed'));
      }

      setAvatarUrl(confirmJson.public_url);

      if (confirmJson.profile) {
        setProfileData(confirmJson.profile);
        const updatedSession: AuthSession = {
          ...session,
          profile: confirmJson.profile,
        };
        setSession(updatedSession);
        await AsyncStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(updatedSession));
      }

      setStatusMessage({ type: 'success', text: t('profile.messages.avatar_updated') });
    } catch (err: any) {
      setStatusMessage({ type: 'error', text: err.message || t('profile.errors.upload_failed') });
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleSaveProfile = async () => {
    if (!session?.access_token) return;
    setStatusMessage(null);
    setSaving(true);

    try {
      const { ok, json } = await callProfileBackend(
        {
          action: 'update_profile',
          full_name: fullName.trim(),
          account_type: accountType,
          objective_category: accountType === 'public' ? objectiveCategory : undefined,
          objective_description: accountType === 'public' ? objectiveDescription.trim() : undefined,
        },
        session.access_token
      );

      if (!ok || !json.profile) {
        throw new Error(json.error || t('profile.errors.update_profile_failed'));
      }

      setProfileData(json.profile);
      const updatedSession: AuthSession = {
        ...session,
        profile: json.profile,
      };
      setSession(updatedSession);
      await AsyncStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(updatedSession));

      setStatusMessage({ type: 'success', text: t('profile.messages.profile_saved') });
    } catch (err: any) {
      setStatusMessage({ type: 'error', text: err.message || t('profile.errors.update_error') });
    } finally {
      setSaving(false);
    }
  };

  const handleChangeLanguage = async (lang: AppLanguage) => {
    if (lang === language || savingLanguage) return;
    setStatusMessage(null);
    setLanguage(lang);
    await i18next.changeLanguage(lang);
    await saveStoredLanguage(lang);

    if (!session?.access_token || !profileData) return;

    setSavingLanguage(true);
    try {
      const isPublic = profileData.account_type === 'public';
      const { ok, json } = await callProfileBackend(
        {
          action: 'update_profile',
          full_name: profileData.full_name,
          account_type: profileData.account_type,
          objective_category: isPublic ? profileData.objective_category ?? undefined : undefined,
          objective_description: isPublic
            ? profileData.objective_description ?? undefined
            : undefined,
          language: lang,
        },
        session.access_token
      );

      if (!ok || !json.profile) {
        throw new Error(json.error || t('profile.errors.save_language_failed'));
      }

      setProfileData(json.profile);
      const updatedSession: AuthSession = { ...session, profile: json.profile };
      setSession(updatedSession);
      await AsyncStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(updatedSession));

      setStatusMessage({ type: 'success', text: t('profile.messages.language_saved') });
    } catch (err: any) {
      setStatusMessage({
        type: 'error',
        text: err.message || t('profile.errors.save_language_failed'),
      });
    } finally {
      setSavingLanguage(false);
    }
  };

  const buildPublicUrl = (): string | null => {
    if (!profileData?.slug) return null;
    const baseUrl =
      Platform.OS === 'web' && typeof window !== 'undefined'
        ? window.location.origin
        : API_BASE_URL;
    return `${baseUrl}/${profileData.slug}`;
  };

  const handleOpenPublicPage = () => {
    if (!profileData?.slug) return;
    router.push(`/${profileData.slug}` as any);
  };

  const handleShareMyProfile = async () => {
    const url = buildPublicUrl();
    if (!url || !profileData) return;
    const intro = t('profile.share_intro');
    const message = `${intro} ${url}`;

    if (Platform.OS === 'web') {
      try {
        const nav: any = navigator;
        if (nav.share) {
          await nav.share({ title: profileData.full_name, text: intro, url });
          return;
        }
        if (nav.clipboard) {
          await nav.clipboard.writeText(message);
          setStatusMessage({
            type: 'success',
            text: t('profile.share_copied'),
          });
          return;
        }
      } catch {
        // Ignorer
      }
      setStatusMessage({ type: 'success', text: message });
      return;
    }

    try {
      await Share.share({ message, url });
    } catch {
      // Ignorer
    }
  };

  const loadActivity = async (profileId: string) => {
    setLoadingActivity(true);
    setActivityError(null);
    try {
      const [starsRes, commentsRes] = await Promise.all([
        callProfilesApi({ action: 'get_stars', profile_id: profileId }),
        callProfilesApi({ action: 'list_comments', profile_id: profileId }),
      ]);

      if (starsRes.ok) {
        setStarsList(Array.isArray(starsRes.json.stars) ? starsRes.json.stars : []);
        const summary = starsRes.json.summary;
        if (summary) {
          setProfileData((prev) =>
            prev
              ? {
                  ...prev,
                  stars_avg: Number(summary.stars_avg ?? 0),
                  stars_count: Number(summary.stars_count ?? 0),
                  stars_sum: Number(summary.stars_sum ?? 0),
                  views_count: Number(summary.views_count ?? prev.views_count ?? 0),
                  comments_count: Number(summary.comments_count ?? prev.comments_count ?? 0),
                }
              : prev
          );
        }
      } else {
        setActivityError(starsRes.json?.error || t('profile.errors.load_stars_failed'));
      }

      if (commentsRes.ok) {
        const list: CommentItem[] = Array.isArray(commentsRes.json.comments)
          ? commentsRes.json.comments
          : [];
        setComments(list);
        setProfileData((prev) => (prev ? { ...prev, comments_count: list.length } : prev));
      } else {
        setActivityError(commentsRes.json?.error || t('profile.errors.load_comments_failed'));
      }
    } catch (err: any) {
      setActivityError(err?.message || t('profile.errors.load_activity_error'));
    } finally {
      setLoadingActivity(false);
    }
  };

  const loadAnnouncements = async (token: string) => {
    setLoadingAnnouncements(true);
    try {
      const publishedRes = await callProfileBackend({ action: 'list_my_announcements' }, token);
      if (publishedRes.ok) {
        setPublishedAnnouncements(publishedRes.json.announcements || []);
      }
    } catch {
      // Ignorer
    } finally {
      setLoadingAnnouncements(false);
    }
  };

  useEffect(() => {
    if (session?.access_token && profileData?.id) {
      loadAnnouncements(session.access_token);
      if (profileData.account_type === 'public') {
        loadActivity(profileData.id);
      }
    }
  }, [session?.access_token, profileData?.id, profileData?.account_type]);

  // ===== Actions Annonces publiées (likes, commentaires & réponses) =====
  const patchAnnouncement = (id: string, patch: Partial<PublishedAnnouncement>) => {
    setPublishedAnnouncements((prev) => prev.map((a) => (a.id === id ? { ...a, ...patch } : a)));
    setAnnouncementTarget((prev) => (prev && prev.id === id ? { ...prev, ...patch } : prev));
  };

  const bumpAnnouncementComments = (id: string, delta: number) => {
    const bump = (a: PublishedAnnouncement) =>
      a.id === id
        ? { ...a, comments_count: Math.max(0, (a.comments_count || 0) + delta) }
        : a;
    setPublishedAnnouncements((prev) => prev.map(bump));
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
      if (!likesRes.ok || !commentsRes.ok) notifyError(t('profile.errors.load_incomplete'));
    } catch {
      if (openAnnouncementIdRef.current === id) notifyError(t('profile.errors.load_failed'));
    } finally {
      if (openAnnouncementIdRef.current === id) setLoadingAnnouncementInteractions(false);
    }
  };

  const handleToggleAnnouncementLike = async (ann: PublishedAnnouncement) => {
    if (!session?.access_token) {
      notifyError(t('profile.errors.session_expired'));
      return;
    }
    if (likingAnnouncementIds[ann.id]) return;

    setLikingAnnouncementIds((prev) => ({ ...prev, [ann.id]: true }));
    try {
      const { ok, json } = await callProfilesApi(
        { action: 'toggle_announcement_like', announcement_id: ann.id },
        session.access_token
      );
      if (!ok) throw new Error(json.error || t('profile.errors.like_failed'));
      patchAnnouncement(ann.id, {
        liked_by_me: Boolean(json.liked_by_me),
        likes_count: Number(json.likes_count ?? ann.likes_count),
      });
      if (openAnnouncementIdRef.current === ann.id && announcementTab === 'likes') {
        fetchAnnouncementInteractions(ann.id);
      }
    } catch (err: any) {
      notifyError(err.message || t('profile.errors.like_failed'));
    } finally {
      setLikingAnnouncementIds((prev) => ({ ...prev, [ann.id]: false }));
    }
  };

  const openAnnouncementModal = (ann: PublishedAnnouncement, tab: 'comments' | 'likes') => {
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
    if (!announcementTarget || !session?.access_token) return;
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
      if (!ok) throw new Error(json.error || t('profile.errors.send_failed'));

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
      notifyError(err.message || t('profile.errors.publish_failed'));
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
      if (!ok) throw new Error(json.error || t('profile.errors.delete_failed'));
      setAnnouncementCommentsList((prev) => prev.filter((c) => c.id !== commentId));
      bumpAnnouncementComments(id, -1);
      if (announcementReplyTarget?.id === commentId) setAnnouncementReplyTarget(null);
    } catch (err: any) {
      notifyError(err.message || t('profile.errors.delete_failed'));
    }
  };

  const handleDeleteAnnouncementReply = async (commentId: string, replyId: string) => {
    if (!session?.access_token) return;
    try {
      const { ok, json } = await callProfilesApi(
        { action: 'delete_announcement_reply', reply_id: replyId },
        session.access_token
      );
      if (!ok) throw new Error(json.error || t('profile.errors.delete_failed'));
      setAnnouncementCommentsList((prev) =>
        prev.map((c) =>
          c.id === commentId
            ? { ...c, replies: (c.replies || []).filter((r) => r.id !== replyId) }
            : c
        )
      );
    } catch (err: any) {
      notifyError(err.message || t('profile.errors.delete_failed'));
    }
  };

  const handleSendReply = async () => {
    if (!replyTargetId || !session?.access_token) return;
    const trimmed = replyInput.trim();
    if (!trimmed) return;

    setActivityError(null);
    setSubmittingReply(true);
    try {
      const { ok, json } = await callProfilesApi(
        { action: 'add_reply', comment_id: replyTargetId, content: trimmed },
        session.access_token
      );
      if (!ok) throw new Error(json.error || t('profile.errors.send_reply_failed'));

      const targetId = replyTargetId;
      if (json.reply) {
        setComments((prev) =>
          prev.map((c) =>
            c.id === targetId ? { ...c, replies: [...(c.replies || []), json.reply] } : c
          )
        );
      }
      setReplyInput('');
      setReplyTargetId(null);
    } catch (err: any) {
      setActivityError(err.message || t('profile.errors.send_reply_failed'));
    } finally {
      setSubmittingReply(false);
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
        setComments((prev) =>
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

  const handleDeleteComment = async (commentId: string) => {
    if (!session?.access_token) return;
    try {
      const { ok } = await callProfilesApi(
        { action: 'delete_comment', comment_id: commentId },
        session.access_token
      );
      if (ok) {
        setComments((prev) => prev.filter((c) => c.id !== commentId));
        setProfileData((prev) =>
          prev ? { ...prev, comments_count: Math.max(0, (prev.comments_count || 0) - 1) } : prev
        );
        if (replyTargetId === commentId) setReplyTargetId(null);
      }
    } catch {
      // Ignorer
    }
  };

  const myUserId = session?.user?.id;
  const defaultUser = t('profile.default_user');

  const initials = fullName
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const savedCat = profileData?.objective_category
    ? CATEGORY_CONFIG[profileData.objective_category]
    : null;
  const accent = savedCat?.color ?? '#3B82F6';
  const isPublicSaved = profileData?.account_type === 'public';
  const starsCount = profileData?.stars_count || 0;
  const starsSum = Number(profileData?.stars_sum ?? 0);

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="light-content" backgroundColor="#070E26" />

      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} accessibilityLabel={t('profile.back')} onPress={goHome}>
          <Ionicons name="arrow-back" size={22} color="#FFFFFF" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{t('profile.header_title')}</Text>
        <View style={{ width: 38 }} />
      </View>

      {loadingProfile ? (
        <View style={styles.centerState}>
          <ActivityIndicator size="large" color="#3B82F6" />
        </View>
      ) : (
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={styles.pageScroll}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.pageRow}>
            <View style={styles.leftPane}>
              <TouchableOpacity
                style={styles.heroPhoto}
                activeOpacity={0.9}
                onPress={pickAndUploadAvatar}
                disabled={uploadingAvatar}
              >
                {avatarUrl ? (
                  <Image
                    source={{ uri: avatarUrl }}
                    style={StyleSheet.absoluteFillObject}
                    resizeMode="cover"
                  />
                ) : (
                  <Text style={styles.heroInitials}>{initials || 'U'}</Text>
                )}

                <View style={styles.cameraPill}>
                  {uploadingAvatar ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <Ionicons name="camera" size={16} color="#FFFFFF" />
                  )}
                  <Text style={styles.cameraPillText}>
                    {uploadingAvatar ? t('profile.uploading') : t('profile.change_photo')}
                  </Text>
                </View>

                <View style={styles.heroOverlay}>
                  <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                    <Text style={styles.heroName} numberOfLines={2}>
                      {fullName || defaultUser}
                    </Text>
                    {isVerified && (
                      <Ionicons
                        name="checkmark-circle"
                        size={24}
                        color="#3B82F6"
                        style={{ marginLeft: 8 }}
                      />
                    )}
                  </View>
                  <View style={styles.heroMeta}>
                    {isPublicSaved && savedCat ? (
                      <>
                        <Ionicons name={savedCat.icon} size={16} color={savedCat.color} />
                        <Text style={[styles.heroCategory, { color: savedCat.color }]}>
                          {t(savedCat.label)}
                        </Text>
                      </>
                    ) : (
                      <Text style={styles.heroPrivate}>{email}</Text>
                    )}
                  </View>
                </View>
              </TouchableOpacity>

              <View style={styles.previewInfo}>
                {isPublicSaved ? (
                  <>
                    <View style={[styles.objectiveWrap, { borderLeftColor: accent }]}>
                      <Text style={[styles.objectiveLabel, { color: accent }]}>
                        {t('profile.objective_label')}
                      </Text>
                      <Text style={styles.objectiveText}>
                        {profileData?.objective_description || t('profile.no_description')}
                      </Text>
                    </View>

                    <View style={styles.statsRow}>
                      <View style={styles.statItem}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                          <Ionicons name="star" size={18} color="#FBBF24" />
                          <Text style={styles.statValue}>{starsSum}</Text>
                        </View>
                        <Text style={styles.statLabel}>
                          {t('profile.stars_label', { count: starsCount })}
                        </Text>
                      </View>
                      <View style={styles.statDivider} />
                      <View style={styles.statItem}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                          <Ionicons name="chatbubble-outline" size={17} color="#94A3B8" />
                          <Text style={styles.statValue}>{profileData?.comments_count || 0}</Text>
                        </View>
                        <Text style={styles.statLabel}>{t('profile.comments_label')}</Text>
                      </View>
                      <View style={styles.statDivider} />
                      <View style={styles.statItem}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                          <Ionicons name="eye-outline" size={18} color="#94A3B8" />
                          <Text style={styles.statValue}>{profileData?.views_count || 0}</Text>
                        </View>
                        <Text style={styles.statLabel}>{t('profile.views_label')}</Text>
                      </View>
                    </View>

                    {profileData?.slug ? (
                      <View style={styles.actionsRow}>
                        <TouchableOpacity style={styles.outlineBtn} onPress={handleOpenPublicPage}>
                          <Ionicons name="open-outline" size={17} color="#93C5FD" />
                          <Text style={styles.outlineBtnText}>{t('profile.view_public_page')}</Text>
                        </TouchableOpacity>
                        <TouchableOpacity style={styles.outlineBtn} onPress={handleShareMyProfile}>
                          <Ionicons name="share-social-outline" size={17} color="#93C5FD" />
                          <Text style={styles.outlineBtnText}>{t('profile.share_link')}</Text>
                        </TouchableOpacity>
                      </View>
                    ) : null}
                  </>
                ) : (
                  <View style={styles.privateNotice}>
                    <Ionicons name="lock-closed-outline" size={20} color="#F59E0B" />
                    <Text style={styles.privateNoticeText}>{t('profile.private_notice')}</Text>
                  </View>
                )}

                <View style={styles.quickNavRow}>
                  <TouchableOpacity
                    style={styles.quickNavBtnBoost}
                    activeOpacity={0.85}
                    onPress={() => router.push('/boost' as any)}
                  >
                    <Ionicons name="rocket-outline" size={17} color="#FCD34D" />
                    <Text style={styles.quickNavTextBoost}>{t('profile.quick_nav.boost')}</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.quickNavBtnVerify}
                    activeOpacity={0.85}
                    onPress={() => router.push('/veri' as any)}
                  >
                    <Ionicons name="checkmark-circle-outline" size={17} color="#60A5FA" />
                    <Text style={styles.quickNavTextVerify}>{t('profile.quick_nav.verify')}</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.quickNavBtnInfo}
                    activeOpacity={0.85}
                    onPress={() => router.push('/savoir' as any)}
                  >
                    <Ionicons name="information-circle-outline" size={17} color="#CBD5E1" />
                    <Text style={styles.quickNavTextInfo}>{t('profile.quick_nav.info')}</Text>
                  </TouchableOpacity>
                </View>
              </View>
            </View>

            <View style={styles.formPane}>
              <Text style={styles.formTitle}>{t('profile.edit_title')}</Text>
              <Text style={styles.emailText}>{email}</Text>

              {statusMessage && (
                <View
                  style={[
                    styles.statusBanner,
                    statusMessage.type === 'success' ? styles.statusSuccess : styles.statusError,
                  ]}
                >
                  <Text
                    style={
                      statusMessage.type === 'success'
                        ? styles.statusSuccessText
                        : styles.statusErrorText
                    }
                  >
                    {statusMessage.text}
                  </Text>
                </View>
              )}

              <Text style={styles.label}>{t('profile.language_label')}</Text>
              <View style={styles.langRow}>
                {SUPPORTED_LANGUAGES.map((code) => {
                  const active = language === code;
                  return (
                    <TouchableOpacity
                      key={code}
                      style={[styles.langBtn, active && styles.langBtnActive]}
                      onPress={() => handleChangeLanguage(code)}
                      disabled={savingLanguage}
                    >
                      <Text style={[styles.langCode, active && styles.langCodeActive]}>
                        {code.toUpperCase()}
                      </Text>
                      <Text style={[styles.langName, active && styles.langNameActive]}>
                        {LANGUAGE_NAMES[code]}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <Text style={styles.label}>{t('profile.visibility_label')}</Text>
              <View style={styles.switchRow}>
                <TouchableOpacity
                  style={[styles.switchBtn, accountType === 'public' && styles.switchBtnActive]}
                  onPress={() => setAccountType('public')}
                >
                  <Ionicons
                    name="globe-outline"
                    size={16}
                    color={accountType === 'public' ? '#FFFFFF' : '#94A3B8'}
                  />
                  <Text
                    style={[
                      styles.switchBtnText,
                      accountType === 'public' && styles.switchBtnTextActive,
                    ]}
                  >
                    {t('profile.visibility_public')}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.switchBtn, accountType === 'private' && styles.switchBtnActive]}
                  onPress={() => setAccountType('private')}
                >
                  <Ionicons
                    name="lock-closed-outline"
                    size={16}
                    color={accountType === 'private' ? '#FFFFFF' : '#94A3B8'}
                  />
                  <Text
                    style={[
                      styles.switchBtnText,
                      accountType === 'private' && styles.switchBtnTextActive,
                    ]}
                  >
                    {t('profile.visibility_private')}
                  </Text>
                </TouchableOpacity>
              </View>

              <Text style={styles.label}>{t('profile.full_name_label')}</Text>
              <TextInput
                style={styles.input}
                value={fullName}
                onChangeText={setFullName}
                placeholder={t('profile.full_name_placeholder')}
                placeholderTextColor="#64748B"
              />

              {accountType === 'public' && (
                <>
                  <Text style={styles.label}>{t('profile.category_label')}</Text>
                  <View style={styles.categoryRow}>
                    {(Object.keys(CATEGORY_CONFIG) as ObjectiveCategory[]).map((key) => {
                      const cfg = CATEGORY_CONFIG[key];
                      const selected = objectiveCategory === key;
                      return (
                        <TouchableOpacity
                          key={key}
                          style={[
                            styles.categoryBtn,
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
                            style={[styles.categoryBtnText, selected && { color: cfg.color }]}
                          >
                            {t(cfg.label)}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>

                  <Text style={styles.label}>{t('profile.your_objective_label')}</Text>
                  <TextInput
                    style={[styles.input, styles.textArea]}
                    value={objectiveDescription}
                    onChangeText={setObjectiveDescription}
                    placeholder={t('profile.objective_placeholder')}
                    placeholderTextColor="#64748B"
                    multiline
                    numberOfLines={5}
                  />
                  <Text style={styles.hint}>
                    {t('profile.min_chars_hint', { count: objectiveDescription.trim().length })}
                  </Text>
                </>
              )}

              <TouchableOpacity
                style={styles.saveBtn}
                onPress={handleSaveProfile}
                disabled={saving}
                activeOpacity={0.85}
              >
                {saving ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={styles.saveBtnText}>{t('profile.save_btn')}</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>

          {/* ===== Mes annonces publiées ===== */}
          <View style={styles.announcementsWrap}>
            <View style={styles.announcementsHeaderRow}>
              <Text style={styles.colTitle}>
                {t('profile.my_announcements', { count: publishedAnnouncements.length })}
              </Text>
              <TouchableOpacity
                style={styles.createAnnouncementBtn}
                activeOpacity={0.85}
                onPress={() => router.push('/annonce' as any)}
              >
                <Ionicons name="add-circle-outline" size={18} color="#FFFFFF" />
                <Text style={styles.createAnnouncementBtnText}>
                  {t('profile.create_announcement')}
                </Text>
              </TouchableOpacity>
            </View>

            {loadingAnnouncements ? (
              <ActivityIndicator color="#3B82F6" style={{ marginVertical: 14 }} />
            ) : publishedAnnouncements.length === 0 ? (
              <Text style={styles.emptyText}>{t('profile.empty_announcements')}</Text>
            ) : (
              publishedAnnouncements.map((item) => (
                <View key={item.id} style={styles.announcementCard}>
                  <Text style={styles.announcementCardTitle} numberOfLines={2}>
                    {item.title}
                  </Text>
                  <RenderVerifiedLinksText
                    text={item.content}
                    isAuthorVerified={isVerified}
                    textStyle={styles.announcementCardBody}
                  />
                  {Array.isArray(item.image_urls) && item.image_urls.length > 0 && (
                    <View style={styles.mediaPreviewRow}>
                      {item.image_urls.map((url, idx) => (
                        <Image key={idx} source={{ uri: url }} style={styles.cardImageThumb} />
                      ))}
                    </View>
                  )}
                  {Array.isArray(item.video_urls) && item.video_urls.length > 0 && (
                    <Text style={styles.metaText}>
                      {t('profile.videos_attached', { count: item.video_urls.length })}
                    </Text>
                  )}
                  {item.link_url ? (
                    <TouchableOpacity
                      onPress={() => Linking.openURL(item.link_url!).catch(() => {})}
                      style={styles.announcementLinkRow}
                    >
                      <Ionicons name="link-outline" size={14} color="#60A5FA" />
                      <Text style={styles.linkText} numberOfLines={1}>
                        {item.link_title || item.link_url}
                      </Text>
                    </TouchableOpacity>
                  ) : null}
                  <View style={styles.announcementStatsRow}>
                    <TouchableOpacity
                      style={styles.announcementStatBtn}
                      accessibilityLabel={t('profile.a11y.like_announcement')}
                      onPress={() => handleToggleAnnouncementLike(item)}
                      disabled={Boolean(likingAnnouncementIds[item.id])}
                    >
                      <Ionicons
                        name={item.liked_by_me ? 'heart' : 'heart-outline'}
                        size={18}
                        color={item.liked_by_me ? '#EF4444' : '#94A3B8'}
                      />
                      <Text style={styles.statTextInline}>{item.likes_count || 0}</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={styles.announcementStatBtn}
                      accessibilityLabel={t('profile.a11y.view_likes')}
                      onPress={() => openAnnouncementModal(item, 'likes')}
                    >
                      <Text style={styles.statSubText}>{t('profile.likes')}</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={styles.announcementStatBtn}
                      accessibilityLabel={t('profile.a11y.announcement_comments')}
                      onPress={() => openAnnouncementModal(item, 'comments')}
                    >
                      <Ionicons name="chatbubble-outline" size={17} color="#94A3B8" />
                      <Text style={styles.statTextInline}>{item.comments_count || 0}</Text>
                    </TouchableOpacity>

                    <Text style={[styles.metaText, { marginLeft: 'auto', marginTop: 0 }]}>
                      {formatDate(item.created_at, language)}
                    </Text>
                  </View>
                </View>
              ))
            )}
          </View>

          {isPublicSaved && (
            <View style={styles.activityWrap}>
              {activityError && (
                <View style={styles.errorBanner}>
                  <Text style={styles.errorBannerText}>{activityError}</Text>
                </View>
              )}

              <View style={styles.activityRow}>
                <View style={styles.starsCol}>
                  <Text style={styles.colTitle}>
                    {t('profile.stars_received_title', { sum: starsSum, count: starsCount })}
                  </Text>

                  {loadingActivity ? (
                    <ActivityIndicator color="#3B82F6" style={{ marginVertical: 20 }} />
                  ) : starsList.length === 0 ? (
                    <Text style={styles.emptyText}>{t('profile.empty_stars')}</Text>
                  ) : (
                    starsList.map((row) => {
                      const authorName = getAuthorName(row, defaultUser);
                      const authorVerified = getAuthorVerified(row);
                      return (
                        <View key={row.id} style={styles.rowItem}>
                          <View style={styles.smallAvatar}>
                            <Text style={styles.smallAvatarText}>
                              {authorName.slice(0, 1).toUpperCase()}
                            </Text>
                          </View>
                          <View style={{ flex: 1 }}>
                            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                              <Text style={styles.authorName} numberOfLines={1}>
                                {authorName}
                              </Text>
                              {authorVerified && (
                                <Ionicons
                                  name="checkmark-circle"
                                  size={15}
                                  color="#3B82F6"
                                  style={{ marginLeft: 5 }}
                                />
                              )}
                            </View>
                            <Text style={styles.metaText}>
                              {formatDate(row.updated_at || row.created_at, language)}
                            </Text>
                          </View>
                          <StarRow value={row.stars} size={15} />
                        </View>
                      );
                    })
                  )}
                </View>

                <View style={styles.commentsCol}>
                  <Text style={styles.colTitle}>
                    {t('profile.comments_received_title', {
                      count: profileData?.comments_count ?? comments.length,
                    })}
                  </Text>

                  {loadingActivity ? (
                    <ActivityIndicator color="#3B82F6" style={{ marginVertical: 20 }} />
                  ) : comments.length === 0 ? (
                    <Text style={styles.emptyText}>{t('profile.empty_comments')}</Text>
                  ) : (
                    comments.map((c) => {
                      const authorName = getAuthorName(c, defaultUser);
                      const authorVerified = getAuthorVerified(c);
                      const isOwnComment = myUserId && getAuthorId(c) === myUserId;
                      return (
                        <View key={c.id} style={styles.cmItem}>
                          <View style={styles.cmHeader}>
                            <View style={styles.smallAvatar}>
                              <Text style={styles.smallAvatarText}>
                                {authorName.slice(0, 1).toUpperCase()}
                              </Text>
                            </View>

                            <View style={{ flex: 1 }}>
                              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                                <Text style={styles.authorName} numberOfLines={1}>
                                  {authorName}
                                </Text>
                                {authorVerified && (
                                  <Ionicons
                                    name="checkmark-circle"
                                    size={15}
                                    color="#3B82F6"
                                    style={{ marginLeft: 5 }}
                                  />
                                )}
                              </View>
                              <Text style={styles.metaText}>{formatDate(c.created_at, language)}</Text>
                            </View>

                            {isOwnComment ? (
                              <TouchableOpacity onPress={() => handleDeleteComment(c.id)}>
                                <Ionicons name="trash-outline" size={17} color="#EF4444" />
                              </TouchableOpacity>
                            ) : null}
                          </View>

                          <RenderVerifiedLinksText
                            text={c.content}
                            isAuthorVerified={authorVerified}
                            textStyle={styles.cmBody}
                          />

                          {(c.replies || []).map((r) => {
                            const replyName = getAuthorName(r, defaultUser);
                            const replyVerified = getAuthorVerified(r);
                            const isMine = myUserId && getAuthorId(r) === myUserId;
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
                                  <View
                                    style={{ flexDirection: 'row', alignItems: 'center', flex: 1 }}
                                  >
                                    <Text style={styles.replyAuthor}>{replyName}</Text>
                                    {replyVerified && (
                                      <Ionicons
                                        name="checkmark-circle"
                                        size={14}
                                        color="#3B82F6"
                                        style={{ marginLeft: 4 }}
                                      />
                                    )}
                                    {isMine ? (
                                      <View style={styles.youBadge}>
                                        <Text style={styles.youBadgeText}>
                                          {t('profile.you_badge')}
                                        </Text>
                                      </View>
                                    ) : null}
                                  </View>
                                  {isMine ? (
                                    <TouchableOpacity
                                      onPress={() => handleDeleteReply(c.id, r.id)}
                                    >
                                      <Ionicons name="trash-outline" size={15} color="#EF4444" />
                                    </TouchableOpacity>
                                  ) : null}
                                </View>
                                <RenderVerifiedLinksText
                                  text={r.content}
                                  isAuthorVerified={replyVerified}
                                  textStyle={styles.cmBody}
                                />
                              </View>
                            );
                          })}

                          {replyTargetId === c.id ? (
                            <View style={styles.replyComposer}>
                              <TextInput
                                style={styles.replyInput}
                                placeholder={t('profile.placeholder_reply')}
                                placeholderTextColor="#64748B"
                                value={replyInput}
                                onChangeText={setReplyInput}
                                multiline
                                autoFocus
                              />
                              <TouchableOpacity
                                style={styles.replySendBtn}
                                onPress={handleSendReply}
                                disabled={submittingReply}
                              >
                                {submittingReply ? (
                                  <ActivityIndicator size="small" color="#FFFFFF" />
                                ) : (
                                  <Ionicons name="send" size={17} color="#FFFFFF" />
                                )}
                              </TouchableOpacity>
                              <TouchableOpacity
                                style={styles.replyCancelBtn}
                                onPress={() => {
                                  setReplyTargetId(null);
                                  setReplyInput('');
                                }}
                              >
                                <Ionicons name="close" size={18} color="#94A3B8" />
                              </TouchableOpacity>
                            </View>
                          ) : (
                            <TouchableOpacity
                              style={styles.replyBtn}
                              onPress={() => {
                                setReplyTargetId(c.id);
                                setReplyInput('');
                              }}
                            >
                              <Text style={styles.replyBtnText}>{t('profile.reply')}</Text>
                            </TouchableOpacity>
                          )}
                        </View>
                      );
                    })
                  )}
                </View>
              </View>
            </View>
          )}
        </ScrollView>
      )}

      {/* MODALE LIKES & COMMENTAIRES D'ANNONCE */}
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
                {announcementTarget?.title || t('profile.announcement_default_title')}
              </Text>
              <TouchableOpacity onPress={() => setAnnouncementTarget(null)}>
                <Ionicons name="close" size={24} color="#94A3B8" />
              </TouchableOpacity>
            </View>

            {announcementTarget && (
              <TouchableOpacity
                style={[styles.announcementStatBtn, { marginBottom: 10, alignSelf: 'flex-start' }]}
                disabled={Boolean(likingAnnouncementIds[announcementTarget.id])}
                onPress={() => handleToggleAnnouncementLike(announcementTarget)}
              >
                <Ionicons
                  name={announcementTarget.liked_by_me ? 'heart' : 'heart-outline'}
                  size={22}
                  color={announcementTarget.liked_by_me ? '#EF4444' : '#94A3B8'}
                />
                <Text style={styles.statTextInline}>
                  {announcementTarget.liked_by_me ? t('profile.unlike') : t('profile.like')}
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
                  {t('profile.comments_tab', { count: announcementTarget?.comments_count || 0 })}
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
                  {t('profile.likes_tab', { count: announcementTarget?.likes_count || 0 })}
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
                  <Text style={styles.emptyInteractionText}>{t('profile.empty_likes')}</Text>
                ) : (
                  announcementLikesList.map((row) => {
                    const displayName = row.user?.full_name || row.full_name || defaultUser;
                    return (
                      <View key={row.id} style={styles.interactionRow}>
                        <View style={styles.smallAvatar}>
                          <Text style={styles.smallAvatarText}>
                            {displayName.slice(0, 1).toUpperCase()}
                          </Text>
                        </View>
                        <Text
                          style={[styles.authorName, { flex: 1, marginLeft: 8 }]}
                          numberOfLines={1}
                        >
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
                      {t('profile.empty_announcement_comments')}
                    </Text>
                  ) : (
                    announcementCommentsList.map((c) => {
                      const isVerifiedAuthor = Boolean(c.user?.is_verified);
                      const authorId = c.user?.id || c.author_id;
                      const displayName = c.user?.full_name || c.full_name || defaultUser;
                      const isOwnComment = Boolean(myUserId && myUserId === authorId);
                      return (
                        <View key={c.id} style={styles.commentItem}>
                          <View style={styles.commentHeader}>
                            <View style={styles.smallAvatar}>
                              <Text style={styles.smallAvatarText}>
                                {displayName.slice(0, 1).toUpperCase()}
                              </Text>
                            </View>

                            <View
                              style={{
                                flex: 1,
                                flexDirection: 'row',
                                alignItems: 'center',
                                marginLeft: 8,
                              }}
                            >
                              <Text style={styles.authorName}>{displayName}</Text>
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
                            textStyle={styles.cmBody}
                          />

                          {session && (
                            <TouchableOpacity
                              style={styles.replyBtn}
                              onPress={() => setAnnouncementReplyTarget(c)}
                            >
                              <Text style={styles.replyBtnText}>{t('profile.reply')}</Text>
                            </TouchableOpacity>
                          )}

                          {(c.replies || []).map((r) => {
                            const replyVerified = Boolean(r.user?.is_verified);
                            const replyAuthorId = r.user?.id || r.author_id;
                            const replyName = r.user?.full_name || r.full_name || defaultUser;
                            const isOwnReply = Boolean(myUserId && myUserId === replyAuthorId);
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
                                  <View
                                    style={{ flexDirection: 'row', alignItems: 'center', flex: 1 }}
                                  >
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
                                  textStyle={styles.cmBody}
                                />
                              </View>
                            );
                          })}
                        </View>
                      );
                    })
                  )}
                </ScrollView>

                <View>
                  {announcementReplyTarget && (
                    <View style={styles.replyChip}>
                      <Text style={styles.replyChipText} numberOfLines={1}>
                        {t('profile.replying_to', {
                          name:
                            announcementReplyTarget.user?.full_name ||
                            announcementReplyTarget.full_name ||
                            defaultUser,
                        })}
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
                          ? t('profile.placeholder_reply')
                          : t('profile.placeholder_comment')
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
              </>
            )}
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  mediaPreviewRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 10,
    marginBottom: 4,
  },
  cardImageThumb: {
    width: 64,
    height: 64,
    borderRadius: 8,
  },
  announcementsWrap: {
    paddingHorizontal: 22,
    paddingTop: 22,
    paddingBottom: 26,
    borderTopWidth: 1,
    borderTopColor: 'rgba(148, 163, 184, 0.16)',
  },
  announcementsHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 6,
  },
  createAnnouncementBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: '#3B82F6',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 999,
  },
  createAnnouncementBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  announcementCard: {
    backgroundColor: '#0D1B4B',
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.2)',
    borderRadius: 12,
    padding: 14,
    marginTop: 10,
  },
  announcementCardTitle: {
    flex: 1,
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
    marginBottom: 6,
  },
  announcementCardBody: {
    color: '#E2E8F0',
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 8,
  },
  announcementLinkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 8,
  },
  announcementStatsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    marginTop: 6,
  },
  announcementStatBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 4,
  },
  statTextInline: {
    color: '#94A3B8',
    fontSize: 13,
    fontWeight: '600',
  },
  statSubText: {
    color: '#93C5FD',
    fontSize: 13,
    fontWeight: '600',
  },
  activityWrap: {
    paddingHorizontal: 22,
    paddingTop: 8,
    paddingBottom: 40,
    borderTopWidth: 1,
    borderTopColor: 'rgba(148, 163, 184, 0.16)',
  },
  activityRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: 40,
  },
  starsCol: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 320,
    maxWidth: '100%',
    paddingTop: 22,
  },
  commentsCol: {
    flexGrow: 1.6,
    flexShrink: 1,
    flexBasis: 460,
    maxWidth: '100%',
    paddingTop: 22,
  },
  colTitle: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '800',
    marginBottom: 12,
  },
  errorBanner: {
    marginTop: 12,
    backgroundColor: 'rgba(239, 68, 68, 0.14)',
    borderWidth: 1,
    borderColor: '#EF4444',
    borderRadius: 12,
    padding: 12,
  },
  errorBannerText: { color: '#FCA5A5', fontSize: 13, fontWeight: '600' },
  emptyText: { color: '#94A3B8', fontSize: 14, paddingVertical: 14 },
  rowItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    gap: 10,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(148, 163, 184, 0.12)',
  },
  smallAvatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(59, 130, 246, 0.25)',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 2,
    overflow: 'hidden',
  },
  smallAvatarText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
  authorName: { color: '#FFFFFF', fontSize: 14, fontWeight: '700', flexShrink: 1 },
  metaText: { color: '#64748B', fontSize: 12, marginTop: 2 },
  cmItem: {
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(148, 163, 184, 0.12)',
  },
  cmHeader: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 8 },
  cmBody: { color: '#E2E8F0', fontSize: 14, lineHeight: 21 },
  linkText: { color: '#60A5FA', textDecorationLine: 'underline', fontWeight: '700' },
  replyItem: {
    marginTop: 10,
    marginLeft: 12,
    paddingLeft: 10,
    borderLeftWidth: 2,
    borderLeftColor: 'rgba(148, 163, 184, 0.25)',
  },
  replyAuthor: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  youBadge: {
    marginLeft: 8,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 6,
    backgroundColor: 'rgba(59, 130, 246, 0.2)',
    borderWidth: 1,
    borderColor: '#3B82F6',
  },
  youBadgeText: { color: '#93C5FD', fontSize: 10, fontWeight: '800' },
  replyBtn: { alignSelf: 'flex-start', marginTop: 10, paddingVertical: 2 },
  replyBtnText: { color: '#93C5FD', fontSize: 12, fontWeight: '700' },
  replyComposer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    marginTop: 12,
  },
  replyInput: {
    flex: 1,
    backgroundColor: '#0D1B4B',
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.25)',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: '#FFFFFF',
    fontSize: 14,
    maxHeight: 110,
  },
  replySendBtn: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: '#3B82F6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  replyCancelBtn: {
    width: 36,
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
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
  safeArea: {
    flex: 1,
    backgroundColor: '#070E26',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#0A1437',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(148, 163, 184, 0.16)',
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  centerState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pageScroll: { flexGrow: 1 },
  pageRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    flexGrow: 1,
    alignContent: 'stretch',
  },
  leftPane: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 420,
    maxWidth: '100%',
  },
  heroPhoto: {
    flexGrow: 1,
    minHeight: 340,
    backgroundColor: 'rgba(59, 130, 246, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  heroInitials: { color: '#FFFFFF', fontSize: 72, fontWeight: '800' },
  cameraPill: {
    position: 'absolute',
    top: 14,
    right: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: 'rgba(7, 14, 38, 0.75)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.2)',
  },
  cameraPillText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  heroOverlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 22,
    paddingVertical: 18,
    backgroundColor: 'rgba(7, 14, 38, 0.72)',
  },
  heroName: {
    color: '#FFFFFF',
    fontSize: 28,
    fontWeight: '800',
    letterSpacing: -0.5,
    flexShrink: 1,
  },
  heroMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 6,
  },
  heroCategory: { fontSize: 14, fontWeight: '700' },
  heroPrivate: { color: '#94A3B8', fontSize: 13, fontWeight: '600' },
  previewInfo: {
    padding: 22,
  },
  objectiveWrap: {
    borderLeftWidth: 3,
    paddingLeft: 16,
  },
  objectiveLabel: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 1,
    textTransform: 'uppercase',
    marginBottom: 6,
  },
  objectiveText: {
    color: '#F1F5F9',
    fontSize: 16,
    lineHeight: 24,
  },
  statsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 22,
    paddingVertical: 14,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.16)',
  },
  statItem: {
    flex: 1,
    alignItems: 'center',
    gap: 4,
  },
  statValue: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '800',
  },
  statLabel: {
    color: '#94A3B8',
    fontSize: 12,
    fontWeight: '600',
  },
  statDivider: {
    width: 1,
    height: 32,
    backgroundColor: 'rgba(148, 163, 184, 0.16)',
  },
  actionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginTop: 18,
  },
  outlineBtn: {
    flexGrow: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(147, 197, 253, 0.4)',
    backgroundColor: 'rgba(59, 130, 246, 0.1)',
  },
  outlineBtnText: {
    color: '#93C5FD',
    fontSize: 13,
    fontWeight: '700',
  },
  quickNavRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginTop: 14,
  },
  quickNavBtnBoost: {
    flexGrow: 1,
    flexBasis: 140,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.5)',
    backgroundColor: 'rgba(245, 158, 11, 0.14)',
  },
  quickNavTextBoost: {
    color: '#FCD34D',
    fontSize: 13,
    fontWeight: '700',
  },
  quickNavBtnVerify: {
    flexGrow: 1,
    flexBasis: 140,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(59, 130, 246, 0.5)',
    backgroundColor: 'rgba(59, 130, 246, 0.16)',
  },
  quickNavTextVerify: {
    color: '#93C5FD',
    fontSize: 13,
    fontWeight: '700',
  },
  quickNavBtnInfo: {
    flexGrow: 1,
    flexBasis: 110,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.35)',
    backgroundColor: 'rgba(148, 163, 184, 0.1)',
  },
  quickNavTextInfo: {
    color: '#E2E8F0',
    fontSize: 13,
    fontWeight: '700',
  },
  privateNotice: {
    flexDirection: 'row',
    gap: 12,
    padding: 14,
    borderRadius: 12,
    backgroundColor: 'rgba(245, 158, 11, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.35)',
  },
  privateNoticeText: {
    flex: 1,
    color: '#FDE68A',
    fontSize: 13,
    lineHeight: 19,
  },
  langRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  langBtn: {
    flexGrow: 1,
    flexBasis: 90,
    alignItems: 'center',
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: '#0D1B4B',
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.25)',
  },
  langBtnActive: {
    borderColor: '#3B82F6',
    backgroundColor: 'rgba(59, 130, 246, 0.2)',
  },
  langCode: {
    color: '#94A3B8',
    fontSize: 15,
    fontWeight: '800',
  },
  langCodeActive: {
    color: '#FFFFFF',
  },
  langName: {
    color: '#64748B',
    fontSize: 11,
    fontWeight: '600',
    marginTop: 2,
  },
  langNameActive: {
    color: '#BFDBFE',
  },
  formPane: {
    flexGrow: 1.1,
    flexShrink: 1,
    flexBasis: 440,
    maxWidth: '100%',
    padding: 22,
    paddingBottom: 36,
    borderLeftWidth: 0,
  },
  formTitle: {
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  emailText: {
    fontSize: 13,
    color: '#94A3B8',
    marginTop: 4,
    marginBottom: 6,
  },
  statusBanner: {
    padding: 12,
    borderRadius: 12,
    marginTop: 12,
    borderWidth: 1,
  },
  statusSuccess: {
    backgroundColor: 'rgba(16, 185, 129, 0.14)',
    borderColor: '#10B981',
  },
  statusError: {
    backgroundColor: 'rgba(239, 68, 68, 0.14)',
    borderColor: '#EF4444',
  },
  statusSuccessText: {
    color: '#6EE7B7',
    fontSize: 13,
    fontWeight: '600',
  },
  statusErrorText: {
    color: '#FCA5A5',
    fontSize: 13,
    fontWeight: '600',
  },
  label: {
    color: '#CBD5E1',
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 8,
    marginTop: 18,
  },
  switchRow: {
    flexDirection: 'row',
    gap: 10,
  },
  switchBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: '#0D1B4B',
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.25)',
  },
  switchBtnActive: {
    borderColor: '#3B82F6',
    backgroundColor: 'rgba(59, 130, 246, 0.2)',
  },
  switchBtnText: {
    color: '#94A3B8',
    fontSize: 12,
    fontWeight: '700',
  },
  switchBtnTextActive: {
    color: '#FFFFFF',
  },
  input: {
    backgroundColor: '#0D1B4B',
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.25)',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: '#FFFFFF',
    fontSize: 14,
  },
  textArea: {
    minHeight: 120,
    textAlignVertical: 'top',
  },
  hint: {
    color: '#64748B',
    fontSize: 12,
    marginTop: 6,
  },
  categoryRow: {
    flexDirection: 'row',
    gap: 8,
  },
  categoryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 11,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.25)',
    backgroundColor: '#0D1B4B',
  },
  categoryBtnText: {
    color: '#94A3B8',
    fontSize: 12,
    fontWeight: '700',
  },
  saveBtn: {
    backgroundColor: '#3B82F6',
    borderRadius: 999,
    paddingVertical: 15,
    alignItems: 'center',
    marginTop: 26,
  },
  saveBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
  },
});
