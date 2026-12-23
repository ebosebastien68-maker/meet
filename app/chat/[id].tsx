// app/chat/[id].tsx
import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  StyleSheet,
  Text,
  View,
  FlatList,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  SafeAreaView,
  StatusBar,
  KeyboardAvoidingView,
  Platform,
  Image,
  Alert,
  Modal,
  Pressable,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { io, Socket } from 'socket.io-client';
import * as ImagePicker from 'expo-image-picker';
import { Audio, AVPlaybackStatus } from 'expo-av';
import { useTranslation } from 'react-i18next';
import { API_BASE_URL } from '../../lib/api';

const SESSION_STORAGE_KEY = '@new_relation_user_session';
const SKIP_STEP_MS = 5000;

interface ChatMessage {
  id: string;
  conversation_id: string;
  sender_id: string;
  message_type: 'text' | 'image' | 'audio';
  content: string;
  media_url: string | null;
  media_duration: number | null;
  created_at: string;
}

export default function ChatRoomScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const params = useLocalSearchParams<{
    id: string;
    conversationId?: string;
    name?: string;
    verified?: string;
  }>();

  const targetUserId = String(params.id ?? '');
  const contactName = String(params.name ?? t('chat.defaultTitle', 'Discussion'));
  const isVerified = params.verified === '1';

  const socketRef = useRef<Socket | null>(null);
  const flatListRef = useRef<FlatList<ChatMessage> | null>(null);
  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const recordingRef = useRef<Audio.Recording | null>(null);
  const recordTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const msgSoundRef = useRef<Audio.Sound | null>(null);
  const draftSoundRef = useRef<Audio.Sound | null>(null);

  const [token, setToken] = useState<string>('');
  const [myUserId, setMyUserId] = useState<string>('');
  const [conversationId, setConversationId] = useState<string>(params.conversationId || '');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputText, setInputText] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(true);
  const [sending, setSending] = useState<boolean>(false);
  const [deletingMsgId, setDeletingMsgId] = useState<string | null>(null);

  const [isOtherOnline, setIsOtherOnline] = useState<boolean>(false);
  const [otherTyping, setOtherTyping] = useState<boolean>(false);
  const [otherRecording, setOtherRecording] = useState<boolean>(false);

  const [isRecording, setIsRecording] = useState<boolean>(false);
  const [recordSeconds, setRecordSeconds] = useState<number>(0);

  // Brouillon audio (avant envoi)
  const [draftAudioUri, setDraftAudioUri] = useState<string | null>(null);
  const [draftAudioDuration, setDraftAudioDuration] = useState<number>(0);
  const [draftPlaying, setDraftPlaying] = useState<boolean>(false);
  const [draftPositionMs, setDraftPositionMs] = useState<number>(0);
  const [draftDurationMs, setDraftDurationMs] = useState<number>(0);

  // Lecteur audio des messages
  const [playingMsgId, setPlayingMsgId] = useState<string | null>(null);
  const [msgIsPlaying, setMsgIsPlaying] = useState<boolean>(false);
  const [msgPositionMs, setMsgPositionMs] = useState<number>(0);
  const [msgDurationMs, setMsgDurationMs] = useState<number>(0);

  // Zoom image (plein écran)
  const [expandedImageUrl, setExpandedImageUrl] = useState<string | null>(null);

  const playingMsgIdRef = useRef<string | null>(null);
  playingMsgIdRef.current = playingMsgId;

  const stopMsgSound = useCallback(async () => {
    if (msgSoundRef.current) {
      await msgSoundRef.current.unloadAsync().catch(() => {});
      msgSoundRef.current = null;
    }
    setPlayingMsgId(null);
    setMsgIsPlaying(false);
    setMsgPositionMs(0);
    setMsgDurationMs(0);
  }, []);

  const stopDraftSound = useCallback(async () => {
    if (draftSoundRef.current) {
      await draftSoundRef.current.unloadAsync().catch(() => {});
      draftSoundRef.current = null;
    }
    setDraftPlaying(false);
    setDraftPositionMs(0);
    setDraftDurationMs(0);
  }, []);

  const setupChat = useCallback(async () => {
    try {
      const stored = await AsyncStorage.getItem(SESSION_STORAGE_KEY);
      if (!stored) {
        router.replace('/');
        return;
      }

      const session = JSON.parse(stored);
      const accessToken = session?.access_token;
      const uid = session?.user?.id;
      if (!accessToken || !uid) {
        router.replace('/');
        return;
      }

      setToken(accessToken);
      setMyUserId(uid);

      let activeConvId = params.conversationId || '';
      if (!activeConvId) {
        const convRes = await fetch(`${API_BASE_URL}/chat`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify({
            action: 'get_or_create_conversation',
            recipient_id: targetUserId,
          }),
        });
        const convJson = await convRes.json();
        if (convRes.ok && convJson.conversation?.id) {
          activeConvId = convJson.conversation.id;
        }
      }

      if (!activeConvId) return;
      setConversationId(activeConvId);

      const msgRes = await fetch(`${API_BASE_URL}/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          action: 'get_messages',
          conversation_id: activeConvId,
        }),
      });
      const msgJson = await msgRes.json();
      if (msgRes.ok) {
        setMessages(msgJson.messages ?? []);
      }

      const socket = io(API_BASE_URL, {
        auth: { token: accessToken },
        transports: ['websocket', 'polling'],
      });
      socketRef.current = socket;

      socket.on('connect', () => {
        socket.emit('conversation:join', activeConvId);
      });

      socket.on('presence:list', (payload: { online_user_ids?: string[] }) => {
        if (Array.isArray(payload?.online_user_ids)) {
          setIsOtherOnline(payload.online_user_ids.includes(targetUserId));
        }
      });

      socket.on('presence:update', (payload: { user_id?: string; is_online?: boolean }) => {
        if (payload?.user_id === targetUserId) {
          setIsOtherOnline(Boolean(payload.is_online));
        }
      });

      socket.on('message:new', (msg: ChatMessage) => {
        if (msg.conversation_id !== activeConvId) return;
        setMessages((prev) => {
          if (prev.some((m) => m.id === msg.id)) return prev;
          return [...prev, msg];
        });
      });

      socket.on(
        'message:deleted',
        (payload: { conversation_id?: string; message_id?: string; deleted_message_id?: string }) => {
          const deletedId = payload?.message_id ?? payload?.deleted_message_id;
          if (!deletedId || (payload?.conversation_id && payload.conversation_id !== activeConvId)) {
            return;
          }
          if (playingMsgIdRef.current === deletedId) {
            stopMsgSound();
          }
          setMessages((prev) => prev.filter((m) => m.id !== deletedId));
        }
      );

      socket.on('typing', (payload: { conversation_id?: string; user_id?: string; is_typing?: boolean }) => {
        if (payload?.conversation_id === activeConvId && payload?.user_id !== uid) {
          setOtherTyping(Boolean(payload.is_typing));
        }
      });

      socket.on('recording', (payload: { conversation_id?: string; user_id?: string; is_recording?: boolean }) => {
        if (payload?.conversation_id === activeConvId && payload?.user_id !== uid) {
          setOtherRecording(Boolean(payload.is_recording));
        }
      });
    } finally {
      setLoading(false);
    }
  }, [params.conversationId, router, stopMsgSound, targetUserId]);

  useEffect(() => {
    setupChat();
    return () => {
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
      if (recordTimerRef.current) clearInterval(recordTimerRef.current);
      if (msgSoundRef.current) msgSoundRef.current.unloadAsync().catch(() => {});
      if (draftSoundRef.current) draftSoundRef.current.unloadAsync().catch(() => {});
      if (conversationId) {
        socketRef.current?.emit('recording', { conversation_id: conversationId, is_recording: false });
        socketRef.current?.emit('conversation:leave', conversationId);
      }
      socketRef.current?.disconnect();
      socketRef.current = null;
    };
  }, [setupChat]);

  const executeDeleteMessage = async (messageId: string) => {
    if (!token || deletingMsgId) return;
    setDeletingMsgId(messageId);
    try {
      const res = await fetch(`${API_BASE_URL}/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          action: 'delete_message',
          message_id: messageId,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json?.error || t('chat.deleteMessageError', 'Impossible de supprimer ce message.'));
      }

      const deletedId = String(json?.deleted_message_id ?? messageId);
      if (playingMsgIdRef.current === deletedId) {
        await stopMsgSound();
      }
      setMessages((prev) => prev.filter((m) => m.id !== deletedId));
    } catch (e: any) {
      Alert.alert(
        t('chat.errorTitle', 'Erreur'),
        e?.message || t('chat.deleteMessageError', 'Impossible de supprimer ce message.')
      );
    } finally {
      setDeletingMsgId(null);
    }
  };

  const handleDeleteMessage = (item: ChatMessage) => {
    if (item.sender_id !== myUserId || deletingMsgId) return;

    if (Platform.OS === 'web') {
      const confirmed =
        typeof window !== 'undefined'
          ? window.confirm(t('chat.deleteConfirmWeb', 'Supprimer définitivement ce message ?'))
          : true;
      if (confirmed) executeDeleteMessage(item.id);
      return;
    }

    Alert.alert(
      t('chat.deleteTitle', 'Supprimer le message'),
      t('chat.deleteConfirmMessage', 'Voulez-vous supprimer définitivement ce message ?'),
      [
        { text: t('chat.cancel', 'Annuler'), style: 'cancel' },
        {
          text: t('chat.delete', 'Supprimer'),
          style: 'destructive',
          onPress: () => executeDeleteMessage(item.id),
        },
      ]
    );
  };

  const uploadMediaViaSignedUrl = async (
    uri: string,
    mimeType: string,
    ext: string
  ): Promise<{ path: string; public_url: string } | null> => {
    if (!token || !conversationId) return null;
    try {
      const signRes = await fetch(`${API_BASE_URL}/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          action: 'get_upload_url',
          conversation_id: conversationId,
          ext,
        }),
      });
      const signJson = await signRes.json();
      if (!signRes.ok || !signJson.signed_url || !signJson.path || !signJson.public_url) {
        return null;
      }

      const fileRes = await fetch(uri);
      const blob = await fileRes.blob();

      const putRes = await fetch(signJson.signed_url, {
        method: 'PUT',
        headers: { 'Content-Type': mimeType },
        body: blob,
      });

      if (!putRes.ok) return null;
      return { path: signJson.path, public_url: signJson.public_url };
    } catch {
      return null;
    }
  };

  const sendMessageToApi = async (payload: {
    message_type: 'text' | 'image' | 'audio';
    content?: string;
    media_path?: string;
    media_url?: string;
    media_duration?: number;
  }) => {
    if (!conversationId || !token) return;
    setSending(true);
    try {
      const res = await fetch(`${API_BASE_URL}/chat`, {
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
      const json = await res.json();
      if (res.ok && json.message) {
        setMessages((prev) => {
          if (prev.some((m) => m.id === json.message.id)) return prev;
          return [...prev, json.message];
        });
      }
    } finally {
      setSending(false);
    }
  };

  const handleInputChange = (val: string) => {
    setInputText(val);
    if (!socketRef.current || !conversationId) return;

    socketRef.current.emit('typing', { conversation_id: conversationId, is_typing: true });

    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = setTimeout(() => {
      socketRef.current?.emit('typing', { conversation_id: conversationId, is_typing: false });
    }, 1500);
  };

  const handleSendText = async () => {
    const trimmed = inputText.trim();
    if (!trimmed || sending) return;
    setInputText('');
    socketRef.current?.emit('typing', { conversation_id: conversationId, is_typing: false });
    await sendMessageToApi({ message_type: 'text', content: trimmed });
  };

  const handlePickImage = async () => {
    if (sending) return;
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert(
        t('chat.permissionRequired', 'Permission requise'),
        t('chat.photoPermissionMessage', 'Autorisez l’accès à vos photos pour envoyer une image.')
      );
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.75,
    });

    if (result.canceled || !result.assets?.[0]?.uri) return;
    const asset = result.assets[0];
    const ext = asset.uri.split('.').pop()?.toLowerCase() || 'jpg';
    const mimeType = asset.mimeType || (ext === 'png' ? 'image/png' : 'image/jpeg');

    setSending(true);
    const uploaded = await uploadMediaViaSignedUrl(asset.uri, mimeType, ext);
    if (uploaded) {
      await sendMessageToApi({
        message_type: 'image',
        content: t('chat.imageContent', 'Image'),
        media_path: uploaded.path,
        media_url: uploaded.public_url,
      });
    } else {
      setSending(false);
      Alert.alert(
        t('chat.errorTitle', 'Erreur'),
        t('chat.sendImageError', 'Impossible d’envoyer l’image.')
      );
    }
  };

  const handleToggleRecording = async () => {
    if (isRecording) {
      try {
        setIsRecording(false);
        socketRef.current?.emit('recording', { conversation_id: conversationId, is_recording: false });
        if (recordTimerRef.current) {
          clearInterval(recordTimerRef.current);
          recordTimerRef.current = null;
        }
        const rec = recordingRef.current;
        recordingRef.current = null;
        if (!rec) return;

        await rec.stopAndUnloadAsync();
        const uri = rec.getURI();
        const duration = recordSeconds;
        setRecordSeconds(0);

        if (uri) {
          await stopMsgSound();
          await stopDraftSound();
          setDraftAudioUri(uri);
          setDraftAudioDuration(duration);
          setDraftDurationMs(duration * 1000);
          setDraftPositionMs(0);
        }
      } catch {
        setIsRecording(false);
        setRecordSeconds(0);
        socketRef.current?.emit('recording', { conversation_id: conversationId, is_recording: false });
      }
      return;
    }

    try {
      const perm = await Audio.requestPermissionsAsync();
      if (!perm.granted) {
        Alert.alert(
          t('chat.permissionRequired', 'Permission requise'),
          t('chat.micPermissionMessage', 'Autorisez le micro pour enregistrer une note vocale.')
        );
        return;
      }

      await stopMsgSound();
      await stopDraftSound();
      setDraftAudioUri(null);

      await Audio.setAudioModeAsync({
        allowsRecordingIOS: true,
        playsInSilentModeIOS: true,
      });

      const { recording } = await Audio.Recording.createAsync(
        Audio.RecordingOptionsPresets.HIGH_QUALITY
      );
      recordingRef.current = recording;
      setIsRecording(true);
      setRecordSeconds(0);
      socketRef.current?.emit('recording', { conversation_id: conversationId, is_recording: true });

      recordTimerRef.current = setInterval(() => {
        setRecordSeconds((s) => s + 1);
      }, 1000);
    } catch {
      socketRef.current?.emit('recording', { conversation_id: conversationId, is_recording: false });
      Alert.alert(
        t('chat.errorTitle', 'Erreur'),
        t('chat.startRecordingError', 'Impossible de démarrer l’enregistrement.')
      );
    }
  };

  const handleToggleDraftPlay = async () => {
    if (!draftAudioUri) return;
    try {
      await stopMsgSound();
      await Audio.setAudioModeAsync({ allowsRecordingIOS: false, playsInSilentModeIOS: true });

      if (!draftSoundRef.current) {
        const { sound } = await Audio.Sound.createAsync(
          { uri: draftAudioUri },
          { shouldPlay: true },
          (status: AVPlaybackStatus) => {
            if (!status.isLoaded) return;
            setDraftPositionMs(status.positionMillis ?? 0);
            if (status.durationMillis) setDraftDurationMs(status.durationMillis);
            setDraftPlaying(status.isPlaying);
            if (status.didJustFinish) {
              setDraftPlaying(false);
              setDraftPositionMs(0);
              sound.setPositionAsync(0).catch(() => {});
            }
          }
        );
        draftSoundRef.current = sound;
        return;
      }

      const status = await draftSoundRef.current.getStatusAsync();
      if (status.isLoaded && status.isPlaying) {
        await draftSoundRef.current.pauseAsync();
      } else if (status.isLoaded) {
        await draftSoundRef.current.playAsync();
      }
    } catch {
      setDraftPlaying(false);
    }
  };

  const handleSeekDraft = async (deltaMs: number) => {
    if (!draftSoundRef.current) return;
    try {
      const status = await draftSoundRef.current.getStatusAsync();
      if (!status.isLoaded) return;
      const total = status.durationMillis ?? draftDurationMs;
      const nextPos = Math.max(0, Math.min(total, (status.positionMillis ?? 0) + deltaMs));
      await draftSoundRef.current.setPositionAsync(nextPos);
      setDraftPositionMs(nextPos);
    } catch {
      // Ignorer
    }
  };

  const handleDiscardDraft = async () => {
    await stopDraftSound();
    setDraftAudioUri(null);
    setDraftAudioDuration(0);
  };

  const handleSendDraftAudio = async () => {
    if (!draftAudioUri || sending) return;
    const uriToSend = draftAudioUri;
    const durationToSend = draftDurationMs > 0 ? Math.round(draftDurationMs / 1000) : draftAudioDuration;

    await stopDraftSound();
    setSending(true);
    const uploaded = await uploadMediaViaSignedUrl(uriToSend, 'audio/m4a', 'm4a');
    if (uploaded) {
      setDraftAudioUri(null);
      setDraftAudioDuration(0);
      await sendMessageToApi({
        message_type: 'audio',
        content: t('chat.voiceNoteContent', 'Note vocale'),
        media_path: uploaded.path,
        media_url: uploaded.public_url,
        media_duration: durationToSend,
      });
    } else {
      setSending(false);
      Alert.alert(
        t('chat.errorTitle', 'Erreur'),
        t('chat.sendVoiceError', 'Impossible d’envoyer la note vocale.')
      );
    }
  };

  const handleToggleMsgAudio = async (item: ChatMessage) => {
    if (!item.media_url) return;
    try {
      await stopDraftSound();
      await Audio.setAudioModeAsync({ allowsRecordingIOS: false, playsInSilentModeIOS: true });

      if (playingMsgId === item.id && msgSoundRef.current) {
        const status = await msgSoundRef.current.getStatusAsync();
        if (status.isLoaded && status.isPlaying) {
          await msgSoundRef.current.pauseAsync();
        } else if (status.isLoaded) {
          await msgSoundRef.current.playAsync();
        }
        return;
      }

      await stopMsgSound();
      setPlayingMsgId(item.id);
      setMsgDurationMs((item.media_duration ?? 0) * 1000);

      const { sound } = await Audio.Sound.createAsync(
        { uri: item.media_url },
        { shouldPlay: true },
        (status: AVPlaybackStatus) => {
          if (!status.isLoaded) return;
          setMsgPositionMs(status.positionMillis ?? 0);
          if (status.durationMillis) setMsgDurationMs(status.durationMillis);
          setMsgIsPlaying(status.isPlaying);
          if (status.didJustFinish) {
            setMsgIsPlaying(false);
            setMsgPositionMs(0);
            sound.setPositionAsync(0).catch(() => {});
          }
        }
      );
      msgSoundRef.current = sound;
    } catch {
      await stopMsgSound();
    }
  };

  const handleSeekMsgAudio = async (item: ChatMessage, deltaMs: number) => {
    if (playingMsgId !== item.id || !msgSoundRef.current) return;
    try {
      const status = await msgSoundRef.current.getStatusAsync();
      if (!status.isLoaded) return;
      const total = status.durationMillis ?? msgDurationMs;
      const nextPos = Math.max(0, Math.min(total, (status.positionMillis ?? 0) + deltaMs));
      await msgSoundRef.current.setPositionAsync(nextPos);
      setMsgPositionMs(nextPos);
    } catch {
      // Ignorer
    }
  };

  const formatDurationMs = (ms: number) => {
    const total = Math.max(0, Math.floor(ms / 1000));
    const m = Math.floor(total / 60);
    const s = total % 60;
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  const renderMessage = ({ item }: { item: ChatMessage }) => {
    const isMine = item.sender_id === myUserId;
    const isDeleting = deletingMsgId === item.id;
    const isCurrentAudio = playingMsgId === item.id;
    const totalMs = isCurrentAudio && msgDurationMs > 0 ? msgDurationMs : (item.media_duration ?? 0) * 1000;
    const currentPosMs = isCurrentAudio ? msgPositionMs : 0;
    const progressPct = totalMs > 0 ? Math.min(100, (currentPosMs / totalMs) * 100) : 0;

    return (
      <View style={[styles.bubbleRow, isMine ? styles.bubbleRowMine : styles.bubbleRowOther]}>
        {isMine && (
          <TouchableOpacity
            style={styles.deleteMsgBtn}
            onPress={() => handleDeleteMessage(item)}
            disabled={isDeleting}
            accessibilityLabel={t('chat.deleteMessageA11y', 'Supprimer le message')}
          >
            {isDeleting ? (
              <ActivityIndicator size="small" color="#FCA5A5" />
            ) : (
              <Ionicons name="trash-outline" size={16} color="#FCA5A5" />
            )}
          </TouchableOpacity>
        )}

        <Pressable
          style={[styles.bubble, isMine ? styles.bubbleMine : styles.bubbleOther]}
          onLongPress={() => isMine && handleDeleteMessage(item)}
        >
          {item.message_type === 'image' && item.media_url ? (
            <TouchableOpacity activeOpacity={0.9} onPress={() => setExpandedImageUrl(item.media_url)}>
              <Image source={{ uri: item.media_url }} style={styles.chatImage} resizeMode="cover" />
            </TouchableOpacity>
          ) : item.message_type === 'audio' && item.media_url ? (
            <View style={styles.audioPlayerWrap}>
              <View style={styles.audioControlsRow}>
                <TouchableOpacity
                  style={styles.audioSkipBtn}
                  onPress={() => handleSeekMsgAudio(item, -SKIP_STEP_MS)}
                  disabled={!isCurrentAudio}
                >
                  <Ionicons
                    name="play-back"
                    size={16}
                    color={isCurrentAudio ? '#FFFFFF' : 'rgba(255,255,255,0.45)'}
                  />
                </TouchableOpacity>

                <TouchableOpacity onPress={() => handleToggleMsgAudio(item)}>
                  <Ionicons
                    name={isCurrentAudio && msgIsPlaying ? 'pause-circle' : 'play-circle'}
                    size={34}
                    color="#FFFFFF"
                  />
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.audioSkipBtn}
                  onPress={() => handleSeekMsgAudio(item, SKIP_STEP_MS)}
                  disabled={!isCurrentAudio}
                >
                  <Ionicons
                    name="play-forward"
                    size={16}
                    color={isCurrentAudio ? '#FFFFFF' : 'rgba(255,255,255,0.45)'}
                  />
                </TouchableOpacity>
              </View>

              <View style={styles.progressTrack}>
                <View style={[styles.progressFill, { width: `${progressPct}%` }]} />
              </View>

              <View style={styles.audioMetaRow}>
                <Text style={styles.audioDuration}>{formatDurationMs(currentPosMs)}</Text>
                <Text style={styles.audioDuration}>{formatDurationMs(totalMs)}</Text>
              </View>
            </View>
          ) : (
            <Text style={styles.bubbleText}>{item.content}</Text>
          )}
        </Pressable>
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="light-content" backgroundColor="#070E26" />

      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={22} color="#FFFFFF" />
        </TouchableOpacity>

        <View style={styles.headerInfo}>
          <View style={styles.nameRow}>
            <Text style={styles.headerTitle} numberOfLines={1}>
              {contactName}
            </Text>
            {isVerified && (
              <Ionicons name="checkmark-circle" size={16} color="#3B82F6" style={{ marginLeft: 5 }} />
            )}
          </View>
          {otherRecording ? (
            <Text style={styles.recordingStatusText}>
              {t('chat.otherRecording', 'Enregistre une note vocale...')}
            </Text>
          ) : otherTyping ? (
            <Text style={styles.typingText}>
              {t('chat.otherTyping', 'En train d’écrire...')}
            </Text>
          ) : (
            <View style={styles.statusRow}>
              <View
                style={[
                  styles.statusDot,
                  { backgroundColor: isOtherOnline ? '#10B981' : '#64748B' },
                ]}
              />
              <Text style={styles.statusText}>
                {isOtherOnline ? t('chat.online', 'En ligne') : t('chat.offline', 'Hors ligne')}
              </Text>
            </View>
          )}
        </View>

        <View style={{ width: 38 }} />
      </View>

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        {loading ? (
          <View style={styles.center}>
            <ActivityIndicator size="large" color="#3B82F6" />
          </View>
        ) : (
          <FlatList
            ref={flatListRef}
            data={messages}
            keyExtractor={(item) => item.id}
            renderItem={renderMessage}
            contentContainerStyle={styles.messagesList}
            onContentSizeChange={() => flatListRef.current?.scrollToEnd({ animated: true })}
          />
        )}

        {draftAudioUri ? (
          <View style={styles.draftComposer}>
            <TouchableOpacity style={styles.draftTrashBtn} onPress={handleDiscardDraft} disabled={sending}>
              <Ionicons name="trash-outline" size={20} color="#FCA5A5" />
            </TouchableOpacity>

            <View style={styles.draftPlayerBox}>
              <View style={styles.audioControlsRow}>
                <TouchableOpacity style={styles.audioSkipBtn} onPress={() => handleSeekDraft(-SKIP_STEP_MS)}>
                  <Ionicons name="play-back" size={16} color="#FFFFFF" />
                </TouchableOpacity>

                <TouchableOpacity onPress={handleToggleDraftPlay}>
                  <Ionicons
                    name={draftPlaying ? 'pause-circle' : 'play-circle'}
                    size={32}
                    color="#60A5FA"
                  />
                </TouchableOpacity>

                <TouchableOpacity style={styles.audioSkipBtn} onPress={() => handleSeekDraft(SKIP_STEP_MS)}>
                  <Ionicons name="play-forward" size={16} color="#FFFFFF" />
                </TouchableOpacity>
              </View>

              <View style={styles.progressTrack}>
                <View
                  style={[
                    styles.progressFill,
                    {
                      width: `${
                        draftDurationMs > 0
                          ? Math.min(100, (draftPositionMs / draftDurationMs) * 100)
                          : 0
                      }%`,
                    },
                  ]}
                />
              </View>

              <View style={styles.audioMetaRow}>
                <Text style={styles.audioDuration}>{formatDurationMs(draftPositionMs)}</Text>
                <Text style={styles.audioDuration}>{formatDurationMs(draftDurationMs)}</Text>
              </View>
            </View>

            <TouchableOpacity
              style={[styles.sendBtn, sending && { opacity: 0.6 }]}
              onPress={handleSendDraftAudio}
              disabled={sending}
            >
              {sending ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Ionicons name="send" size={18} color="#FFFFFF" />
              )}
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.composer}>
            <TouchableOpacity style={styles.mediaBtn} onPress={handlePickImage} disabled={sending || isRecording}>
              <Ionicons name="image-outline" size={22} color="#93C5FD" />
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.mediaBtn, isRecording && styles.mediaBtnRecording]}
              onPress={handleToggleRecording}
              disabled={sending}
            >
              <Ionicons
                name={isRecording ? 'stop' : 'mic-outline'}
                size={22}
                color={isRecording ? '#FFFFFF' : '#93C5FD'}
              />
            </TouchableOpacity>

            {isRecording ? (
              <View style={styles.recordingBar}>
                <View style={styles.recDot} />
                <Text style={styles.recordingText}>
                  {t('chat.recordingInProgress', 'Enregistrement...')} {formatDurationMs(recordSeconds * 1000)}
                </Text>
              </View>
            ) : (
              <TextInput
                style={styles.input}
                placeholder={t('chat.inputPlaceholder', 'Écrire un message...')}
                placeholderTextColor="#64748B"
                value={inputText}
                onChangeText={handleInputChange}
                multiline
              />
            )}

            <TouchableOpacity
              style={[styles.sendBtn, (sending || isRecording) && { opacity: 0.6 }]}
              onPress={handleSendText}
              disabled={sending || isRecording}
            >
              {sending ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Ionicons name="send" size={18} color="#FFFFFF" />
              )}
            </TouchableOpacity>
          </View>
        )}
      </KeyboardAvoidingView>

      <Modal
        visible={Boolean(expandedImageUrl)}
        transparent
        animationType="fade"
        onRequestClose={() => setExpandedImageUrl(null)}
      >
        <Pressable style={styles.modalOverlay} onPress={() => setExpandedImageUrl(null)}>
          {expandedImageUrl && (
            <Image
              source={{ uri: expandedImageUrl }}
              style={styles.fullscreenImage}
              resizeMode="contain"
            />
          )}
        </Pressable>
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
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: '#0D1B4B',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(59, 130, 246, 0.25)',
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerInfo: {
    flex: 1,
    alignItems: 'center',
    paddingHorizontal: 8,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  headerTitle: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 2,
    gap: 5,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  statusText: {
    color: '#94A3B8',
    fontSize: 12,
    fontWeight: '600',
  },
  typingText: {
    color: '#10B981',
    fontSize: 12,
    fontWeight: '600',
    marginTop: 2,
  },
  recordingStatusText: {
    color: '#F87171',
    fontSize: 12,
    fontWeight: '700',
    marginTop: 2,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  messagesList: {
    padding: 16,
    paddingBottom: 24,
  },
  bubbleRow: {
    marginBottom: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  bubbleRowMine: {
    justifyContent: 'flex-end',
  },
  bubbleRowOther: {
    justifyContent: 'flex-start',
  },
  deleteMsgBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(239, 68, 68, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  bubble: {
    maxWidth: '78%',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 16,
  },
  bubbleMine: {
    backgroundColor: '#2563EB',
    borderBottomRightRadius: 4,
  },
  bubbleOther: {
    backgroundColor: '#0D1B4B',
    borderWidth: 1,
    borderColor: 'rgba(59, 130, 246, 0.25)',
    borderBottomLeftRadius: 4,
  },
  bubbleText: {
    color: '#FFFFFF',
    fontSize: 14,
    lineHeight: 20,
  },
  chatImage: {
    width: 210,
    height: 210,
    borderRadius: 10,
  },
  audioPlayerWrap: {
    minWidth: 190,
  },
  audioControlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 14,
  },
  audioSkipBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  progressTrack: {
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
    marginTop: 8,
    overflow: 'hidden',
  },
  progressFill: {
    height: 4,
    backgroundColor: '#93C5FD',
  },
  audioMetaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  audioDuration: {
    color: '#CBD5E1',
    fontSize: 11,
  },
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    padding: 10,
    backgroundColor: '#0D1B4B',
    borderTopWidth: 1,
    borderTopColor: 'rgba(59, 130, 246, 0.25)',
  },
  draftComposer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    backgroundColor: '#0D1B4B',
    borderTopWidth: 1,
    borderTopColor: 'rgba(59, 130, 246, 0.25)',
  },
  draftTrashBtn: {
    width: 40,
    height: 44,
    borderRadius: 12,
    backgroundColor: 'rgba(239, 68, 68, 0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  draftPlayerBox: {
    flex: 1,
    backgroundColor: '#070E26',
    borderWidth: 1,
    borderColor: 'rgba(59, 130, 246, 0.35)',
    borderRadius: 14,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  mediaBtn: {
    width: 40,
    height: 44,
    borderRadius: 12,
    backgroundColor: 'rgba(59, 130, 246, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  mediaBtnRecording: {
    backgroundColor: '#EF4444',
  },
  recordingBar: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#070E26',
    borderWidth: 1,
    borderColor: '#EF4444',
    borderRadius: 14,
    paddingHorizontal: 14,
    height: 44,
  },
  recDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#EF4444',
  },
  recordingText: {
    color: '#FCA5A5',
    fontSize: 13,
    fontWeight: '700',
  },
  input: {
    flex: 1,
    backgroundColor: '#070E26',
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.25)',
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
    color: '#FFFFFF',
    fontSize: 14,
    maxHeight: 100,
  },
  sendBtn: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: '#3B82F6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.94)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  fullscreenImage: {
    width: '100%',
    height: '100%',
  },
});
