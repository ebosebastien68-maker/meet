// app/[slug].tsx
import React, { useEffect, useState, useRef, useCallback } from 'react';
import {
  StyleSheet,
  Text,
  View,
  ActivityIndicator,
  SafeAreaView,
  StatusBar,
  ScrollView,
  Image,
  TouchableOpacity,
  Linking,
  Modal,
  TextInput,
  KeyboardAvoidingView,
  Platform,
  Share,
  Alert,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as ImagePicker from 'expo-image-picker';
import { Audio } from 'expo-av';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { API_BASE_URL } from '../lib/api';
import i18next from '../i18n';
import { SUPPORTED_LANGUAGES, AppLanguage, saveStoredLanguage } from '../services/storage';

const SESSION_STORAGE_KEY = '@new_relation_user_session';
const DRAFT_STORAGE_PREFIX = '@new_relation_slug_draft:';
const MAX_VOICE_SECONDS = 120;

const LANGUAGE_LABELS: Record<string, string> = {
  fr: 'Français',
  en: 'English',
  es: 'Español',
  pt: 'Português',
  ar: 'العربية',
  de: 'Deutsch',
  it: 'Italiano',
  zh: '中文',
};

type ObjectiveCategory = 'business' | 'love' | 'friendship';

const CATEGORY_CONFIG: Record<
  ObjectiveCategory,
  { label: string; icon: keyof typeof Ionicons.glyphMap; color: string }
> = {
  business: { label: 'Affaires', icon: 'briefcase-outline', color: '#F59E0B' },
  love: { label: 'Amour', icon: 'heart-outline', color: '#EC4899' },
  friendship: { label: 'Amitié', icon: 'people-outline', color: '#3B82F6' },
};

interface SlugProfile {
  id: string;
  slug: string;
  full_name: string;
  objective_category: ObjectiveCategory | null;
  objective_description: string | null;
  is_verified: boolean;
  is_online: boolean;
  avatar_url: string | null;
  stars_avg?: number;
  stars_count?: number;
  stars_sum?: number;
  views_count?: number;
  comments_count?: number;
  my_star?: number | null;
}

interface SlugUser {
  id: string;
  full_name: string;
  avatar_url?: string | null;
  is_verified?: boolean;
}

interface SlugStarItem {
  id: string;
  stars: number;
  created_at: string;
  updated_at?: string;
  user?: SlugUser | null;
  full_name?: string | null;
  is_verified?: boolean;
}

interface SlugReply {
  id: string;
  comment_id?: string;
  author_id?: string;
  content: string;
  created_at: string;
  user?: SlugUser | null;
  full_name?: string | null;
  is_verified?: boolean;
}

interface SlugComment {
  id: string;
  author_id?: string;
  content: string;
  created_at: string;
  user?: SlugUser | null;
  full_name?: string | null;
  is_verified?: boolean;
  replies?: SlugReply[];
}

interface AnnouncementLikeItem {
  id: string;
  announcement_id: string;
  author_id: string;
  full_name: string;
  created_at: string;
  user?: SlugUser | null;
}

interface AnnouncementReplyItem {
  id: string;
  comment_id: string;
  author_id?: string;
  full_name?: string;
  content: string;
  created_at: string;
  updated_at?: string;
  user?: SlugUser | null;
}

interface AnnouncementCommentItem {
  id: string;
  announcement_id?: string;
  author_id?: string;
  full_name?: string;
  content: string;
  created_at: string;
  user?: SlugUser | null;
  replies?: AnnouncementReplyItem[];
}

interface SlugAnnouncement {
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

interface StoredSession {
  access_token: string;
  refresh_token?: string;
  user: {
    id: string;
    email?: string;
    full_name?: string;
  };
  profile?: {
    id: string;
    full_name?: string;
    first_name?: string;
    last_name?: string;
    phone?: string;
    contact?: string;
    email?: string;
    avatar_url?: string | null;
  } | null;
}

type AttachmentKind = 'image' | 'audio';

interface DraftAttachment {
  kind: AttachmentKind;
  uri: string;
  name: string;
  mimeType: string;
  ext: string;
  size: number | null;
  durationSec?: number;
}

interface SlugDraft {
  text: string;
  attachment: DraftAttachment | null;
  firstName: string;
  lastName: string;
  contact: string;
  acceptedTerms: boolean;
  email: string;
  password: string;
}

type ModalStep = 'compose' | 'register_step1' | 'register_step2' | 'login';

const EMPTY_DRAFT: SlugDraft = {
  text: '',
  attachment: null,
  firstName: '',
  lastName: '',
  contact: '',
  acceptedTerms: false,
  email: '',
  password: '',
};

const URL_SPLIT_REGEX = /(https?:\/\/[^\s]+|www\.[^\s]+)/gi;
const URL_TEST_REGEX = /^(https?:\/\/|www\.)/i;

function getAuthorName(item: { user?: SlugUser | null; full_name?: string | null }): string {
  return item.user?.full_name || item.full_name || 'Utilisateur';
}

function getAuthorVerified(item: { user?: SlugUser | null; is_verified?: boolean }): boolean {
  return Boolean(item.user?.is_verified ?? item.is_verified);
}

function getAuthorId(item: { user?: SlugUser | null; author_id?: string }): string | undefined {
  return item.user?.id || item.author_id;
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

function RenderTextWithVerifiedLinks({
  text,
  isVerified,
  textStyle,
}: {
  text: string;
  isVerified: boolean;
  textStyle: any;
}) {
  if (!isVerified) {
    return <Text style={textStyle}>{text}</Text>;
  }

  return (
    <Text style={textStyle}>
      {text.split(URL_SPLIT_REGEX).map((part, idx) => {
        if (URL_TEST_REGEX.test(part)) {
          const href = part.startsWith('http') ? part : `https://${part}`;
          return (
            <Text
              key={`l-${idx}`}
              style={styles.link}
              onPress={() => Linking.openURL(href).catch(() => {})}
            >
              {part}
            </Text>
          );
        }
        return <Text key={`t-${idx}`}>{part}</Text>;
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
    <View style={{ flexDirection: 'row', gap: 6 }}>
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

function formatDuration(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export default function PublicSlugProfileScreen() {
  const router = useRouter();
  const { slug } = useLocalSearchParams<{ slug: string }>();

  const [profile, setProfile] = useState<SlugProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [modalVisible, setModalVisible] = useState(false);
  const [modalStep, setModalStep] = useState<ModalStep>('compose');
  const [checkingSession, setCheckingSession] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [retryAvailable, setRetryAvailable] = useState(false);

  const [session, setSession] = useState<StoredSession | null>(null);
  const [draft, setDraft] = useState<SlugDraft>(EMPTY_DRAFT);
  const [reopenAfterTerms, setReopenAfterTerms] = useState(false);
  const [termsVisible, setTermsVisible] = useState(false);

  const [langModalVisible, setLangModalVisible] = useState(false);
  const [currentLang, setCurrentLang] = useState<string>(i18next.language || 'fr');

  const [isRecording, setIsRecording] = useState(false);
  const [recordingSec, setRecordingSec] = useState(0);
  const [isPlayingAudio, setIsPlayingAudio] = useState(false);

  const [starsList, setStarsList] = useState<SlugStarItem[]>([]);
  const [starsLoading, setStarsLoading] = useState(false);
  const [comments, setComments] = useState<SlugComment[]>([]);
  const [commentsLoading, setCommentsLoading] = useState(false);
  const [announcements, setAnnouncements] = useState<SlugAnnouncement[]>([]);
  const [announcementsLoading, setAnnouncementsLoading] = useState(false);
  const [commentInput, setCommentInput] = useState('');
  const [replyTarget, setReplyTarget] = useState<SlugComment | null>(null);
  const [submittingComment, setSubmittingComment] = useState(false);
  const [submittingStar, setSubmittingStar] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionInfo, setActionInfo] = useState<string | null>(null);
  const [reportVisible, setReportVisible] = useState(false);
  const [reportLoading, setReportLoading] = useState(false);
  const [zoomImageUrl, setZoomImageUrl] = useState<string | null>(null);

  // Modale interactions annonce (likes, commentaires & réponses)
  const [announcementTarget, setAnnouncementTarget] = useState<SlugAnnouncement | null>(null);
  const [announcementTab, setAnnouncementTab] = useState<'comments' | 'likes'>('comments');
  const [loadingAnnouncementInteractions, setLoadingAnnouncementInteractions] = useState(false);
  const [announcementLikesList, setAnnouncementLikesList] = useState<AnnouncementLikeItem[]>([]);
  const [announcementCommentsList, setAnnouncementCommentsList] = useState<AnnouncementCommentItem[]>([]);
  const [announcementCommentInput, setAnnouncementCommentInput] = useState('');
  const [submittingAnnouncementComment, setSubmittingAnnouncementComment] = useState(false);
  const [announcementReplyTarget, setAnnouncementReplyTarget] = useState<AnnouncementCommentItem | null>(null);
  const [likingAnnouncementIds, setLikingAnnouncementIds] = useState<Record<string, boolean>>({});
  const openAnnouncementIdRef = useRef<string | null>(null);

  const recordingRef = useRef<Audio.Recording | null>(null);
  const soundRef = useRef<Audio.Sound | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const seenSentRef = useRef(false);

  const notifyError = (message: string) => {
    if (Platform.OS === 'web') window.alert(message);
    else Alert.alert('Erreur', message);
  };

  const handleSelectLanguage = async (lang: AppLanguage) => {
    try {
      await i18next.changeLanguage(lang);
      await saveStoredLanguage(lang);
      setCurrentLang(lang);
      setLangModalVisible(false);
    } catch {
      setLangModalVisible(false);
    }
  };

  const draftKey = profile?.id
    ? `${DRAFT_STORAGE_PREFIX}${profile.id}`
    : `${DRAFT_STORAGE_PREFIX}${slug || 'unknown'}`;

  const persistDraft = useCallback(
    async (nextDraft: SlugDraft) => {
      try {
        await AsyncStorage.setItem(draftKey, JSON.stringify(nextDraft));
      } catch {
        // Ignorer
      }
    },
    [draftKey]
  );

  const updateDraft = useCallback(
    (updater: (prev: SlugDraft) => SlugDraft) => {
      setDraft((prev) => {
        const next = updater(prev);
        persistDraft(next);
        return next;
      });
    },
    [persistDraft]
  );

  const clearDraft = useCallback(async () => {
    setDraft(EMPTY_DRAFT);
    setRetryAvailable(false);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      await AsyncStorage.removeItem(draftKey);
    } catch {
      // Ignorer
    }
  }, [draftKey]);

  const stopRecordingTimer = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  };

  const cleanupAudio = useCallback(async () => {
    stopRecordingTimer();
    try {
      if (recordingRef.current) {
        await recordingRef.current.stopAndUnloadAsync().catch(() => {});
        recordingRef.current = null;
      }
    } catch {
      // Ignorer
    }
    try {
      if (soundRef.current) {
        await soundRef.current.unloadAsync().catch(() => {});
        soundRef.current = null;
      }
    } catch {
      // Ignorer
    }
    setIsRecording(false);
    setIsPlayingAudio(false);
  }, []);

  useEffect(() => {
    return () => {
      cleanupAudio();
    };
  }, [cleanupAudio]);

  const callApi = useCallback(async (body: Record<string, any>, token?: string | null) => {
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

  useEffect(() => {
    const load = async () => {
      try {
        let token: string | null = null;
        try {
          const raw = await AsyncStorage.getItem(SESSION_STORAGE_KEY);
          if (raw) token = JSON.parse(raw)?.access_token ?? null;
        } catch {
          // Ignorer
        }

        const { ok, json } = await callApi(
          {
            action: 'get_by_slug',
            slug: Array.isArray(slug) ? slug[0] : slug,
          },
          token
        );
        if (!ok || !json.profile) {
          throw new Error(json.error || 'Profil introuvable.');
        }
        setProfile(json.profile);
      } catch (e: any) {
        setError(e.message || 'Profil introuvable.');
      } finally {
        setLoading(false);
      }
    };

    if (slug) load();
  }, [slug, callApi]);

  useEffect(() => {
    let active = true;
    const loadSavedDraft = async () => {
      try {
        const raw = await AsyncStorage.getItem(draftKey);
        if (active && raw) {
          const parsed = JSON.parse(raw);
          const safeAttachment =
            parsed?.attachment?.kind === 'image' || parsed?.attachment?.kind === 'audio'
              ? parsed.attachment
              : null;
          setDraft({ ...EMPTY_DRAFT, ...parsed, attachment: safeAttachment });
        }
      } catch {
        // Ignorer
      }
    };
    loadSavedDraft();
    return () => {
      active = false;
    };
  }, [draftKey]);

  const verifyCachedSession = useCallback(async (): Promise<StoredSession | null> => {
    setCheckingSession(true);
    try {
      const raw = await AsyncStorage.getItem(SESSION_STORAGE_KEY);
      if (!raw) {
        setSession(null);
        return null;
      }
      const parsed: StoredSession = JSON.parse(raw);
      if (!parsed?.access_token || !parsed?.user?.id) {
        await AsyncStorage.removeItem(SESSION_STORAGE_KEY);
        setSession(null);
        return null;
      }

      const res = await fetch(`${API_BASE_URL}/auth`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${parsed.access_token}`,
        },
        body: JSON.stringify({ action: 'me', access_token: parsed.access_token }),
      });

      if (res.status === 401 || res.status === 403) {
        await AsyncStorage.removeItem(SESSION_STORAGE_KEY);
        setSession(null);
        return null;
      }

      if (!res.ok) {
        setSession(parsed);
        return parsed;
      }

      const json = await res.json();
      const hydrated: StoredSession = {
        ...parsed,
        user: json.user ?? parsed.user,
        profile: json.profile ?? parsed.profile ?? null,
      };
      await AsyncStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(hydrated));
      setSession(hydrated);
      return hydrated;
    } catch {
      setSession(null);
      return null;
    } finally {
      setCheckingSession(false);
    }
  }, []);

  const handleOpenMessageModal = async () => {
    setErrorMessage(null);
    setStatusMessage(null);
    setModalStep('compose');
    setModalVisible(true);
    await verifyCachedSession();
  };

  const handleCloseModal = async () => {
    await cleanupAudio();
    setModalVisible(false);
  };

  const handlePickImage = async () => {
    setErrorMessage(null);
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      setErrorMessage('Autorisation d’accès aux photos refusée.');
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: false,
      quality: 0.75,
    });

    if (result.canceled || !result.assets?.length) return;
    const asset = result.assets[0];
    const ext = (asset.uri.split('.').pop() || 'jpg').toLowerCase();
    const fileName = asset.fileName || asset.uri.split('/').pop() || `image.${ext}`;
    const mimeType = asset.mimeType || (ext === 'png' ? 'image/png' : 'image/jpeg');

    updateDraft((prev) => ({
      ...prev,
      attachment: {
        kind: 'image',
        uri: asset.uri,
        name: fileName,
        mimeType,
        ext,
        size: typeof asset.fileSize === 'number' ? asset.fileSize : null,
      },
    }));
  };

  const handleStartRecording = async () => {
    setErrorMessage(null);
    try {
      await cleanupAudio();
      const perm = await Audio.requestPermissionsAsync();
      if (!perm.granted) {
        setErrorMessage('Autorisation micro requise pour enregistrer une note vocale.');
        return;
      }

      await Audio.setAudioModeAsync({
        allowsRecordingIOS: true,
        playsInSilentModeIOS: true,
      });

      const { recording } = await Audio.Recording.createAsync(
        Audio.RecordingOptionsPresets.HIGH_QUALITY
      );
      recordingRef.current = recording;
      setRecordingSec(0);
      setIsRecording(true);

      timerRef.current = setInterval(async () => {
        setRecordingSec((prev) => {
          const next = prev + 1;
          if (next >= MAX_VOICE_SECONDS) {
            handleStopRecording();
            return MAX_VOICE_SECONDS;
          }
          return next;
        });
      }, 1000);
    } catch (e: any) {
      setErrorMessage(e?.message || 'Impossible de démarrer l’enregistrement vocal.');
    }
  };

  const handleStopRecording = async () => {
    stopRecordingTimer();
    const rec = recordingRef.current;
    recordingRef.current = null;
    setIsRecording(false);
    if (!rec) return;

    try {
      await rec.stopAndUnloadAsync();
      await Audio.setAudioModeAsync({
        allowsRecordingIOS: false,
        playsInSilentModeIOS: true,
      });
      const uri = rec.getURI();
      const status = await rec.getStatusAsync().catch(() => null);
      const durationSec = status?.durationMillis
        ? Math.min(MAX_VOICE_SECONDS, Math.round(status.durationMillis / 1000))
        : Math.min(MAX_VOICE_SECONDS, recordingSec || 1);

      if (uri) {
        updateDraft((prev) => ({
          ...prev,
          attachment: {
            kind: 'audio',
            uri,
            name: `note_vocale_${Date.now()}.m4a`,
            mimeType: 'audio/m4a',
            ext: 'm4a',
            size: null,
            durationSec,
          },
        }));
      }
    } catch {
      // Ignorer
    }
  };

  const handleTogglePlayAudio = async () => {
    if (!draft.attachment || draft.attachment.kind !== 'audio') return;
    try {
      if (isPlayingAudio && soundRef.current) {
        await soundRef.current.stopAsync();
        setIsPlayingAudio(false);
        return;
      }
      if (soundRef.current) {
        await soundRef.current.unloadAsync();
        soundRef.current = null;
      }
      const { sound } = await Audio.Sound.createAsync(
        { uri: draft.attachment.uri },
        { shouldPlay: true },
        (st) => {
          if (st.isLoaded && st.didJustFinish) {
            setIsPlayingAudio(false);
          }
        }
      );
      soundRef.current = sound;
      setIsPlayingAudio(true);
    } catch {
      setIsPlayingAudio(false);
    }
  };

  const handleRemoveAttachment = async () => {
    if (isPlayingAudio && soundRef.current) {
      await soundRef.current.stopAsync().catch(() => {});
      setIsPlayingAudio(false);
    }
    updateDraft((prev) => ({ ...prev, attachment: null }));
  };

  const getOrCreateConversationId = async (
    targetProfileId: string,
    token: string
  ): Promise<string> => {
    const convRes = await fetch(`${API_BASE_URL}/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        action: 'get_or_create_conversation',
        recipient_id: targetProfileId,
      }),
    });
    const convJson = await convRes.json();
    if (!convRes.ok || !convJson?.conversation?.id) {
      throw new Error(convJson?.error || 'Impossible d’ouvrir la conversation.');
    }
    return String(convJson.conversation.id);
  };

  const uploadMediaViaSignedUrl = async (
    attachment: DraftAttachment,
    conversationId: string,
    token: string
  ): Promise<{ path: string; public_url: string }> => {
    const signRes = await fetch(`${API_BASE_URL}/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        action: 'get_upload_url',
        conversation_id: conversationId,
        ext: attachment.ext || (attachment.kind === 'audio' ? 'm4a' : 'jpg'),
      }),
    });
    const signJson = await signRes.json();
    if (!signRes.ok || !signJson?.signed_url || !signJson?.path || !signJson?.public_url) {
      throw new Error(signJson?.error || 'Impossible de préparer l’envoi du fichier.');
    }

    const fileRes = await fetch(attachment.uri);
    const blob = await fileRes.blob();

    const putRes = await fetch(signJson.signed_url, {
      method: 'PUT',
      headers: { 'Content-Type': attachment.mimeType },
      body: blob,
    });
    if (!putRes.ok) {
      throw new Error('Échec de l’envoi du fichier vers le stockage.');
    }

    return {
      path: String(signJson.path),
      public_url: String(signJson.public_url),
    };
  };

  const sendMessageToApi = async (
    conversationId: string,
    token: string,
    payload: {
      message_type: 'text' | 'image' | 'audio';
      content: string;
      media_path?: string;
      media_url?: string;
      media_duration?: number;
    }
  ) => {
    const msgRes = await fetch(`${API_BASE_URL}/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        action: 'send_message',
        conversation_id: conversationId,
        ...payload,
      }),
    });
    const msgJson = await msgRes.json();
    if (!msgRes.ok) {
      throw new Error(msgJson?.error || 'Impossible d’envoyer le message.');
    }
  };

  const sendMessageAsAuthenticatedUser = async (
    activeSession: StoredSession,
    currentDraft: SlugDraft
  ) => {
    if (!profile) return;

    const convId = await getOrCreateConversationId(profile.id, activeSession.access_token);
    const trimmedText = currentDraft.text.trim();

    if (currentDraft.attachment) {
      const uploaded = await uploadMediaViaSignedUrl(
        currentDraft.attachment,
        convId,
        activeSession.access_token
      );
      await sendMessageToApi(convId, activeSession.access_token, {
        message_type: currentDraft.attachment.kind,
        content:
          trimmedText ||
          (currentDraft.attachment.kind === 'audio' ? 'Note vocale' : 'Image'),
        media_path: uploaded.path,
        media_url: uploaded.public_url,
        media_duration:
          currentDraft.attachment.kind === 'audio'
            ? currentDraft.attachment.durationSec ?? 0
            : undefined,
      });

      if (trimmedText) {
        await sendMessageToApi(convId, activeSession.access_token, {
          message_type: 'text',
          content: trimmedText,
        });
      }
    } else if (trimmedText) {
      await sendMessageToApi(convId, activeSession.access_token, {
        message_type: 'text',
        content: trimmedText,
      });
    }

    await clearDraft();
    await cleanupAudio();
    setModalVisible(false);
    router.push({
      pathname: '/chat/[id]',
      params: {
        id: profile.id,
        conversationId: convId,
        name: profile.full_name,
        verified: profile.is_verified ? '1' : '0',
      },
    });
  };

  const handlePrimarySendClick = async () => {
    if (!profile) return;
    setErrorMessage(null);
    setStatusMessage(null);

    if (isRecording) {
      await handleStopRecording();
    }

    const hasText = draft.text.trim().length > 0;
    const hasFile = Boolean(draft.attachment);
    if (!hasText && !hasFile) {
      setErrorMessage('Saisissez un message, joignez une image ou enregistrez une note vocale.');
      return;
    }

    setSubmitting(true);
    try {
      const verified = await verifyCachedSession();
      if (verified?.access_token) {
        await sendMessageAsAuthenticatedUser(verified, draft);
        return;
      }
      setModalStep('register_step1');
    } catch (e: any) {
      setRetryAvailable(true);
      setErrorMessage(e?.message || 'Erreur lors de l’envoi du message.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenTerms = () => {
    setReopenAfterTerms(true);
    setModalVisible(false);
    setTermsVisible(true);
  };

  const handleCloseTerms = () => {
    setTermsVisible(false);
    if (reopenAfterTerms) {
      setReopenAfterTerms(false);
      setModalVisible(true);
    }
  };

  const handleValidateStep1 = () => {
    setErrorMessage(null);
    if (!draft.firstName.trim() || !draft.lastName.trim() || !draft.contact.trim()) {
      setErrorMessage('Le prénom, le nom et le contact sont obligatoires.');
      return;
    }
    if (!draft.acceptedTerms) {
      setErrorMessage('Vous devez accepter les conditions d’utilisation pour continuer.');
      return;
    }
    setModalStep('register_step2');
  };

  const handleSubmitRegistrationAndMessage = async () => {
    if (!profile) return;
    setErrorMessage(null);
    setStatusMessage(null);

    const cleanEmail = draft.email.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setErrorMessage('Veuillez saisir une adresse email valide.');
      return;
    }
    if (draft.password.length < 6) {
      setErrorMessage('Le mot de passe doit contenir au moins 6 caractères.');
      return;
    }

    setSubmitting(true);
    let createdSession: StoredSession | null = null;

    try {
      const fullName = `${draft.firstName.trim()} ${draft.lastName.trim()}`.trim();
      const regRes = await fetch(`${API_BASE_URL}/auth`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'register',
          full_name: fullName,
          first_name: draft.firstName.trim(),
          last_name: draft.lastName.trim(),
          contact: draft.contact.trim(),
          accepted_terms: true,
          account_type: 'private',
          language: i18next.language,
          email: cleanEmail,
          password: draft.password,
        }),
      });

      const regJson = await regRes.json();
      if (!regRes.ok) {
        throw new Error(regJson?.error || 'Échec de la création du compte.');
      }

      if (regJson?.access_token && regJson?.user) {
        createdSession = {
          access_token: regJson.access_token,
          refresh_token: regJson.refresh_token,
          user: regJson.user,
          profile: regJson.profile ?? null,
        };
      } else {
        const loginRes = await fetch(`${API_BASE_URL}/auth`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'login',
            email: cleanEmail,
            password: draft.password,
          }),
        });
        const loginJson = await loginRes.json();
        if (loginRes.ok && loginJson?.access_token && loginJson?.user) {
          createdSession = {
            access_token: loginJson.access_token,
            refresh_token: loginJson.refresh_token,
            user: loginJson.user,
            profile: loginJson.profile ?? null,
          };
        }
      }

      if (!createdSession?.access_token) {
        setModalStep('login');
        setStatusMessage(
          'Compte créé. Connectez-vous ou confirmez votre email pour envoyer votre brouillon.'
        );
        return;
      }

      setSession(createdSession);
      await AsyncStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(createdSession));

      await sendMessageAsAuthenticatedUser(createdSession, draft);
    } catch (e: any) {
      setModalStep('compose');
      if (createdSession?.access_token) {
        setRetryAvailable(true);
        setErrorMessage(
          `${e?.message || 'Erreur lors de l’envoi du message.'} Votre compte est actif et votre brouillon est conservé.`
        );
      } else {
        setRetryAvailable(false);
        setErrorMessage(e?.message || 'Erreur lors de l’inscription.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleLoginAndSend = async () => {
    setErrorMessage(null);
    const cleanEmail = draft.email.trim().toLowerCase();
    if (!cleanEmail || !draft.password) {
      setErrorMessage('Veuillez saisir votre email et votre mot de passe.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch(`${API_BASE_URL}/auth`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'login',
          email: cleanEmail,
          password: draft.password,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json?.access_token) {
        throw new Error(json?.error || 'Connexion impossible.');
      }

      const loggedSession: StoredSession = {
        access_token: json.access_token,
        refresh_token: json.refresh_token,
        user: json.user,
        profile: json.profile ?? null,
      };
      setSession(loggedSession);

      const accountLanguage = json.profile?.language;
      if (
        typeof accountLanguage === 'string' &&
        (SUPPORTED_LANGUAGES as readonly string[]).includes(accountLanguage)
      ) {
        i18next.changeLanguage(accountLanguage);
        saveStoredLanguage(accountLanguage as AppLanguage);
        setCurrentLang(accountLanguage);
      }
      await AsyncStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(loggedSession));
      setModalStep('compose');

      if (draft.text.trim() || draft.attachment) {
        try {
          await sendMessageAsAuthenticatedUser(loggedSession, draft);
        } catch (sendErr: any) {
          setRetryAvailable(true);
          setErrorMessage(
            `${sendErr?.message || 'Erreur lors de l’envoi du message.'} Vous êtes connecté et votre brouillon est conservé.`
          );
        }
      } else {
        setModalVisible(false);
      }
    } catch (e: any) {
      setErrorMessage(e?.message || 'Identifiants invalides.');
    } finally {
      setSubmitting(false);
    }
  };

  const patchProfile = (patch: Partial<SlugProfile>) => {
    setProfile((prev) => (prev ? { ...prev, ...patch } : prev));
  };

  const bumpCommentsCount = (delta: number) => {
    setProfile((prev) =>
      prev
        ? { ...prev, comments_count: Math.max(0, (prev.comments_count || 0) + delta) }
        : prev
    );
  };

  const openLoginForInteraction = () => {
    setErrorMessage(null);
    setStatusMessage('Connectez-vous pour noter ou commenter ce profil.');
    setModalStep('login');
    setModalVisible(true);
  };

  const loadStars = useCallback(
    async (profileId: string) => {
      setStarsLoading(true);
      try {
        const { ok, json } = await callApi({ action: 'get_stars', profile_id: profileId });
        if (ok) {
          setStarsList(Array.isArray(json.stars) ? json.stars : []);
          if (json.summary) {
            patchProfile({
              stars_avg: Number(json.summary.stars_avg ?? 0),
              stars_count: Number(json.summary.stars_count ?? 0),
              stars_sum: Number(json.summary.stars_sum ?? 0),
              views_count: Number(json.summary.views_count ?? 0),
              comments_count: Number(json.summary.comments_count ?? 0),
            });
          }
        }
      } catch {
        // Ignorer
      } finally {
        setStarsLoading(false);
      }
    },
    [callApi]
  );

  const loadComments = useCallback(
    async (profileId: string) => {
      setCommentsLoading(true);
      try {
        const { ok, json } = await callApi({ action: 'list_comments', profile_id: profileId });
        if (ok) {
          const list: SlugComment[] = Array.isArray(json.comments) ? json.comments : [];
          setComments(list);
          patchProfile({ comments_count: list.length });
        }
      } catch {
        // Ignorer
      } finally {
        setCommentsLoading(false);
      }
    },
    [callApi]
  );

  const loadAnnouncements = useCallback(
    async (profileId: string, token?: string | null) => {
      setAnnouncementsLoading(true);
      try {
        const { ok, json } = await callApi(
          {
            action: 'list_announcements',
            profile_id: profileId,
          },
          token
        );
        if (ok) {
          const list: SlugAnnouncement[] = Array.isArray(json.announcements)
            ? json.announcements
            : [];
          setAnnouncements(list);
        }
      } catch {
        // Ignorer
      } finally {
        setAnnouncementsLoading(false);
      }
    },
    [callApi]
  );

  // ===== Actions Annonces (likes, commentaires & réponses) =====
  const patchAnnouncement = (id: string, patch: Partial<SlugAnnouncement>) => {
    setAnnouncements((prev) => prev.map((a) => (a.id === id ? { ...a, ...patch } : a)));
    setAnnouncementTarget((prev) => (prev && prev.id === id ? { ...prev, ...patch } : prev));
  };

  const bumpAnnouncementComments = (id: string, delta: number) => {
    const bump = (a: SlugAnnouncement) =>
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
        callApi({ action: 'list_announcement_likes', announcement_id: id }, token),
        callApi({ action: 'list_announcement_comments', announcement_id: id }, token),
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

  const handleToggleAnnouncementLike = async (ann: SlugAnnouncement) => {
    if (!session?.access_token) {
      openLoginForInteraction();
      return;
    }
    if (likingAnnouncementIds[ann.id]) return;

    setLikingAnnouncementIds((prev) => ({ ...prev, [ann.id]: true }));
    try {
      const { ok, json } = await callApi(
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

  const openAnnouncementModal = (ann: SlugAnnouncement, tab: 'comments' | 'likes') => {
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
      openLoginForInteraction();
      return;
    }
    const content = announcementCommentInput.trim();
    if (!content) return;

    const id = announcementTarget.id;
    const parentId = announcementReplyTarget?.id;
    setSubmittingAnnouncementComment(true);
    try {
      const { ok, json } = await callApi(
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
      const { ok, json } = await callApi(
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
      const { ok, json } = await callApi(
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

  const handleSetStar = async (stars: number) => {
    if (!profile) return;
    if (!session?.access_token) {
      openLoginForInteraction();
      return;
    }

    setActionError(null);
    setActionInfo(null);
    setSubmittingStar(true);
    try {
      const { ok, json } = await callApi(
        { action: 'set_star', profile_id: profile.id, stars },
        session.access_token
      );
      if (!ok) throw new Error(json.error || 'Impossible d’enregistrer la note.');

      patchProfile({
        stars_avg: Number(json.summary?.stars_avg ?? 0),
        stars_count: Number(json.summary?.stars_count ?? 0),
        stars_sum: Number(json.summary?.stars_sum ?? 0),
        my_star: stars,
      });
      loadStars(profile.id);
    } catch (e: any) {
      setActionError(e?.message || 'Impossible d’enregistrer la note.');
    } finally {
      setSubmittingStar(false);
    }
  };

  const handleDeleteStar = async () => {
    if (!profile || !session?.access_token) return;

    setActionError(null);
    setActionInfo(null);
    setSubmittingStar(true);
    try {
      const { ok, json } = await callApi(
        { action: 'delete_star', profile_id: profile.id },
        session.access_token
      );
      if (!ok) throw new Error(json.error || 'Impossible de retirer la note.');

      patchProfile({
        stars_avg: Number(json.summary?.stars_avg ?? 0),
        stars_count: Number(json.summary?.stars_count ?? 0),
        stars_sum: Number(json.summary?.stars_sum ?? 0),
        my_star: null,
      });
      loadStars(profile.id);
    } catch (e: any) {
      setActionError(e?.message || 'Impossible de retirer la note.');
    } finally {
      setSubmittingStar(false);
    }
  };

  const handleSendComment = async () => {
    if (!profile) return;
    if (!session?.access_token) {
      openLoginForInteraction();
      return;
    }

    const trimmed = commentInput.trim();
    if (!trimmed) return;

    setActionError(null);
    setActionInfo(null);
    setSubmittingComment(true);
    try {
      if (replyTarget) {
        const targetId = replyTarget.id;
        const { ok, json } = await callApi(
          { action: 'add_reply', comment_id: targetId, content: trimmed },
          session.access_token
        );
        if (!ok) throw new Error(json.error || 'Impossible d’envoyer la réponse.');

        if (json.reply) {
          setComments((prev) =>
            prev.map((c) =>
              c.id === targetId ? { ...c, replies: [...(c.replies || []), json.reply] } : c
            )
          );
        }
        setReplyTarget(null);
      } else {
        const { ok, json } = await callApi(
          { action: 'add_comment', profile_id: profile.id, content: trimmed },
          session.access_token
        );
        if (!ok) throw new Error(json.error || 'Impossible d’envoyer le commentaire.');

        if (json.comment) setComments((prev) => [...prev, json.comment]);
        bumpCommentsCount(1);
      }
      setCommentInput('');
    } catch (e: any) {
      setActionError(e?.message || 'Impossible de publier le message.');
    } finally {
      setSubmittingComment(false);
    }
  };

  const handleDeleteComment = async (commentId: string) => {
    if (!session?.access_token) return;
    try {
      const { ok } = await callApi(
        { action: 'delete_comment', comment_id: commentId },
        session.access_token
      );
      if (ok) {
        setComments((prev) => prev.filter((c) => c.id !== commentId));
        bumpCommentsCount(-1);
        if (replyTarget?.id === commentId) setReplyTarget(null);
      }
    } catch {
      // Ignorer
    }
  };

  const handleDeleteReply = async (commentId: string, replyId: string) => {
    if (!session?.access_token) return;
    try {
      const { ok } = await callApi(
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

  const handleShare = async () => {
    if (!profile) return;
    const baseUrl =
      Platform.OS === 'web' && typeof window !== 'undefined'
        ? window.location.origin
        : API_BASE_URL;
    const shareUrl = `${baseUrl}/${profile.slug}`;
    const shareIntro = `Découvrez le profil de ${profile.full_name} pour répondre à son objectif :`;
    const shareMessage = `${shareIntro} ${shareUrl}`;

    if (Platform.OS === 'web') {
      try {
        const nav: any = navigator;
        if (nav.share) {
          await nav.share({ title: profile.full_name, text: shareIntro, url: shareUrl });
          return;
        }
        if (nav.clipboard) {
          await nav.clipboard.writeText(shareMessage);
          setActionError(null);
          setActionInfo('Message copié. Vous pouvez le coller pour le partager.');
          return;
        }
      } catch {
        // Ignorer
      }
      setActionInfo(shareMessage);
      return;
    }

    try {
      await Share.share({ message: shareMessage, url: shareUrl });
    } catch {
      // Ignorer
    }
  };

  const confirmReport = async () => {
    if (!profile) return;
    setReportLoading(true);
    try {
      const { ok, json } = await callApi(
        { action: 'report', profile_id: profile.id, reason: 'Signalement utilisateur' },
        session?.access_token
      );
      if (!ok) throw new Error(json.error || 'Signalement impossible.');

      setReportVisible(false);
      if (json.hidden) {
        router.replace('/');
        return;
      }
      setActionError(null);
      setActionInfo(json.message || 'Profil signalé.');
    } catch (e: any) {
      setReportVisible(false);
      setActionInfo(null);
      setActionError(e?.message || 'Impossible de signaler ce profil.');
    } finally {
      setReportLoading(false);
    }
  };

  useEffect(() => {
    verifyCachedSession();
  }, [verifyCachedSession]);

  useEffect(() => {
    if (profile?.id) {
      loadStars(profile.id);
      loadComments(profile.id);
      loadAnnouncements(profile.id, session?.access_token);
    }
  }, [profile?.id, session?.access_token, loadStars, loadComments, loadAnnouncements]);

  useEffect(() => {
    if (!profile?.id || !session?.access_token || seenSentRef.current) return;
    seenSentRef.current = true;
    callApi(
      { action: 'mark_seen', profile_id: profile.id, profile_ids: [profile.id] },
      session.access_token
    ).catch(() => {});
  }, [profile?.id, session?.access_token, callApi]);

  const recognizedName =
    session?.profile?.full_name ||
    session?.user?.full_name ||
    session?.profile?.email ||
    session?.user?.email ||
    null;

  if (loading) {
    return (
      <SafeAreaView style={styles.center}>
        <ActivityIndicator size="large" color="#3B82F6" />
      </SafeAreaView>
    );
  }

  if (error || !profile) {
    return (
      <SafeAreaView style={styles.center}>
        <Ionicons name="person-remove-outline" size={46} color="#64748B" />
        <Text style={styles.errorText}>{error || 'Profil introuvable.'}</Text>
        <TouchableOpacity style={styles.homeBtn} onPress={() => router.replace('/')}>
          <Text style={styles.homeBtnText}>Retour à l’accueil</Text>
        </TouchableOpacity>
      </SafeAreaView>
    );
  }

  const cat = profile.objective_category ? CATEGORY_CONFIG[profile.objective_category] : null;
  const accent = cat?.color ?? '#3B82F6';
  const initials = profile.full_name
    .split(' ')
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
  const starsCount = profile.stars_count || 0;
  const starsSum = Number(profile.stars_sum ?? 0);
  const myUserId = session?.user?.id;

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="light-content" backgroundColor="#070E26" />

      <View style={styles.topBar}>
        <TouchableOpacity style={styles.topBackBtn} onPress={() => router.replace('/')}>
          <Ionicons name="arrow-back" size={20} color="#FFFFFF" />
          <Text style={styles.backText}>Tous les profils</Text>
        </TouchableOpacity>

        <View style={{ flexDirection: 'row', gap: 4, alignItems: 'center' }}>
          <TouchableOpacity
            style={styles.langBtn}
            accessibilityLabel="Changer la langue"
            onPress={() => setLangModalVisible(true)}
          >
            <Ionicons name="language-outline" size={18} color="#93C5FD" />
            <Text style={styles.langBtnText}>{currentLang.toUpperCase()}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.topIconBtn}
            accessibilityLabel="Partager le profil"
            onPress={handleShare}
          >
            <Ionicons name="share-social-outline" size={20} color="#93C5FD" />
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.topIconBtn}
            accessibilityLabel="Signaler"
            onPress={() => setReportVisible(true)}
          >
            <Ionicons name="flag-outline" size={19} color="#94A3B8" />
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={styles.pageScroll}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.pageRow}>
          <View style={[styles.heroPane, { backgroundColor: 'rgba(59, 130, 246, 0.12)' }]}>
            {profile.avatar_url ? (
              <Image
                source={{ uri: profile.avatar_url }}
                style={StyleSheet.absoluteFillObject}
                resizeMode="cover"
              />
            ) : (
              <Text style={styles.heroInitials}>{initials || 'U'}</Text>
            )}

            <View style={styles.heroOverlay}>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <Text style={styles.heroName} numberOfLines={2}>
                  {profile.full_name}
                </Text>
                {profile.is_verified && (
                  <Ionicons
                    name="checkmark-circle"
                    size={24}
                    color="#3B82F6"
                    style={{ marginLeft: 8 }}
                  />
                )}
              </View>
              <View style={styles.heroMeta}>
                {cat && (
                  <>
                    <Ionicons name={cat.icon} size={16} color={cat.color} />
                    <Text style={[styles.heroCategory, { color: cat.color }]}>{cat.label}</Text>
                  </>
                )}
                {profile.is_online && <Text style={styles.heroOnline}>• En ligne</Text>}
              </View>
            </View>
          </View>

          <View style={styles.infoPane}>
            <View style={[styles.objectiveWrap, { borderLeftColor: accent }]}>
              <Text style={styles.objectiveLabelMuted}>Objectif</Text>
              <RenderTextWithVerifiedLinks
                text={profile.objective_description || 'Aucune description.'}
                isVerified={profile.is_verified}
                textStyle={styles.objectiveBody}
              />
            </View>

            <View style={styles.statsSummaryRow}>
              <View style={styles.statSummaryPill}>
                <Ionicons name="star" size={16} color="#FBBF24" />
                <Text style={styles.statSummaryGold}>{starsSum}</Text>
                <Text style={styles.statSummarySub}>({starsCount})</Text>
              </View>

              <View style={styles.statSummaryPill}>
                <Ionicons name="chatbubble-outline" size={16} color="#94A3B8" />
                <Text style={styles.statSummaryText}>
                  {profile.comments_count ?? comments.length}
                </Text>
              </View>
            </View>

            {actionError && (
              <View style={styles.bannerError}>
                <Text style={styles.bannerErrorText}>{actionError}</Text>
              </View>
            )}
            {actionInfo && (
              <View style={styles.bannerInfo}>
                <Text style={styles.bannerInfoText}>{actionInfo}</Text>
              </View>
            )}

            {(announcementsLoading || announcements.length > 0) && (
              <View style={styles.sectionBlock}>
                <Text style={styles.sectionTitle}>
                  Annonces publiées ({announcements.length})
                </Text>

                {announcementsLoading ? (
                  <ActivityIndicator color="#3B82F6" style={{ marginVertical: 14 }} />
                ) : (
                  announcements.map((item) => (
                    <View key={item.id} style={styles.announcementCard}>
                      <Text style={styles.announcementTitle}>{item.title}</Text>
                      <RenderTextWithVerifiedLinks
                        text={item.content}
                        isVerified={profile.is_verified}
                        textStyle={styles.announcementBody}
                      />

                      {Array.isArray(item.image_urls) && item.image_urls.length > 0 && (
                        <View style={styles.announcementImagesWrap}>
                          {item.image_urls.map((imgUrl, idx) => (
                            <TouchableOpacity
                              key={`${item.id}-img-${idx}`}
                              activeOpacity={0.9}
                              style={styles.announcementImageFrame}
                              onPress={() => setZoomImageUrl(imgUrl)}
                            >
                              <Image
                                source={{ uri: imgUrl }}
                                style={styles.announcementImageFull}
                                resizeMode="contain"
                              />
                            </TouchableOpacity>
                          ))}
                        </View>
                      )}

                      {Array.isArray(item.video_urls) && item.video_urls.length > 0 && (
                        <View style={styles.announcementVideosWrap}>
                          {item.video_urls.map((vidUrl, idx) => (
                            <TouchableOpacity
                              key={`${item.id}-vid-${idx}`}
                              style={styles.announcementVideoBtn}
                              onPress={() => Linking.openURL(vidUrl).catch(() => {})}
                            >
                              <Ionicons name="play-circle" size={20} color="#93C5FD" />
                              <Text style={styles.announcementVideoText}>
                                Lire la vidéo {item.video_urls!.length > 1 ? idx + 1 : ''}
                              </Text>
                            </TouchableOpacity>
                          ))}
                        </View>
                      )}

                      {item.link_url ? (
                        <TouchableOpacity
                          style={styles.announcementLinkRow}
                          onPress={() => Linking.openURL(item.link_url!).catch(() => {})}
                        >
                          <Ionicons name="link-outline" size={16} color="#60A5FA" />
                          <Text style={styles.link} numberOfLines={1}>
                            {item.link_title || item.link_url}
                          </Text>
                        </TouchableOpacity>
                      ) : null}

                      <View style={styles.announcementFooter}>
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
            )}

            <View style={styles.sectionBlock}>
              <Text style={styles.sectionTitle}>Évaluation</Text>

              <View style={styles.ratingRow}>
                <Text style={styles.ratingAvg}>{starsSum}</Text>
                <View style={{ marginLeft: 14 }}>
                  <StarRow value={Math.round(Number(profile.stars_avg || 0))} size={20} />
                  <Text style={styles.ratingMeta}>
                    {starsSum} étoiles reçues · {starsCount} avis (moy.{' '}
                    {starsCount > 0 ? Number(profile.stars_avg || 0).toFixed(1) : '–'})
                  </Text>
                </View>
              </View>

              <Text style={styles.myRatingLabel}>
                {session ? 'Votre note' : 'Connectez-vous pour noter ce profil'}
              </Text>
              <StarRow
                value={profile.my_star || 0}
                size={32}
                onSelect={handleSetStar}
                disabled={submittingStar}
              />
              {session && profile.my_star ? (
                <TouchableOpacity onPress={handleDeleteStar} disabled={submittingStar}>
                  <Text style={styles.removeRatingText}>Retirer ma note</Text>
                </TouchableOpacity>
              ) : null}

              <View style={styles.starsListWrap}>
                <Text style={styles.subSectionTitle}>
                  Personnes ayant étoilé ({starsList.length})
                </Text>
                {starsLoading ? (
                  <ActivityIndicator color="#3B82F6" style={{ marginVertical: 12 }} />
                ) : starsList.length === 0 ? (
                  <Text style={styles.cmEmpty}>Aucune étoile reçue pour le moment.</Text>
                ) : (
                  starsList.map((row) => {
                    const authorName = getAuthorName(row);
                    const authorVerified = getAuthorVerified(row);
                    return (
                      <View key={row.id} style={styles.starListItem}>
                        <View style={styles.cmAvatar}>
                          {row.user?.avatar_url ? (
                            <Image
                              source={{ uri: row.user.avatar_url }}
                              style={styles.cmAvatarImg}
                            />
                          ) : (
                            <Text style={styles.cmAvatarText}>
                              {authorName.slice(0, 1).toUpperCase()}
                            </Text>
                          )}
                        </View>
                        <View style={{ flex: 1 }}>
                          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                            <Text style={styles.cmAuthor} numberOfLines={1}>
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
                        <StarRow value={row.stars} size={14} />
                      </View>
                    );
                  })
                )}
              </View>
            </View>

            <View style={styles.sectionBlock}>
              <Text style={styles.sectionTitle}>
                Commentaires ({profile.comments_count ?? comments.length})
              </Text>

              {commentsLoading ? (
                <ActivityIndicator color="#3B82F6" style={{ marginVertical: 20 }} />
              ) : comments.length === 0 ? (
                <Text style={styles.cmEmpty}>Aucun commentaire. Soyez le premier à commenter.</Text>
              ) : (
                comments.map((c) => {
                  const authorName = getAuthorName(c);
                  const authorVerified = getAuthorVerified(c);
                  const isOwn = session?.user?.id === getAuthorId(c);
                  return (
                    <View key={c.id} style={styles.cmItem}>
                      <View style={styles.cmHeader}>
                        <View style={styles.cmAvatar}>
                          {c.user?.avatar_url ? (
                            <Image
                              source={{ uri: c.user.avatar_url }}
                              style={styles.cmAvatarImg}
                            />
                          ) : (
                            <Text style={styles.cmAvatarText}>
                              {authorName.slice(0, 1).toUpperCase()}
                            </Text>
                          )}
                        </View>

                        <View style={{ flex: 1 }}>
                          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                            <Text style={styles.cmAuthor} numberOfLines={1}>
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

                        {isOwn && (
                          <TouchableOpacity onPress={() => handleDeleteComment(c.id)}>
                            <Ionicons name="trash-outline" size={17} color="#EF4444" />
                          </TouchableOpacity>
                        )}
                      </View>

                      <RenderTextWithVerifiedLinks
                        text={c.content}
                        isVerified={authorVerified}
                        textStyle={styles.cmBody}
                      />

                      {session && (
                        <TouchableOpacity
                          style={styles.cmReplyBtn}
                          onPress={() => setReplyTarget(c)}
                        >
                          <Text style={styles.cmReplyBtnText}>Répondre</Text>
                        </TouchableOpacity>
                      )}

                      {(c.replies || []).map((r) => {
                        const replyName = getAuthorName(r);
                        const replyVerified = getAuthorVerified(r);
                        const isOwnReply = session?.user?.id === getAuthorId(r);
                        return (
                          <View key={r.id} style={styles.cmReplyItem}>
                            <View
                              style={{
                                flexDirection: 'row',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                marginBottom: 4,
                              }}
                            >
                              <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1 }}>
                                <Text style={styles.cmReplyAuthor}>{replyName}</Text>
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
                            <RenderTextWithVerifiedLinks
                              text={r.content}
                              isVerified={replyVerified}
                              textStyle={styles.cmBody}
                            />
                          </View>
                        );
                      })}
                    </View>
                  );
                })
              )}

              {session ? (
                <View style={{ marginTop: 8 }}>
                  {replyTarget && (
                    <View style={styles.cmReplyChip}>
                      <Text style={styles.cmReplyChipText} numberOfLines={1}>
                        Réponse à {getAuthorName(replyTarget)}
                      </Text>
                      <TouchableOpacity onPress={() => setReplyTarget(null)}>
                        <Ionicons name="close-circle" size={18} color="#94A3B8" />
                      </TouchableOpacity>
                    </View>
                  )}
                  <View style={styles.cmComposer}>
                    <TextInput
                      style={styles.cmInput}
                      placeholder={
                        replyTarget ? 'Écrire une réponse...' : 'Écrire un commentaire...'
                      }
                      placeholderTextColor="#64748B"
                      value={commentInput}
                      onChangeText={setCommentInput}
                      multiline
                    />
                    <TouchableOpacity
                      style={styles.cmSendBtn}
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
                <TouchableOpacity style={styles.cmLoginHint} onPress={openLoginForInteraction}>
                  <Text style={styles.cmLoginHintText}>Connectez-vous pour noter ou commenter</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
        </View>
      </ScrollView>

      <View style={styles.bottomBar}>
        <TouchableOpacity
          style={styles.bottomChatBtn}
          activeOpacity={0.85}
          onPress={handleOpenMessageModal}
        >
          <Ionicons name="chatbubble-ellipses" size={20} color="#FFFFFF" />
          <Text style={styles.primaryBtnText}>Envoyer un message</Text>
        </TouchableOpacity>
      </View>

      <Modal
        visible={langModalVisible}
        animationType="fade"
        transparent
        onRequestClose={() => setLangModalVisible(false)}
      >
        <View style={styles.reportOverlay}>
          <View style={styles.reportCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Choisir la langue</Text>
              <TouchableOpacity onPress={() => setLangModalVisible(false)}>
                <Ionicons name="close" size={24} color="#94A3B8" />
              </TouchableOpacity>
            </View>
            <View style={{ gap: 8 }}>
              {(SUPPORTED_LANGUAGES as readonly AppLanguage[]).map((lang) => {
                const isActive = currentLang === lang;
                return (
                  <TouchableOpacity
                    key={lang}
                    style={[styles.langOptionRow, isActive && styles.langOptionRowActive]}
                    onPress={() => handleSelectLanguage(lang)}
                  >
                    <Text
                      style={[styles.langOptionText, isActive && styles.langOptionTextActive]}
                    >
                      {LANGUAGE_LABELS[lang] || lang.toUpperCase()}
                    </Text>
                    {isActive && <Ionicons name="checkmark-circle" size={20} color="#3B82F6" />}
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        </View>
      </Modal>

      <Modal
        visible={Boolean(zoomImageUrl)}
        animationType="fade"
        transparent
        onRequestClose={() => setZoomImageUrl(null)}
      >
        <View style={styles.zoomOverlay}>
          <TouchableOpacity
            style={styles.zoomCloseBtn}
            onPress={() => setZoomImageUrl(null)}
          >
            <Ionicons name="close" size={28} color="#FFFFFF" />
          </TouchableOpacity>
          {zoomImageUrl ? (
            <Image
              source={{ uri: zoomImageUrl }}
              style={styles.zoomImage}
              resizeMode="contain"
            />
          ) : null}
        </View>
      </Modal>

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
                        <View style={styles.cmAvatar}>
                          <Text style={styles.cmAvatarText}>
                            {displayName.slice(0, 1).toUpperCase()}
                          </Text>
                        </View>
                        <Text style={[styles.cmAuthor, { flex: 1 }]} numberOfLines={1}>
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
                            <View style={styles.cmAvatar}>
                              <Text style={styles.cmAvatarText}>
                                {displayName.slice(0, 1).toUpperCase()}
                              </Text>
                            </View>

                            <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center' }}>
                              <Text style={styles.cmAuthor}>{displayName}</Text>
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

                          <RenderTextWithVerifiedLinks
                            text={c.content}
                            isVerified={isVerifiedAuthor}
                            textStyle={styles.cmBody}
                          />

                          {session && (
                            <TouchableOpacity
                              style={styles.cmReplyBtn}
                              onPress={() => setAnnouncementReplyTarget(c)}
                            >
                              <Text style={styles.cmReplyBtnText}>Répondre</Text>
                            </TouchableOpacity>
                          )}

                          {(c.replies || []).map((r) => {
                            const replyVerified = Boolean(r.user?.is_verified);
                            const replyAuthorId = r.user?.id || r.author_id;
                            const replyName = r.user?.full_name || r.full_name || 'Utilisateur';
                            const isOwnReply = Boolean(myUserId && myUserId === replyAuthorId);
                            return (
                              <View key={r.id} style={styles.cmReplyItem}>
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
                                    <Text style={styles.cmReplyAuthor}>{replyName}</Text>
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
                                <RenderTextWithVerifiedLinks
                                  text={r.content}
                                  isVerified={replyVerified}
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
                    <View style={styles.cmReplyChip}>
                      <Text style={styles.cmReplyChipText} numberOfLines={1}>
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
                  <View style={styles.cmComposer}>
                    <TextInput
                      style={styles.cmInput}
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
                      style={styles.cmSendBtn}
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

      <Modal
        visible={modalVisible}
        animationType="slide"
        transparent={false}
        onRequestClose={handleCloseModal}
      >
        <SafeAreaView style={styles.fullModalSafe}>
          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
            style={styles.fullModalFlex}
          >
            <View style={styles.modalTopBar}>
              <View style={{ flex: 1 }}>
                <Text style={styles.modalTopTitle} numberOfLines={1}>
                  {modalStep === 'compose' && `Message à ${profile.full_name}`}
                  {modalStep === 'register_step1' && 'Inscription — Étape 1/2'}
                  {modalStep === 'register_step2' && 'Inscription — Étape 2/2'}
                  {modalStep === 'login' && 'Connexion'}
                </Text>
                {checkingSession ? (
                  <Text style={styles.sessionSubtext}>Vérification de la session...</Text>
                ) : recognizedName ? (
                  <Text style={styles.sessionRecognizedText}>
                    Connecté en tant que : {recognizedName}
                  </Text>
                ) : (
                  <Text style={styles.sessionSubtext}>
                    Brouillon sauvegardé automatiquement en local
                  </Text>
                )}
              </View>

              <TouchableOpacity style={styles.closeBtn} onPress={handleCloseModal}>
                <Ionicons name="close" size={24} color="#FFFFFF" />
              </TouchableOpacity>
            </View>

            <ScrollView contentContainerStyle={styles.modalBody} keyboardShouldPersistTaps="handled">
              {errorMessage && (
                <View style={styles.alertError}>
                  <Text style={styles.alertErrorText}>{errorMessage}</Text>
                </View>
              )}

              {statusMessage && (
                <View style={styles.alertInfo}>
                  <Text style={styles.alertInfoText}>{statusMessage}</Text>
                </View>
              )}

              {modalStep === 'compose' && (
                <>
                  <Text style={styles.fieldLabel}>Votre message</Text>
                  <TextInput
                    style={styles.messageInput}
                    placeholder="Rédigez votre message..."
                    placeholderTextColor="#64748B"
                    multiline
                    numberOfLines={5}
                    value={draft.text}
                    onChangeText={(val) =>
                      updateDraft((prev) => ({ ...prev, text: val }))
                    }
                  />

                  <Text style={styles.fieldLabel}>
                    Pièce jointe (locale jusqu’à l’envoi)
                  </Text>
                  <View style={styles.mediaActionsRow}>
                    <TouchableOpacity
                      style={styles.mediaBtn}
                      onPress={handlePickImage}
                    >
                      <Ionicons name="image-outline" size={18} color="#93C5FD" />
                      <Text style={styles.mediaBtnText}>Image</Text>
                    </TouchableOpacity>

                    {!isRecording ? (
                      <TouchableOpacity
                        style={styles.mediaBtn}
                        onPress={handleStartRecording}
                      >
                        <Ionicons name="mic-outline" size={18} color="#F59E0B" />
                        <Text style={styles.mediaBtnText}>Vocal (120s)</Text>
                      </TouchableOpacity>
                    ) : (
                      <TouchableOpacity
                        style={[styles.mediaBtn, styles.recordingBtn]}
                        onPress={handleStopRecording}
                      >
                        <Ionicons name="stop-circle" size={18} color="#FFFFFF" />
                        <Text style={styles.recordingText}>
                          Stop ({formatDuration(recordingSec)})
                        </Text>
                      </TouchableOpacity>
                    )}
                  </View>

                  {draft.attachment && (
                    <View style={styles.attachmentCard}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.attachmentName} numberOfLines={1}>
                          {draft.attachment.name}
                        </Text>
                        <Text style={styles.attachmentMeta}>
                          {draft.attachment.kind === 'audio' ? 'VOCAL' : 'IMAGE'}
                          {typeof draft.attachment.durationSec === 'number'
                            ? ` • ${formatDuration(draft.attachment.durationSec)}`
                            : ''}
                          {typeof draft.attachment.size === 'number'
                            ? ` • ${Math.max(1, Math.round(draft.attachment.size / 1024))} Ko`
                            : ' • Fichier local'}
                        </Text>
                      </View>

                      {draft.attachment.kind === 'audio' && (
                        <TouchableOpacity
                          style={styles.audioPlayBtn}
                          onPress={handleTogglePlayAudio}
                        >
                          <Ionicons
                            name={isPlayingAudio ? 'pause' : 'play'}
                            size={18}
                            color="#FFFFFF"
                          />
                        </TouchableOpacity>
                      )}

                      <TouchableOpacity
                        style={styles.removeAttachBtn}
                        onPress={handleRemoveAttachment}
                      >
                        <Ionicons name="trash-outline" size={18} color="#FCA5A5" />
                      </TouchableOpacity>
                    </View>
                  )}

                  <TouchableOpacity
                    style={[styles.primaryBtn, submitting && styles.disabledBtn]}
                    onPress={handlePrimarySendClick}
                    disabled={submitting}
                  >
                    {submitting ? (
                      <ActivityIndicator color="#FFFFFF" />
                    ) : (
                      <>
                        <Ionicons name="send" size={18} color="#FFFFFF" />
                        <Text style={styles.primaryBtnText}>
                          {retryAvailable ? 'Réessayer' : 'Envoyer'}
                        </Text>
                      </>
                    )}
                  </TouchableOpacity>

                  {!session?.access_token && (
                    <TouchableOpacity
                      style={styles.secondaryLinkBtn}
                      onPress={() => {
                        setErrorMessage(null);
                        setModalStep('login');
                      }}
                    >
                      <Text style={styles.secondaryLinkText}>
                        Vous avez déjà un compte ?
                      </Text>
                    </TouchableOpacity>
                  )}
                </>
              )}

              {modalStep === 'register_step1' && (
                <>
                  <Text style={styles.stepDesc}>
                    Renseignez vos coordonnées pour créer votre compte client et transmettre votre message.
                  </Text>

                  <Text style={styles.fieldLabel}>Prénom *</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="Votre prénom"
                    placeholderTextColor="#64748B"
                    value={draft.firstName}
                    onChangeText={(val) =>
                      updateDraft((prev) => ({ ...prev, firstName: val }))
                    }
                  />

                  <Text style={styles.fieldLabel}>Nom *</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="Votre nom"
                    placeholderTextColor="#64748B"
                    value={draft.lastName}
                    onChangeText={(val) =>
                      updateDraft((prev) => ({ ...prev, lastName: val }))
                    }
                  />

                  <Text style={styles.fieldLabel}>Contact (téléphone / WhatsApp) *</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="Ex: +229 01 00 00 00 00"
                    placeholderTextColor="#64748B"
                    keyboardType="phone-pad"
                    value={draft.contact}
                    onChangeText={(val) =>
                      updateDraft((prev) => ({ ...prev, contact: val }))
                    }
                  />

                  <View style={styles.termsRow}>
                    <TouchableOpacity
                      style={[
                        styles.checkbox,
                        draft.acceptedTerms && styles.checkboxChecked,
                      ]}
                      onPress={() =>
                        updateDraft((prev) => ({
                          ...prev,
                          acceptedTerms: !prev.acceptedTerms,
                        }))
                      }
                    >
                      {draft.acceptedTerms && (
                        <Ionicons name="checkmark" size={16} color="#FFFFFF" />
                      )}
                    </TouchableOpacity>

                    <Text style={styles.termsText}>
                      J’accepte les{' '}
                      <Text style={styles.termsLink} onPress={handleOpenTerms}>
                        conditions d’utilisation
                      </Text>
                      .
                    </Text>
                  </View>

                  <TouchableOpacity style={styles.primaryBtn} onPress={handleValidateStep1}>
                    <Text style={styles.primaryBtnText}>Continuer</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.secondaryLinkBtn}
                    onPress={() => setModalStep('compose')}
                  >
                    <Text style={styles.secondaryLinkText}>Retour au message</Text>
                  </TouchableOpacity>
                </>
              )}

              {modalStep === 'register_step2' && (
                <>
                  <Text style={styles.stepDesc}>
                    Choisissez votre email et un mot de passe (6 caractères minimum). Votre message et votre fichier seront envoyés juste après la création du compte.
                  </Text>

                  <Text style={styles.fieldLabel}>Adresse email *</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="exemple@email.com"
                    placeholderTextColor="#64748B"
                    keyboardType="email-address"
                    autoCapitalize="none"
                    value={draft.email}
                    onChangeText={(val) =>
                      updateDraft((prev) => ({ ...prev, email: val }))
                    }
                  />

                  <Text style={styles.fieldLabel}>Mot de passe (min. 6 caractères) *</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="Minimum 6 caractères"
                    placeholderTextColor="#64748B"
                    secureTextEntry
                    value={draft.password}
                    onChangeText={(val) =>
                      updateDraft((prev) => ({ ...prev, password: val }))
                    }
                  />

                  <TouchableOpacity
                    style={[styles.primaryBtn, submitting && styles.disabledBtn]}
                    onPress={handleSubmitRegistrationAndMessage}
                    disabled={submitting}
                  >
                    {submitting ? (
                      <ActivityIndicator color="#FFFFFF" />
                    ) : (
                      <Text style={styles.primaryBtnText}>
                        Créer le compte et envoyer
                      </Text>
                    )}
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.secondaryLinkBtn}
                    onPress={() => setModalStep('register_step1')}
                  >
                    <Text style={styles.secondaryLinkText}>Étape précédente</Text>
                  </TouchableOpacity>
                </>
              )}

              {modalStep === 'login' && (
                <>
                  <Text style={styles.stepDesc}>
                    Connectez-vous pour interagir avec {profile.full_name} et lui envoyer votre message.
                  </Text>

                  <Text style={styles.fieldLabel}>Adresse email</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="exemple@email.com"
                    placeholderTextColor="#64748B"
                    keyboardType="email-address"
                    autoCapitalize="none"
                    value={draft.email}
                    onChangeText={(val) =>
                      updateDraft((prev) => ({ ...prev, email: val }))
                    }
                  />

                  <Text style={styles.fieldLabel}>Mot de passe</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="Votre mot de passe"
                    placeholderTextColor="#64748B"
                    secureTextEntry
                    value={draft.password}
                    onChangeText={(val) =>
                      updateDraft((prev) => ({ ...prev, password: val }))
                    }
                  />

                  <TouchableOpacity
                    style={[styles.primaryBtn, submitting && styles.disabledBtn]}
                    onPress={handleLoginAndSend}
                    disabled={submitting}
                  >
                    {submitting ? (
                      <ActivityIndicator color="#FFFFFF" />
                    ) : (
                      <Text style={styles.primaryBtnText}>Se connecter</Text>
                    )}
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.secondaryLinkBtn}
                    onPress={() => setModalStep('register_step1')}
                  >
                    <Text style={styles.secondaryLinkText}>
                      Pas encore de compte ? S’inscrire
                    </Text>
                  </TouchableOpacity>
                </>
              )}
            </ScrollView>
          </KeyboardAvoidingView>
        </SafeAreaView>
      </Modal>

      <Modal
        visible={termsVisible}
        animationType="slide"
        transparent={false}
        onRequestClose={handleCloseTerms}
      >
        <SafeAreaView style={styles.fullModalSafe}>
          <View style={styles.modalTopBar}>
            <Text style={styles.modalTopTitle}>Conditions d’utilisation</Text>
            <TouchableOpacity style={styles.closeBtn} onPress={handleCloseTerms}>
              <Ionicons name="close" size={24} color="#FFFFFF" />
            </TouchableOpacity>
          </View>
          <ScrollView contentContainerStyle={styles.modalBody}>
            <Text style={styles.termsBodyText}>
              En utilisant ce service de mise en relation et de messagerie, vous acceptez de fournir des informations exactes, de respecter les autres utilisateurs et de ne pas diffuser de contenus illicites, trompeurs ou nuisibles. Vos brouillons restent enregistrés localement sur votre appareil tant que l’envoi n’est pas finalisé.
            </Text>
            <TouchableOpacity style={styles.primaryBtn} onPress={handleCloseTerms}>
              <Text style={styles.primaryBtnText}>Revenir au formulaire</Text>
            </TouchableOpacity>
          </ScrollView>
        </SafeAreaView>
      </Modal>

      <Modal
        visible={reportVisible}
        animationType="fade"
        transparent
        onRequestClose={() => setReportVisible(false)}
      >
        <View style={styles.reportOverlay}>
          <View style={styles.reportCard}>
            <Text style={styles.reportTitle}>Confirmer le signalement</Text>
            <Text style={styles.reportText}>
              Êtes-vous sûr de vouloir signaler le profil de{' '}
              <Text style={{ color: '#FFFFFF', fontWeight: '700' }}>{profile.full_name}</Text> ?
              À partir de 3 signalements, ce profil sera automatiquement masqué.
            </Text>
            <View style={styles.reportRow}>
              <TouchableOpacity
                style={styles.reportCancelBtn}
                onPress={() => setReportVisible(false)}
                disabled={reportLoading}
              >
                <Text style={styles.reportCancelText}>Annuler</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.reportConfirmBtn}
                onPress={confirmReport}
                disabled={reportLoading}
              >
                {reportLoading ? (
                  <ActivityIndicator color="#FFFFFF" size="small" />
                ) : (
                  <Text style={styles.reportConfirmText}>Oui, signaler</Text>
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
  safeArea: { flex: 1, backgroundColor: '#070E26' },
  center: {
    flex: 1,
    backgroundColor: '#070E26',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  backText: { color: '#93C5FD', fontSize: 14, fontWeight: '700' },
  link: { color: '#60A5FA', textDecorationLine: 'underline', fontWeight: '700' },
  errorText: { color: '#CBD5E1', fontSize: 15, marginTop: 12 },
  homeBtn: {
    marginTop: 16,
    backgroundColor: '#3B82F6',
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 10,
  },
  homeBtnText: { color: '#FFFFFF', fontWeight: '700' },

  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 8,
    backgroundColor: '#0A1437',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(148, 163, 184, 0.16)',
  },
  topBackBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 8,
  },
  topIconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  langBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: 'rgba(59, 130, 246, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(59, 130, 246, 0.3)',
  },
  langBtnText: {
    color: '#93C5FD',
    fontSize: 12,
    fontWeight: '700',
  },
  langOptionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: '#070E26',
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.2)',
  },
  langOptionRowActive: {
    backgroundColor: 'rgba(59, 130, 246, 0.18)',
    borderColor: '#3B82F6',
  },
  langOptionText: {
    color: '#CBD5E1',
    fontSize: 15,
    fontWeight: '600',
  },
  langOptionTextActive: {
    color: '#FFFFFF',
    fontWeight: '800',
  },

  pageScroll: { flexGrow: 1 },
  pageRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    flexGrow: 1,
    alignContent: 'stretch',
  },
  heroPane: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 420,
    maxWidth: '100%',
    minHeight: 380,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  heroInitials: { color: '#FFFFFF', fontSize: 72, fontWeight: '800' },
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
  heroOnline: { color: '#10B981', fontSize: 13, fontWeight: '700' },
  infoPane: {
    flexGrow: 1.3,
    flexShrink: 1,
    flexBasis: 460,
    maxWidth: '100%',
    padding: 24,
    paddingBottom: 32,
  },
  objectiveWrap: {
    borderLeftWidth: 3,
    paddingLeft: 16,
  },
  objectiveLabelMuted: {
    color: '#94A3B8',
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 6,
  },
  objectiveBody: { color: '#F1F5F9', fontSize: 17, lineHeight: 26 },
  statsSummaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 14,
  },
  statSummaryPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
  },
  statSummaryGold: {
    color: '#FBBF24',
    fontSize: 13,
    fontWeight: '800',
  },
  statSummaryText: {
    color: '#CBD5E1',
    fontSize: 13,
    fontWeight: '700',
  },
  statSummarySub: {
    color: '#94A3B8',
    fontSize: 12,
    fontWeight: '600',
  },

  sectionBlock: {
    marginTop: 26,
    paddingTop: 22,
    borderTopWidth: 1,
    borderTopColor: 'rgba(148, 163, 184, 0.16)',
  },
  sectionTitle: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '800',
    marginBottom: 14,
  },
  subSectionTitle: {
    color: '#E2E8F0',
    fontSize: 14,
    fontWeight: '700',
    marginBottom: 8,
  },

  announcementCard: {
    backgroundColor: '#0D1B4B',
    borderWidth: 1,
    borderColor: 'rgba(59, 130, 246, 0.25)',
    borderRadius: 16,
    padding: 16,
    marginBottom: 14,
  },
  announcementTitle: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
    marginBottom: 8,
  },
  announcementBody: {
    color: '#E2E8F0',
    fontSize: 15,
    lineHeight: 22,
    marginBottom: 12,
  },
  announcementImagesWrap: {
    gap: 10,
    marginBottom: 12,
  },
  announcementImageFrame: {
    width: '100%',
    height: 300,
    borderRadius: 12,
    backgroundColor: '#070E26',
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.2)',
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  announcementImageFull: {
    width: '100%',
    height: '100%',
  },
  announcementVideosWrap: {
    gap: 8,
    marginBottom: 12,
  },
  announcementVideoBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 10,
    backgroundColor: 'rgba(59, 130, 246, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(59, 130, 246, 0.35)',
  },
  announcementVideoText: {
    color: '#93C5FD',
    fontSize: 14,
    fontWeight: '700',
  },
  announcementLinkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 10,
  },
  announcementFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: 'rgba(148, 163, 184, 0.12)',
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

  zoomOverlay: {
    flex: 1,
    backgroundColor: 'rgba(3, 7, 18, 0.96)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
  },
  zoomCloseBtn: {
    position: 'absolute',
    top: 44,
    right: 20,
    zIndex: 10,
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  zoomImage: {
    width: '100%',
    height: '85%',
  },

  ratingRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 18 },
  ratingAvg: { color: '#FBBF24', fontSize: 44, fontWeight: '800', letterSpacing: -1 },
  ratingMeta: { color: '#94A3B8', fontSize: 13, fontWeight: '600', marginTop: 4 },
  myRatingLabel: { color: '#CBD5E1', fontSize: 13, fontWeight: '700', marginBottom: 10 },
  removeRatingText: { color: '#FCA5A5', fontSize: 13, fontWeight: '600', marginTop: 10 },
  starsListWrap: {
    marginTop: 20,
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: 'rgba(148, 163, 184, 0.12)',
  },
  starListItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    gap: 10,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(148, 163, 184, 0.1)',
  },
  metaText: { color: '#64748B', fontSize: 12, marginTop: 2 },

  bannerError: {
    marginTop: 18,
    backgroundColor: 'rgba(239, 68, 68, 0.16)',
    borderWidth: 1,
    borderColor: '#EF4444',
    borderRadius: 12,
    padding: 12,
  },
  bannerErrorText: { color: '#FCA5A5', fontSize: 13, lineHeight: 19 },
  bannerInfo: {
    marginTop: 18,
    backgroundColor: 'rgba(59, 130, 246, 0.16)',
    borderWidth: 1,
    borderColor: '#3B82F6',
    borderRadius: 12,
    padding: 12,
  },
  bannerInfoText: { color: '#BFDBFE', fontSize: 13, lineHeight: 19 },

  cmEmpty: { color: '#94A3B8', fontSize: 14, paddingVertical: 12 },
  cmItem: {
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(148, 163, 184, 0.12)',
  },
  cmHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 8 },
  cmAvatar: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(59, 130, 246, 0.25)',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
    overflow: 'hidden',
  },
  cmAvatarImg: { width: 34, height: 34, borderRadius: 17 },
  cmAvatarText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
  cmAuthor: { color: '#FFFFFF', fontSize: 14, fontWeight: '700', flexShrink: 1 },
  cmBody: { color: '#E2E8F0', fontSize: 14, lineHeight: 21 },
  cmReplyBtn: { alignSelf: 'flex-start', marginTop: 8, paddingVertical: 2 },
  cmReplyBtnText: { color: '#93C5FD', fontSize: 12, fontWeight: '700' },
  cmReplyItem: {
    marginTop: 10,
    marginLeft: 12,
    paddingLeft: 10,
    borderLeftWidth: 2,
    borderLeftColor: 'rgba(148, 163, 184, 0.25)',
  },
  cmReplyAuthor: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  cmReplyChip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: 'rgba(59, 130, 246, 0.15)',
  },
  cmReplyChipText: {
    color: '#93C5FD',
    fontSize: 12,
    fontWeight: '600',
    flex: 1,
    paddingRight: 8,
  },
  cmComposer: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  cmInput: {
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
  cmSendBtn: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: '#3B82F6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cmLoginHint: {
    marginTop: 10,
    paddingVertical: 13,
    borderRadius: 12,
    backgroundColor: 'rgba(59, 130, 246, 0.18)',
    borderWidth: 1,
    borderColor: '#3B82F6',
    alignItems: 'center',
  },
  cmLoginHintText: { color: '#93C5FD', fontSize: 13, fontWeight: '700' },

  bottomBar: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#0A1437',
    borderTopWidth: 1,
    borderTopColor: 'rgba(148, 163, 184, 0.16)',
  },
  bottomChatBtn: {
    backgroundColor: '#3B82F6',
    borderRadius: 999,
    paddingVertical: 15,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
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

  reportOverlay: {
    flex: 1,
    backgroundColor: 'rgba(3, 7, 18, 0.82)',
    justifyContent: 'center',
    padding: 16,
  },
  reportCard: {
    backgroundColor: '#0D1B4B',
    borderRadius: 20,
    padding: 20,
    maxWidth: 480,
    width: '100%',
    alignSelf: 'center',
    borderWidth: 1,
    borderColor: 'rgba(59, 130, 246, 0.35)',
  },
  reportTitle: { color: '#FFFFFF', fontSize: 18, fontWeight: '800', marginBottom: 12 },
  reportText: { color: '#CBD5E1', fontSize: 14, lineHeight: 21, marginBottom: 16 },
  reportRow: { flexDirection: 'row', gap: 10 },
  reportCancelBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.07)',
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.25)',
  },
  reportCancelText: { color: '#E2E8F0', fontSize: 14, fontWeight: '700' },
  reportConfirmBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
    backgroundColor: '#EF4444',
  },
  reportConfirmText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },

  fullModalSafe: {
    flex: 1,
    backgroundColor: '#070E26',
  },
  fullModalFlex: {
    flex: 1,
  },
  modalTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 14,
    backgroundColor: '#0D1B4B',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(59, 130, 246, 0.3)',
  },
  modalTopTitle: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '800',
  },
  sessionSubtext: {
    color: '#94A3B8',
    fontSize: 12,
    marginTop: 2,
  },
  sessionRecognizedText: {
    color: '#10B981',
    fontSize: 12,
    fontWeight: '700',
    marginTop: 2,
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 10,
  },
  modalBody: {
    padding: 18,
    paddingBottom: 36,
    maxWidth: 640,
    width: '100%',
    alignSelf: 'center',
  },
  alertError: {
    backgroundColor: 'rgba(239, 68, 68, 0.16)',
    borderWidth: 1,
    borderColor: '#EF4444',
    borderRadius: 12,
    padding: 12,
    marginBottom: 14,
  },
  alertErrorText: {
    color: '#FCA5A5',
    fontSize: 13,
    lineHeight: 19,
  },
  alertInfo: {
    backgroundColor: 'rgba(59, 130, 246, 0.16)',
    borderWidth: 1,
    borderColor: '#3B82F6',
    borderRadius: 12,
    padding: 12,
    marginBottom: 14,
  },
  alertInfoText: {
    color: '#BFDBFE',
    fontSize: 13,
    lineHeight: 19,
  },
  stepDesc: {
    color: '#CBD5E1',
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 12,
  },
  fieldLabel: {
    color: '#E2E8F0',
    fontSize: 13,
    fontWeight: '700',
    marginTop: 12,
    marginBottom: 6,
  },
  messageInput: {
    backgroundColor: '#0D1B4B',
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.3)',
    borderRadius: 14,
    padding: 14,
    color: '#FFFFFF',
    fontSize: 15,
    minHeight: 130,
    textAlignVertical: 'top',
  },
  input: {
    backgroundColor: '#0D1B4B',
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.3)',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: '#FFFFFF',
    fontSize: 15,
  },
  mediaActionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginTop: 4,
  },
  mediaBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#0D1B4B',
    borderWidth: 1,
    borderColor: 'rgba(59, 130, 246, 0.35)',
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 14,
  },
  mediaBtnText: {
    color: '#E2E8F0',
    fontSize: 13,
    fontWeight: '700',
  },
  recordingBtn: {
    backgroundColor: '#EF4444',
    borderColor: '#EF4444',
  },
  recordingText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  attachmentCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 12,
    padding: 12,
    borderRadius: 12,
    backgroundColor: '#0D1B4B',
    borderWidth: 1,
    borderColor: 'rgba(59, 130, 246, 0.35)',
  },
  attachmentName: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  attachmentMeta: {
    color: '#94A3B8',
    fontSize: 12,
    marginTop: 2,
  },
  audioPlayBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#3B82F6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  removeAttachBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(239, 68, 68, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  termsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 16,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: '#93C5FD',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#0D1B4B',
  },
  checkboxChecked: {
    backgroundColor: '#3B82F6',
    borderColor: '#3B82F6',
  },
  termsText: {
    flex: 1,
    color: '#CBD5E1',
    fontSize: 13,
    lineHeight: 19,
  },
  termsLink: {
    color: '#60A5FA',
    fontWeight: '700',
    textDecorationLine: 'underline',
  },
  termsBodyText: {
    color: '#E2E8F0',
    fontSize: 15,
    lineHeight: 23,
    marginBottom: 20,
  },
  primaryBtn: {
    marginTop: 20,
    backgroundColor: '#3B82F6',
    borderRadius: 14,
    paddingVertical: 15,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  disabledBtn: {
    opacity: 0.65,
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
  },
  secondaryLinkBtn: {
    marginTop: 14,
    alignItems: 'center',
    paddingVertical: 8,
  },
  secondaryLinkText: {
    color: '#93C5FD',
    fontSize: 14,
    fontWeight: '700',
  },
});
