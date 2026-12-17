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
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { io, Socket } from 'socket.io-client';
import * as ImagePicker from 'expo-image-picker';
import { Audio } from 'expo-av';
import { API_BASE_URL } from '../../lib/api';

const SESSION_STORAGE_KEY = '@new_relation_user_session';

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
  const router = useRouter();
  const params = useLocalSearchParams<{
    id: string;
    conversationId?: string;
    name?: string;
    verified?: string;
  }>();

  const targetUserId = String(params.id ?? '');
  const contactName = String(params.name ?? 'Discussion');
  const isVerified = params.verified === '1';

  const socketRef = useRef<Socket | null>(null);
  const flatListRef = useRef<FlatList<ChatMessage> | null>(null);
  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const recordingRef = useRef<Audio.Recording | null>(null);
  const soundRef = useRef<Audio.Sound | null>(null);
  const recordTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const [token, setToken] = useState<string>('');
  const [myUserId, setMyUserId] = useState<string>('');
  const [conversationId, setConversationId] = useState<string>(params.conversationId || '');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputText, setInputText] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(true);
  const [sending, setSending] = useState<boolean>(false);
  const [isOtherOnline, setIsOtherOnline] = useState<boolean>(false);
  const [otherTyping, setOtherTyping] = useState<boolean>(false);

  const [isRecording, setIsRecording] = useState<boolean>(false);
  const [recordSeconds, setRecordSeconds] = useState<number>(0);
  const [playingId, setPlayingId] = useState<string | null>(null);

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

      socket.on('typing', (payload: { conversation_id?: string; user_id?: string; is_typing?: boolean }) => {
        if (payload?.conversation_id === activeConvId && payload?.user_id !== uid) {
          setOtherTyping(Boolean(payload.is_typing));
        }
      });
    } finally {
      setLoading(false);
    }
  }, [params.conversationId, router, targetUserId]);

  useEffect(() => {
    setupChat();
    return () => {
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
      if (recordTimerRef.current) clearInterval(recordTimerRef.current);
      if (soundRef.current) {
        soundRef.current.unloadAsync().catch(() => {});
      }
      if (conversationId) {
        socketRef.current?.emit('conversation:leave', conversationId);
      }
      socketRef.current?.disconnect();
      socketRef.current = null;
    };
  }, [setupChat]);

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
        headers: {
          'Content-Type': mimeType,
        },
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
      Alert.alert('Permission requise', 'Autorisez l’accès à vos photos pour envoyer une image.');
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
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
        content: 'Image',
        media_path: uploaded.path,
        media_url: uploaded.public_url,
      });
    } else {
      setSending(false);
      Alert.alert('Erreur', 'Impossible d’envoyer l’image.');
    }
  };

  const handleToggleRecording = async () => {
    if (isRecording) {
      try {
        setIsRecording(false);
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
          setSending(true);
          const uploaded = await uploadMediaViaSignedUrl(uri, 'audio/m4a', 'm4a');
          if (uploaded) {
            await sendMessageToApi({
              message_type: 'audio',
              content: 'Note vocale',
              media_path: uploaded.path,
              media_url: uploaded.public_url,
              media_duration: duration,
            });
          } else {
            setSending(false);
            Alert.alert('Erreur', 'Impossible d’envoyer la note vocale.');
          }
        }
      } catch {
        setIsRecording(false);
        setRecordSeconds(0);
        setSending(false);
      }
      return;
    }

    try {
      const perm = await Audio.requestPermissionsAsync();
      if (!perm.granted) {
        Alert.alert('Permission requise', 'Autorisez le micro pour enregistrer une note vocale.');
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
      setIsRecording(true);
      setRecordSeconds(0);

      recordTimerRef.current = setInterval(() => {
        setRecordSeconds((s) => s + 1);
      }, 1000);
    } catch {
      Alert.alert('Erreur', 'Impossible de démarrer l’enregistrement.');
    }
  };

  const handlePlayAudio = async (item: ChatMessage) => {
    if (!item.media_url) return;
    try {
      if (playingId === item.id && soundRef.current) {
        await soundRef.current.stopAsync();
        await soundRef.current.unloadAsync();
        soundRef.current = null;
        setPlayingId(null);
        return;
      }

      if (soundRef.current) {
        await soundRef.current.stopAsync();
        await soundRef.current.unloadAsync();
        soundRef.current = null;
      }

      await Audio.setAudioModeAsync({
        allowsRecordingIOS: false,
        playsInSilentModeIOS: true,
      });

      const { sound } = await Audio.Sound.createAsync(
        { uri: item.media_url },
        { shouldPlay: true }
      );
      soundRef.current = sound;
      setPlayingId(item.id);

      sound.setOnPlaybackStatusUpdate((status) => {
        if (status.isLoaded && status.didJustFinish) {
          setPlayingId(null);
          sound.unloadAsync().catch(() => {});
          soundRef.current = null;
        }
      });
    } catch {
      setPlayingId(null);
    }
  };

  const formatDuration = (sec: number | null) => {
    const total = Math.max(0, Math.round(sec ?? 0));
    const m = Math.floor(total / 60);
    const s = total % 60;
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  const renderMessage = ({ item }: { item: ChatMessage }) => {
    const isMine = item.sender_id === myUserId;
    const isAudioPlaying = playingId === item.id;

    return (
      <View style={[styles.bubbleRow, isMine ? styles.bubbleRowMine : styles.bubbleRowOther]}>
        <View style={[styles.bubble, isMine ? styles.bubbleMine : styles.bubbleOther]}>
          {item.message_type === 'image' && item.media_url ? (
            <Image source={{ uri: item.media_url }} style={styles.chatImage} resizeMode="cover" />
          ) : item.message_type === 'audio' && item.media_url ? (
            <TouchableOpacity style={styles.audioRow} onPress={() => handlePlayAudio(item)}>
              <Ionicons
                name={isAudioPlaying ? 'stop-circle' : 'play-circle'}
                size={28}
                color="#FFFFFF"
              />
              <View style={styles.audioMeta}>
                <Text style={styles.audioTitle}>Note vocale</Text>
                <Text style={styles.audioDuration}>{formatDuration(item.media_duration)}</Text>
              </View>
            </TouchableOpacity>
          ) : (
            <Text style={styles.bubbleText}>{item.content}</Text>
          )}
        </View>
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
          {otherTyping ? (
            <Text style={styles.typingText}>En train d’écrire...</Text>
          ) : (
            <View style={styles.statusRow}>
              <View
                style={[
                  styles.statusDot,
                  { backgroundColor: isOtherOnline ? '#10B981' : '#64748B' },
                ]}
              />
              <Text style={styles.statusText}>
                {isOtherOnline ? 'En ligne' : 'Hors ligne'}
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
                Enregistrement... {formatDuration(recordSeconds)}
              </Text>
            </View>
          ) : (
            <TextInput
              style={styles.input}
              placeholder="Écrire un message..."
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
      </KeyboardAvoidingView>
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
  },
  bubbleRowMine: {
    justifyContent: 'flex-end',
  },
  bubbleRowOther: {
    justifyContent: 'flex-start',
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
  audioRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minWidth: 140,
  },
  audioMeta: {
    flexDirection: 'column',
  },
  audioTitle: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  audioDuration: {
    color: '#CBD5E1',
    fontSize: 11,
    marginTop: 1,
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
});
