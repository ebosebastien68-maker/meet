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
import { API_BASE_URL } from '../lib/api';
import i18next from '../i18n';
import { SUPPORTED_LANGUAGES, AppLanguage, saveStoredLanguage } from '../services/storage';

const SESSION_STORAGE_KEY = '@new_relation_user_session';
const MAX_PENDING_ANNOUNCEMENTS = 5;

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

interface PendingAnnouncement {
  id: string;
  profile_id: string;
  title: string;
  content: string;
  image_urls?: string[];
  video_urls?: string[];
  link_url?: string | null;
  link_title?: string | null;
  created_at: string;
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

const LANGUAGE_NAMES: Record<AppLanguage, string> = {
  fr: 'Français',
  en: 'English',
  es: 'Español',
  pt: 'Português',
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

function formatDate(iso?: string | null): string {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleDateString('fr-FR', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return '';
  }
}

function getAuthorName(item: { user?: ActivityUser | null; full_name?: string | null }): string {
  return item.user?.full_name || item.full_name || 'Utilisateur';
}

function getAuthorVerified(item: { user?: ActivityUser | null; is_verified?: boolean }): boolean {
  return Boolean(item.user?.is_verified ?? item.is_verified);
}

function getAuthorId(item: { user?: ActivityUser | null; author_id?: string }): string | undefined {
  return item.user?.id || item.author_id;
}

export default function ProfileScreen() {
  const router = useRouter();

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

  // Annonces (provisoires & publiées)
  const [pendingAnnouncements, setPendingAnnouncements] = useState<PendingAnnouncement[]>([]);
  const [publishedAnnouncements, setPublishedAnnouncements] = useState<PublishedAnnouncement[]>([]);
  const [loadingAnnouncements, setLoadingAnnouncements] = useState<boolean>(false);
  const [announcementError, setAnnouncementError] = useState<string | null>(null);
  const [announcementSuccess, setAnnouncementSuccess] = useState<string | null>(null);
  const [newTitle, setNewTitle] = useState<string>('');
  const [newContent, setNewContent] = useState<string>('');
  const [newLinkUrl, setNewLinkUrl] = useState<string>('');
  const [newLinkTitle, setNewLinkTitle] = useState<string>('');
  const [newImageUrls, setNewImageUrls] = useState<string[]>([]);
  const [newVideoUrls, setNewVideoUrls] = useState<string[]>([]);
  const [uploadingMedia, setUploadingMedia] = useState<'image' | 'video' | null>(null);
  const [creatingAnnouncement, setCreatingAnnouncement] = useState<boolean>(false);
  const [deletingPendingId, setDeletingPendingId] = useState<string | null>(null);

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
    else Alert.alert('Erreur', message);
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
    context: 'avatar' | 'announcement_image' | 'announcement_video'
  ): Promise<{ signed_url: string; path: string; public_url: string }> => {
    if (!session?.access_token) {
      throw new Error('Session expirée.');
    }

    const { ok: signOk, json: signJson } = await callProfileBackend(
      { action: 'get-upload-url', context },
      session.access_token
    );
    if (!signOk || !signJson.signed_url || !signJson.path || !signJson.public_url) {
      throw new Error(signJson.error || 'Impossible d’obtenir l’autorisation d’upload.');
    }

    const localFileResponse = await fetch(asset.uri);
    const fileBlob = await localFileResponse.blob();
    const fallbackType = context === 'announcement_video' ? 'video/mp4' : 'image/jpeg';
    const contentType = asset.mimeType || fileBlob.type || fallbackType;

    const uploadRes = await fetch(signJson.signed_url, {
      method: 'PUT',
      headers: {
        'Content-Type': contentType,
      },
      body: fileBlob,
    });

    if (!uploadRes.ok) {
      throw new Error('Échec de l’envoi du fichier vers le stockage.');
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
        Alert.alert('Permission requise', 'Autorisez l’accès à vos photos pour changer votre avatar.');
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
        throw new Error(confirmJson.error || 'Erreur lors de l’enregistrement de la photo.');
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

      setStatusMessage({ type: 'success', text: 'Photo de profil mise à jour.' });
    } catch (err: any) {
      setStatusMessage({ type: 'error', text: err.message || 'Erreur lors de l’upload.' });
    } finally {
      setUploadingAvatar(false);
    }
  };

  const pickAndUploadAnnouncementMedia = async (type: 'image' | 'video') => {
    if (!session?.access_token || uploadingMedia) return;
    setAnnouncementError(null);
    setAnnouncementSuccess(null);

    if (Platform.OS !== 'web') {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        Alert.alert(
          'Permission requise',
          'Autorisez l’accès à votre galerie pour ajouter des médias à votre annonce.'
        );
        return;
      }
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: type === 'image' ? ['images'] : ['videos'],
      allowsEditing: false,
      quality: 0.85,
    });

