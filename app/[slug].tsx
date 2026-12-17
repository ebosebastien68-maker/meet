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
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as ImagePicker from 'expo-image-picker';
import { Audio } from 'expo-av';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { API_BASE_URL } from '../lib/api';

const SESSION_STORAGE_KEY = '@new_relation_user_session';
const DRAFT_STORAGE_PREFIX = '@new_relation_slug_draft:';
const MAX_VOICE_SECONDS = 120;

interface SlugProfile {
  id: string;
  slug: string;
  full_name: string;
  objective_category: 'business' | 'love' | 'friendship' | null;
  objective_description: string | null;
  is_verified: boolean;
  is_online: boolean;
  avatar_url: string | null;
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

type ModalStep =
  | 'compose'
  | 'register_step1'
  | 'register_step2'
  | 'login';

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

function RenderTextWithVerifiedLinks({
  text,
  isVerified,
}: {
  text: string;
  isVerified: boolean;
}) {
  if (!isVerified) {
    return <Text style={styles.description}>{text}</Text>;
  }

  return (
    <Text style={styles.description}>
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

  const [isRecording, setIsRecording] = useState(false);
  const [recordingSec, setRecordingSec] = useState(0);
  const [isPlayingAudio, setIsPlayingAudio] = useState(false);

  const recordingRef = useRef<Audio.Recording | null>(null);
  const soundRef = useRef<Audio.Sound | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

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

  useEffect(() => {
    const load = async () => {
      try {
        const res = await fetch(`${API_BASE_URL}/profiles/public`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'get_by_slug', slug }),
        });
        const json = await res.json();
        if (!res.ok || !json.profile) {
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
  }, [slug]);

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

      if (!res.ok) {
        await AsyncStorage.removeItem(SESSION_STORAGE_KEY);
        setSession(null);
        return null;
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
      await AsyncStorage.removeItem(SESSION_STORAGE_KEY).catch(() => {});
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
      }
    } catch (e: any) {
      setErrorMessage(e?.message || 'Identifiants invalides.');
    } finally {
      setSubmitting(false);
    }
  };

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

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="light-content" backgroundColor="#070E26" />
      <ScrollView contentContainerStyle={styles.container}>
        <TouchableOpacity style={styles.backBtn} onPress={() => router.replace('/')}>
          <Ionicons name="arrow-back" size={20} color="#FFFFFF" />
          <Text style={styles.backText}>Tous les profils</Text>
        </TouchableOpacity>

        <View style={styles.card}>
          <View style={styles.imageWrap}>
            {profile.avatar_url ? (
              <Image source={{ uri: profile.avatar_url }} style={styles.image} resizeMode="contain" />
            ) : (
              <Text style={styles.initials}>
                {profile.full_name.slice(0, 2).toUpperCase()}
              </Text>
            )}
          </View>

          <View style={styles.nameRow}>
            <Text style={styles.name}>{profile.full_name}</Text>
            {profile.is_verified && (
              <Ionicons name="checkmark-circle" size={22} color="#3B82F6" style={{ marginLeft: 8 }} />
            )}
          </View>

          <View style={styles.box}>
            <Text style={styles.label}>OBJECTIF</Text>
            <RenderTextWithVerifiedLinks
              text={profile.objective_description || 'Aucune description.'}
              isVerified={profile.is_verified}
            />
          </View>

          <TouchableOpacity style={styles.chatBtn} onPress={handleOpenMessageModal}>
            <Ionicons name="chatbubble-ellipses" size={18} color="#FFFFFF" />
            <Text style={styles.chatBtnText}>Envoyer un message</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>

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
                    Connectez-vous pour envoyer votre message directement à {profile.full_name}.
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
                      <Text style={styles.primaryBtnText}>Se connecter et envoyer</Text>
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
  container: {
    padding: 16,
    maxWidth: 640,
    width: '100%',
    alignSelf: 'center',
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 14,
  },
  backText: { color: '#93C5FD', fontSize: 14, fontWeight: '700' },
  card: {
    backgroundColor: '#0D1B4B',
    borderRadius: 20,
    padding: 18,
    borderWidth: 1,
    borderColor: 'rgba(59, 130, 246, 0.35)',
  },
  imageWrap: {
    width: '100%',
    height: 320,
    backgroundColor: '#040918',
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    marginBottom: 16,
  },
  image: { width: '100%', height: '100%' },
  initials: { color: '#FFFFFF', fontSize: 48, fontWeight: '800' },
  nameRow: { flexDirection: 'row', alignItems: 'center' },
  name: { color: '#FFFFFF', fontSize: 22, fontWeight: '800', flexShrink: 1 },
  box: {
    marginTop: 14,
    padding: 14,
    borderRadius: 12,
    backgroundColor: 'rgba(7, 14, 38, 0.72)',
  },
  label: { color: '#F59E0B', fontSize: 11, fontWeight: '800', marginBottom: 6 },
  description: { color: '#F1F5F9', fontSize: 15, lineHeight: 22 },
  link: { color: '#60A5FA', textDecorationLine: 'underline', fontWeight: '700' },
  chatBtn: {
    marginTop: 18,
    backgroundColor: '#3B82F6',
    borderRadius: 12,
    paddingVertical: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  chatBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  errorText: { color: '#CBD5E1', fontSize: 15, marginTop: 12 },
  homeBtn: {
    marginTop: 16,
    backgroundColor: '#3B82F6',
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 10,
  },
  homeBtnText: { color: '#FFFFFF', fontWeight: '700' },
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