    if (result.canceled || !result.assets?.[0]) {
      return;
    }

    setUploadingMedia(type);
    try {
      const context = type === 'image' ? 'announcement_image' : 'announcement_video';
      const uploaded = await uploadMediaViaSignedUrl(result.assets[0], context);
      if (type === 'image') {
        setNewImageUrls((prev) => [...prev, uploaded.public_url]);
      } else {
        setNewVideoUrls((prev) => [...prev, uploaded.public_url]);
      }
    } catch (err: any) {
      setAnnouncementError(err.message || 'Erreur lors de l’envoi du média.');
    } finally {
      setUploadingMedia(null);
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
        throw new Error(json.error || 'Impossible de mettre à jour le profil.');
      }

      setProfileData(json.profile);
      const updatedSession: AuthSession = {
        ...session,
        profile: json.profile,
      };
      setSession(updatedSession);
      await AsyncStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(updatedSession));

      setStatusMessage({ type: 'success', text: 'Profil enregistré avec succès.' });
    } catch (err: any) {
      setStatusMessage({ type: 'error', text: err.message || 'Erreur de mise à jour.' });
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
        throw new Error(json.error || 'Impossible d’enregistrer la langue.');
      }

      setProfileData(json.profile);
      const updatedSession: AuthSession = { ...session, profile: json.profile };
      setSession(updatedSession);
      await AsyncStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(updatedSession));

      setStatusMessage({ type: 'success', text: 'Langue enregistrée.' });
    } catch (err: any) {
      setStatusMessage({
        type: 'error',
        text: err.message || 'Impossible d’enregistrer la langue.',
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
    const intro = `Découvrez mon profil sur MEET pour répondre à mon objectif :`;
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
            text: 'Message copié. Vous pouvez le coller pour le partager.',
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
        setActivityError(starsRes.json?.error || 'Impossible de charger les étoiles.');
      }

      if (commentsRes.ok) {
        const list: CommentItem[] = Array.isArray(commentsRes.json.comments)
          ? commentsRes.json.comments
          : [];
        setComments(list);
        setProfileData((prev) => (prev ? { ...prev, comments_count: list.length } : prev));
      } else {
        setActivityError(commentsRes.json?.error || 'Impossible de charger les commentaires.');
      }
    } catch (err: any) {
      setActivityError(err?.message || 'Erreur lors du chargement de l’activité.');
    } finally {
      setLoadingActivity(false);
    }
  };

  const loadAnnouncements = async (token: string) => {
    setLoadingAnnouncements(true);
    try {
      const [pendingRes, publishedRes] = await Promise.all([
        callProfileBackend({ action: 'list_my_pending_announcements' }, token),
        callProfileBackend({ action: 'list_my_announcements' }, token),
      ]);

      if (pendingRes.ok) {
        setPendingAnnouncements(pendingRes.json.pending_announcements || []);
      }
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

  const handleCreatePendingAnnouncement = async () => {
    if (!session?.access_token) return;
    setAnnouncementError(null);
    setAnnouncementSuccess(null);

    if (pendingAnnouncements.length >= MAX_PENDING_ANNOUNCEMENTS) {
      setAnnouncementError(
        `Limite atteinte (${MAX_PENDING_ANNOUNCEMENTS} annonces en attente maximum).`
      );
      return;
    }

    const title = newTitle.trim();
    const content = newContent.trim();
    if (title.length < 3) {
      setAnnouncementError('Le titre doit contenir au moins 3 caractères.');
      return;
    }
    if (content.length < 5) {
      setAnnouncementError('Le contenu doit contenir au moins 5 caractères.');
      return;
    }

    setCreatingAnnouncement(true);
    try {
      const { ok, json } = await callProfileBackend(
        {
          action: 'create_pending_announcement',
          title,
          content,
          image_urls: newImageUrls,
          video_urls: newVideoUrls,
          link_url: newLinkUrl.trim() || undefined,
          link_title: newLinkTitle.trim() || undefined,
        },
        session.access_token
      );
      if (!ok || !json.pending_announcement) {
        throw new Error(json.error || 'Impossible de créer l’annonce provisoire.');
      }

      setPendingAnnouncements((prev) => [json.pending_announcement, ...prev]);
      setNewTitle('');
      setNewContent('');
      setNewImageUrls([]);
      setNewVideoUrls([]);
      setNewLinkUrl('');
      setNewLinkTitle('');
      setAnnouncementSuccess('Annonce envoyée pour validation.');
    } catch (err: any) {
      setAnnouncementError(err.message || 'Erreur lors de la création de l’annonce.');
    } finally {
      setCreatingAnnouncement(false);
    }
  };

  const handleDeletePendingAnnouncement = async (pendingId: string) => {
    if (!session?.access_token) return;
    setAnnouncementError(null);
    setDeletingPendingId(pendingId);
    try {
      const { ok, json } = await callProfileBackend(
        { action: 'delete_my_pending_announcement', pending_id: pendingId },
        session.access_token
      );
      if (!ok) {
        throw new Error(json.error || 'Impossible de supprimer cette annonce.');
      }
      setPendingAnnouncements((prev) => prev.filter((item) => item.id !== pendingId));
    } catch (err: any) {
      setAnnouncementError(err.message || 'Erreur lors de la suppression.');
    } finally {
      setDeletingPendingId(null);
    }
  };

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
      if (!likesRes.ok || !commentsRes.ok) notifyError('Chargement incomplet.');
    } catch {
      if (openAnnouncementIdRef.current === id) notifyError('Chargement impossible.');
    } finally {
      if (openAnnouncementIdRef.current === id) setLoadingAnnouncementInteractions(false);
    }
  };

  const handleToggleAnnouncementLike = async (ann: PublishedAnnouncement) => {
    if (!session?.access_token) {
      notifyError('Session expirée.');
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
      notifyError(err.message || 'Impossible de modifier le like.');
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
      notifyError(err.message || 'Impossible de publier le message.');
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
      notifyError(err.message || 'Suppression impossible.');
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
      notifyError(err.message || 'Suppression impossible.');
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
      if (!ok) throw new Error(json.error || 'Impossible d’envoyer la réponse.');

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
      setActivityError(err.message || 'Impossible d’envoyer la réponse.');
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
  const pendingFull = pendingAnnouncements.length >= MAX_PENDING_ANNOUNCEMENTS;

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="light-content" backgroundColor="#070E26" />

      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} accessibilityLabel="Retour" onPress={goHome}>
          <Ionicons name="arrow-back" size={22} color="#FFFFFF" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Mon profil</Text>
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
                    {uploadingAvatar ? 'Envoi...' : 'Changer la photo'}
                  </Text>
                </View>

                <View style={styles.heroOverlay}>
                  <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                    <Text style={styles.heroName} numberOfLines={2}>
                      {fullName || 'Utilisateur'}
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
                          {savedCat.label}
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
                      <Text style={[styles.objectiveLabel, { color: accent }]}>Objectif</Text>
                      <Text style={styles.objectiveText}>
                        {profileData?.objective_description || 'Aucune description renseignée.'}
                      </Text>
                    </View>

                    <View style={styles.statsRow}>
                      <View style={styles.statItem}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                          <Ionicons name="star" size={18} color="#FBBF24" />
                          <Text style={styles.statValue}>{starsSum}</Text>
                        </View>
                        <Text style={styles.statLabel}>
                          étoiles ({starsCount} avis)
                        </Text>
                      </View>
                      <View style={styles.statDivider} />
                      <View style={styles.statItem}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                          <Ionicons name="chatbubble-outline" size={17} color="#94A3B8" />
                          <Text style={styles.statValue}>{profileData?.comments_count || 0}</Text>
                        </View>
                        <Text style={styles.statLabel}>commentaires</Text>
                      </View>
                      <View style={styles.statDivider} />
                      <View style={styles.statItem}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                          <Ionicons name="eye-outline" size={18} color="#94A3B8" />
                          <Text style={styles.statValue}>{profileData?.views_count || 0}</Text>
                        </View>
                        <Text style={styles.statLabel}>vues</Text>
                      </View>
                    </View>

                    {profileData?.slug ? (
                      <View style={styles.actionsRow}>
                        <TouchableOpacity style={styles.outlineBtn} onPress={handleOpenPublicPage}>
                          <Ionicons name="open-outline" size={17} color="#93C5FD" />
                          <Text style={styles.outlineBtnText}>Voir ma page publique</Text>
                        </TouchableOpacity>
                        <TouchableOpacity style={styles.outlineBtn} onPress={handleShareMyProfile}>
                          <Ionicons name="share-social-outline" size={17} color="#93C5FD" />
                          <Text style={styles.outlineBtnText}>Partager mon lien</Text>
                        </TouchableOpacity>
                      </View>
                    ) : null}
                  </>
                ) : (
                  <View style={styles.privateNotice}>
                    <Ionicons name="lock-closed-outline" size={20} color="#F59E0B" />
                    <Text style={styles.privateNoticeText}>
                      Votre compte est privé : il n’apparaît pas dans la liste des profils. Passez en
                      public pour être découvert et recevoir des étoiles et des commentaires.
                    </Text>
                  </View>
                )}

                <View style={styles.quickNavRow}>
                  <TouchableOpacity
                    style={styles.quickNavBtnBoost}
                    activeOpacity={0.85}
                    onPress={() => router.push('/boost' as any)}
                  >
                    <Ionicons name="rocket-outline" size={17} color="#FCD34D" />
                    <Text style={styles.quickNavTextBoost}>Booster mon profil</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.quickNavBtnVerify}
                    activeOpacity={0.85}
                    onPress={() => router.push('/veri' as any)}
                  >
                    <Ionicons name="checkmark-circle-outline" size={17} color="#60A5FA" />
                    <Text style={styles.quickNavTextVerify}>Vérifier mon profil</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.quickNavBtnInfo}
                    activeOpacity={0.85}
                    onPress={() => router.push('/savoir' as any)}
                  >
                    <Ionicons name="information-circle-outline" size={17} color="#CBD5E1" />
                    <Text style={styles.quickNavTextInfo}>À Savoir</Text>
                  </TouchableOpacity>
                </View>
              </View>
            </View>

            <View style={styles.formPane}>
              <Text style={styles.formTitle}>Modifier mon profil</Text>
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

              <Text style={styles.label}>Langue</Text>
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

              <Text style={styles.label}>Visibilité du compte</Text>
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
                    Public (affiché)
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
                    Privé (masqué)
                  </Text>
                </TouchableOpacity>
              </View>

              <Text style={styles.label}>Nom complet</Text>
              <TextInput
                style={styles.input}
                value={fullName}
                onChangeText={setFullName}
                placeholder="Votre nom complet"
                placeholderTextColor="#64748B"
              />

              {accountType === 'public' && (
                <>
                  <Text style={styles.label}>Catégorie d’objectif</Text>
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
                            {cfg.label}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>

                  <Text style={styles.label}>Votre objectif</Text>
                  <TextInput
                    style={[styles.input, styles.textArea]}
                    value={objectiveDescription}
                    onChangeText={setObjectiveDescription}
                    placeholder="Décrivez clairement la relation recherchée..."
                    placeholderTextColor="#64748B"
                    multiline
                    numberOfLines={5}
                  />
                  <Text style={styles.hint}>
                    {objectiveDescription.trim().length}/10 caractères minimum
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
                  <Text style={styles.saveBtnText}>Enregistrer les modifications</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>

          {/* ===== Mes annonces (provisoires & publiées) ===== */}
          <View style={styles.announcementsWrap}>
            <View style={styles.announcementsHeaderRow}>
              <Text style={styles.colTitle}>Mes annonces</Text>
              <View style={[styles.pendingBadge, pendingFull && styles.pendingBadgeFull]}>
                <Text style={[styles.pendingBadgeText, pendingFull && styles.pendingBadgeTextFull]}>
                  En attente : {pendingAnnouncements.length}/{MAX_PENDING_ANNOUNCEMENTS}
                </Text>
              </View>
            </View>

            {announcementError && (
              <View style={styles.errorBanner}>
                <Text style={styles.errorBannerText}>{announcementError}</Text>
              </View>
            )}

            {announcementSuccess && (
              <View style={[styles.statusBanner, styles.statusSuccess]}>
                <Text style={styles.statusSuccessText}>{announcementSuccess}</Text>
              </View>
            )}

            <View style={styles.announcementsRow}>
              <View style={styles.announcementFormCol}>
                <Text style={styles.subTitle}>Nouvelle annonce (validation requise)</Text>

                <Text style={styles.label}>Titre</Text>
                <TextInput
                  style={styles.input}
                  value={newTitle}
                  onChangeText={setNewTitle}
                  placeholder="Titre de votre annonce (min. 3 caractères)"
                  placeholderTextColor="#64748B"
                  editable={!pendingFull && !creatingAnnouncement}
                />

                <Text style={styles.label}>Contenu</Text>
                <TextInput
                  style={[styles.input, styles.announcementTextArea]}
                  value={newContent}
                  onChangeText={setNewContent}
                  placeholder="Décrivez votre annonce en détail..."
                  placeholderTextColor="#64748B"
                  multiline
                  numberOfLines={4}
                  editable={!pendingFull && !creatingAnnouncement}
                />

                <Text style={styles.label}>Médias (images & vidéos)</Text>
                <View style={styles.mediaActionsRow}>
                  <TouchableOpacity
                    style={[
                      styles.mediaBtn,
                      (pendingFull || Boolean(uploadingMedia)) && styles.btnDisabled,
                    ]}
                    onPress={() => pickAndUploadAnnouncementMedia('image')}
                    disabled={pendingFull || Boolean(uploadingMedia)}
                  >
                    {uploadingMedia === 'image' ? (
                      <ActivityIndicator size="small" color="#93C5FD" />
                    ) : (
                      <Ionicons name="image-outline" size={18} color="#93C5FD" />
                    )}
                    <Text style={styles.mediaBtnText}>
                      {uploadingMedia === 'image' ? 'Envoi...' : 'Ajouter une image'}
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[
                      styles.mediaBtn,
                      (pendingFull || Boolean(uploadingMedia)) && styles.btnDisabled,
                    ]}
                    onPress={() => pickAndUploadAnnouncementMedia('video')}
                    disabled={pendingFull || Boolean(uploadingMedia)}
                  >
                    {uploadingMedia === 'video' ? (
                      <ActivityIndicator size="small" color="#93C5FD" />
                    ) : (
                      <Ionicons name="videocam-outline" size={18} color="#93C5FD" />
                    )}
                    <Text style={styles.mediaBtnText}>
                      {uploadingMedia === 'video' ? 'Envoi...' : 'Ajouter une vidéo'}
                    </Text>
                  </TouchableOpacity>
                </View>

                {newImageUrls.length > 0 && (
                  <View style={styles.mediaPreviewRow}>
                    {newImageUrls.map((url, idx) => (
                      <View key={`img-${idx}`} style={styles.mediaThumbWrap}>
                        <Image source={{ uri: url }} style={styles.mediaThumb} />
                        <TouchableOpacity
                          style={styles.mediaRemoveBtn}
                          onPress={() =>
                            setNewImageUrls((prev) => prev.filter((_, i) => i !== idx))
                          }
                        >
                          <Ionicons name="close" size={14} color="#FFFFFF" />
                        </TouchableOpacity>
                      </View>
                    ))}
                  </View>
                )}

                {newVideoUrls.length > 0 && (
                  <View style={styles.videoListWrap}>
                    {newVideoUrls.map((url, idx) => (
                      <View key={`vid-${idx}`} style={styles.videoChip}>
                        <Ionicons name="videocam" size={16} color="#93C5FD" />
                        <Text style={styles.videoChipText} numberOfLines={1}>
                          Vidéo {idx + 1} ajoutée
                        </Text>
                        <TouchableOpacity
                          onPress={() =>
                            setNewVideoUrls((prev) => prev.filter((_, i) => i !== idx))
                          }
                        >
                          <Ionicons name="close-circle" size={18} color="#EF4444" />
                        </TouchableOpacity>
                      </View>
                    ))}
                  </View>
                )}

                <Text style={styles.label}>Lien (optionnel)</Text>
                <TextInput
                  style={styles.input}
                  value={newLinkUrl}
                  onChangeText={setNewLinkUrl}
                  placeholder="https://..."
                  placeholderTextColor="#64748B"
                  autoCapitalize="none"
                  editable={!pendingFull && !creatingAnnouncement}
                />

                <Text style={styles.label}>Titre du lien (optionnel)</Text>
                <TextInput
                  style={styles.input}
                  value={newLinkTitle}
                  onChangeText={setNewLinkTitle}
                  placeholder="Ex : Voir mon site"
                  placeholderTextColor="#64748B"
                  editable={!pendingFull && !creatingAnnouncement}
                />

                <TouchableOpacity
                  style={[
                    styles.saveBtn,
                    (pendingFull || creatingAnnouncement || Boolean(uploadingMedia)) &&
                      styles.btnDisabled,
                  ]}
                  onPress={handleCreatePendingAnnouncement}
                  disabled={pendingFull || creatingAnnouncement || Boolean(uploadingMedia)}
                  activeOpacity={0.85}
                >
                  {creatingAnnouncement ? (
                    <ActivityIndicator color="#FFFFFF" />
                  ) : (
                    <Text style={styles.saveBtnText}>
                      {pendingFull
                        ? `Limite atteinte (${MAX_PENDING_ANNOUNCEMENTS}/${MAX_PENDING_ANNOUNCEMENTS})`
                        : 'Soumettre l’annonce'}
                    </Text>
                  )}
                </TouchableOpacity>
              </View>

              <View style={styles.announcementListCol}>
                <Text style={styles.subTitle}>
                  En attente de validation ({pendingAnnouncements.length})
                </Text>

                {loadingAnnouncements ? (
                  <ActivityIndicator color="#3B82F6" style={{ marginVertical: 14 }} />
                ) : pendingAnnouncements.length === 0 ? (
                  <Text style={styles.emptyText}>Aucune annonce en attente.</Text>
                ) : (
                  pendingAnnouncements.map((item) => (
                    <View key={item.id} style={styles.announcementCard}>
                      <View style={styles.announcementCardHeader}>
                        <Text style={styles.announcementCardTitle} numberOfLines={2}>
                          {item.title}
                        </Text>
                        <TouchableOpacity
                          onPress={() => handleDeletePendingAnnouncement(item.id)}
                          disabled={deletingPendingId === item.id}
                          style={{ padding: 4 }}
                        >
                          {deletingPendingId === item.id ? (
                            <ActivityIndicator size="small" color="#EF4444" />
                          ) : (
                            <Ionicons name="trash-outline" size={18} color="#EF4444" />
                          )}
                        </TouchableOpacity>
                      </View>
                      <Text style={styles.announcementCardBody}>{item.content}</Text>
                      {Array.isArray(item.image_urls) && item.image_urls.length > 0 && (
                        <View style={styles.mediaPreviewRow}>
                          {item.image_urls.map((url, idx) => (
                            <Image key={idx} source={{ uri: url }} style={styles.cardImageThumb} />
                          ))}
                        </View>
                      )}
                      {Array.isArray(item.video_urls) && item.video_urls.length > 0 && (
                        <Text style={styles.metaText}>
                          🎬 {item.video_urls.length} vidéo(s) jointe(s)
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
                      <Text style={styles.metaText}>
                        Soumise le {formatDate(item.created_at)} • En attente
                      </Text>
                    </View>
                  ))
                )}

                <Text style={[styles.subTitle, { marginTop: 24 }]}>
                  Annonces publiées ({publishedAnnouncements.length})
                </Text>

                {loadingAnnouncements ? (
                  <ActivityIndicator color="#3B82F6" style={{ marginVertical: 14 }} />
                ) : publishedAnnouncements.length === 0 ? (
                  <Text style={styles.emptyText}>Aucune annonce publiée pour le moment.</Text>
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
                          🎬 {item.video_urls.length} vidéo(s) jointe(s)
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
                          accessibilityLabel="Liker l'annonce"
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
                          accessibilityLabel="Voir les likes"
                          onPress={() => openAnnouncementModal(item, 'likes')}
                        >
                          <Text style={styles.statSubText}>Likes</Text>
                        </TouchableOpacity>

                        <TouchableOpacity
                          style={styles.announcementStatBtn}
                          accessibilityLabel="Commentaires de l'annonce"
                          onPress={() => openAnnouncementModal(item, 'comments')}
                        >
                          <Ionicons name="chatbubble-outline" size={17} color="#94A3B8" />
                          <Text style={styles.statTextInline}>{item.comments_count || 0}</Text>
                        </TouchableOpacity>

                        <Text style={[styles.metaText, { marginLeft: 'auto', marginTop: 0 }]}>
                          {formatDate(item.created_at)}
                        </Text>
                      </View>
                    </View>
                  ))
                )}
              </View>
            </View>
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
                    Étoiles reçues ({starsSum}) · {starsCount} avis
                  </Text>

                  {loadingActivity ? (
                    <ActivityIndicator color="#3B82F6" style={{ marginVertical: 20 }} />
                  ) : starsList.length === 0 ? (
                    <Text style={styles.emptyText}>Aucune note reçue pour le moment.</Text>
                  ) : (
                    starsList.map((row) => {
                      const authorName = getAuthorName(row);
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
                              {formatDate(row.updated_at || row.created_at)}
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
                    Commentaires ({profileData?.comments_count ?? comments.length})
                  </Text>

                  {loadingActivity ? (
                    <ActivityIndicator color="#3B82F6" style={{ marginVertical: 20 }} />
                  ) : comments.length === 0 ? (
                    <Text style={styles.emptyText}>Aucun commentaire pour le moment.</Text>
                  ) : (
                    comments.map((c) => {
                      const authorName = getAuthorName(c);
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
                              <Text style={styles.metaText}>{formatDate(c.created_at)}</Text>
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
                            const replyName = getAuthorName(r);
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
                                        <Text style={styles.youBadgeText}>Vous</Text>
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
                                placeholder="Écrire une réponse..."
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
                              <Text style={styles.replyBtnText}>Répondre</Text>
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
                {announcementTarget?.title || 'Annonce'}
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
                      Aucun commentaire sur cette annonce.
                    </Text>
                  ) : (
                    announcementCommentsList.map((c) => {
                      const isVerifiedAuthor = Boolean(c.user?.is_verified);
                      const authorId = c.user?.id || c.author_id;
                      const displayName = c.user?.full_name || c.full_name || 'Utilisateur';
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
                              <Text style={styles.replyBtnText}>Répondre</Text>
                            </TouchableOpacity>
                          )}

                          {(c.replies || []).map((r) => {
                            const replyVerified = Boolean(r.user?.is_verified);
                            const replyAuthorId = r.user?.id || r.author_id;
                            const replyName = r.user?.full_name || r.full_name || 'Utilisateur';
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
              </>
            )}
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  mediaActionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  mediaBtn: {
    flexGrow: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 11,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: 'rgba(59, 130, 246, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(59, 130, 246, 0.35)',
  },
  mediaBtnText: {
    color: '#93C5FD',
    fontSize: 13,
    fontWeight: '700',
  },
  mediaPreviewRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 10,
    marginBottom: 4,
  },
  mediaThumbWrap: {
    position: 'relative',
    width: 72,
    height: 72,
    borderRadius: 10,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.3)',
  },
  mediaThumb: {
    width: '100%',
    height: '100%',
  },
  mediaRemoveBtn: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: 'rgba(7, 14, 38, 0.85)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  videoListWrap: {
    marginTop: 10,
    gap: 6,
  },
  videoChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: '#0D1B4B',
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.25)',
  },
  videoChipText: {
    flex: 1,
    color: '#E2E8F0',
    fontSize: 13,
    fontWeight: '600',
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
  announcementsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: 40,
    marginTop: 8,
  },
  announcementFormCol: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 360,
    maxWidth: '100%',
    paddingTop: 12,
  },
  announcementListCol: {
    flexGrow: 1.2,
    flexShrink: 1,
    flexBasis: 400,
    maxWidth: '100%',
    paddingTop: 12,
  },
  subTitle: {
    color: '#E2E8F0',
    fontSize: 14,
    fontWeight: '700',
    marginBottom: 6,
  },
  pendingBadge: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(59, 130, 246, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(59, 130, 246, 0.45)',
  },
  pendingBadgeFull: {
    backgroundColor: 'rgba(245, 158, 11, 0.16)',
    borderColor: 'rgba(245, 158, 11, 0.5)',
  },
  pendingBadgeText: {
    color: '#93C5FD',
    fontSize: 12,
    fontWeight: '700',
  },
  pendingBadgeTextFull: {
    color: '#FCD34D',
  },
  announcementTextArea: {
    minHeight: 100,
    textAlignVertical: 'top',
  },
  btnDisabled: {
    opacity: 0.5,
  },
  announcementCard: {
    backgroundColor: '#0D1B4B',
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.2)',
    borderRadius: 12,
    padding: 14,
    marginTop: 10,
  },
  announcementCardHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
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
