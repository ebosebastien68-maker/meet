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
import { supabase } from '../../lib/supabase';

const SESSION_STORAGE_KEY = '@new_relation_user_session';

interface ChatMessage {
  id: string;
  conversation_id: string;
  sender_id: string;
  message_type?: 'text' | 'image' | 'audio';
  type?: 'text' | 'image' | 'audio';
  content: string;
  media_url?: string | null;
  media_duration?: number | null;
  is_read?: boolean;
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
  const convIdRef = useRef<string>(params.conversationId || '');

  const [myUserId, setMyUserId] = useState<string>('');
  const [accessToken, setAccessToken] = useState<string>('');
  const [conversationId, setConversationId] = useState<string>(params.conversationId || '');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputText, setInputText] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(true);
  const [uploading, setUploading] = useState<boolean>(false);
  const [otherTyping, setOtherTyping] = useState<boolean>(false);
  const [otherOnline, setOtherOnline] = useState<boolean>(false);
  const [isRecording, setIsRecording] = useState<boolean>(false);
  const [recordingSeconds, setRecordingSeconds] = useState<number>(0);
  const [playingId, setPlayingId] = useState<string | null>(null);

  useEffect(() => {
    convIdRef.current = conversationId;
  }, [conversationId]);

  useEffect(() => {
    let interval: ReturnType<typeof setInterval> | null = null;
    if (isRecording) {
      interval = setInterval(() => {
        setRecordingSeconds((s) => s + 1);
      }, 1000);
    } else {
      setRecordingSeconds(0);
    }
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [isRecording]);

  const sendToBackend = useCallback(
    async (
      token: string,
      activeConvId: string,
      payload: {
        message_type: 'text' | 'image' | 'audio';
        content?: string;
        media_url?: string;
        media_duration?: number;
      }
    ) => {
      const res = await fetch(`${API_BASE_URL}/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          action: 'send_message',
          conversation_id: activeConvId,
          ...payload,
        }),
      });
      const json = await res.json();
      if (res.ok && json.message) {
        setMessages((prev) => {
          if (prev.some((m) => m.id === json.message.id)) return prev;
          return [...prev, json.message];
        });
      } else {
        Alert.alert('Erreur', json.error || "Impossible d'envoyer le message.");
      }
    },
    []
  );

  const setupChat = useCallback(async () => {
    try {
      const stored = await AsyncStorage.getItem(SESSION_STORAGE_KEY);
      if (!stored) {
        router.replace('/');
        return;
      }

      const session = JSON.parse(stored);
      const token = session?.access_token;
      const uid = session?.user?.id;
      if (!token || !uid) {
        router.replace('/');
        return;
      }

      setMyUserId(uid);
      setAccessToken(token);

      let activeConvId = params.conversationId || '';
      if (!activeConvId) {
        const convRes = await fetch(`${API_BASE_URL}/chat`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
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
      convIdRef.current = activeConvId;

      const msgRes = await fetch(`${API_BASE_URL}/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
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
        auth: { token },
        transports: ['websocket', 'polling'],
      });
      socketRef.current = socket;

      socket.on('connect', () => {
        socket.emit('conversation:join', activeConvId);
      });

      socket.on('message:new', (msg: ChatMessage) => {
        if (msg.conversation_id !== activeConvId) return;
        setMessages((prev) => {
          if (prev.some((m) => m.id === msg.id)) return prev;
          return [...prev, msg];
        });
      });

      socket.on('presence:list', (payload: { online_user_ids?: string[] }) => {
        if (Array.isArray(payload?.online_user_ids)) {
          setOtherOnline(payload.online_user_ids.includes(targetUserId));
        }
      });

      socket.on(
        'presence:update',
        (payload: { user_id?: string; is_online?: boolean }) => {
          if (payload?.user_id === targetUserId) {
            setOtherOnline(Boolean(payload.is_online));
          }
        }
      );

      socket.on(
        'typing',
        (payload: { conversation_id?: string; user_id?: string; is_typing?: boolean }) => {
          if (payload?.conversation_id === activeConvId && payload?.user_id !== uid) {
            setOtherTyping(Boolean(payload.is_typing));
          }
        }
      );
    } finally {
      setLoading(false);
    }
  }, [params.conversationId, router, targetUserId]);

  useEffect(() => {
    setupChat();
    return () => {
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
      if (convIdRef.current) {
        socketRef.current?.emit('conversation:leave', convIdRef.current);
      }
      socketRef.current?.disconnect();
      socketRef.current = null;
      soundRef.current?.unloadAsync().catch(() => {});
      recordingRef.current?.stopAndUnloadAsync().catch(() => {});
    };
  }, [setupChat]);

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
    if (!trimmed || !conversationId || !accessToken) return;

    setInputText('');
    socketRef.current?.emit('typing', { conversation_id: conversationId, is_typing: false });
    await sendToBackend(accessToken, conversationId, {
      message_type: 'text',
      content: trimmed,
    });
  };

  const uploadMediaToStorage = async (
    uri: string,
    ext: string,
    mimeType: string
  ): Promise<string | null> => {
    const response = await fetch(uri);
    const blob = await response.blob();
    const filePath = `${conversationId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;

    const { error } = await supabase.storage
      .from('chat-media')
      .upload(filePath, blob, { contentType: mimeType, upsert: false });

    if (error) {
      Alert.alert('Erreur upload', error.message);
      return null;
    }

    const { data } = supabase.storage.from('chat-media').getPublicUrl(filePath);
    return data.publicUrl;
  };

  const handlePickImage = async () => {
    if (!conversationId || !accessToken || uploading) return;

    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Permission requise', "Autorisez l'accès aux photos pour envoyer une image.");
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      quality: 0.75,
    });

    if (result.canceled || !result.assets?.[0]?.uri) return;

    setUploading(true);
    try {
      const asset = result.assets[0];
      const ext = asset.uri.split('.').pop()?.toLowerCase() || 'jpg';
      const mimeType = asset.mimeType || (ext === 'png' ? 'image/png' : 'image/jpeg');
      const publicUrl = await uploadMediaToStorage(asset.uri, ext, mimeType);
      if (publicUrl) {
        await sendToBackend(accessToken, conversationId, {
          message_type: 'image',
          content: 'Image',
          media_url: publicUrl,
        });
      }
    } finally {
      setUploading(false);
    }
  };

  const startRecording = async () => {
    if (!conversationId || !accessToken || uploading) return;
    try {
      const perm = await Audio.requestPermissionsAsync();
      if (!perm.granted) {
        Alert.alert('Permission requise', "Autorisez le micro pour envoyer une note vocale.");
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
    } catch {
      Alert.alert('Erreur', "Impossible de démarrer l'enregistrement.");
    }
  };

  const stopAndSendRecording = async () => {
    const recording = recordingRef.current;
    if (!recording || !conversationId || !accessToken) return;

    const durationSec = Math.max(1, recordingSeconds);
    setIsRecording(false);
    recordingRef.current = null;
    setUploading(true);

    try {
      await recording.stopAndUnloadAsync();
      const uri = recording.getURI();
      if (!uri) return;

      const publicUrl = await uploadMediaToStorage(uri, 'm4a', 'audio/mp4');
      if (publicUrl) {
        await sendToBackend(accessToken, conversationId, {
          message_type: 'audio',
          content: 'Note vocale',
          media_url: publicUrl,
          media_duration: durationSec,
        });
      }
    } catch {
      Alert.alert('Erreur', "Impossible d'envoyer la note vocale.");
    } finally {
      setUploading(false);
    }
  };

  const handleToggleAudio = async (item: ChatMessage) => {
    if (!item.media_url) return;

    if (playingId === item.id) {
      await soundRef.current?.stopAsync();
      await soundRef.current?.unloadAsync();
      soundRef.current = null;
      setPlayingId(null);
      return;
    }

    try {
      if (soundRef.current) {
        await soundRef.current.unloadAsync();
        soundRef.current = null;
      }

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
      Alert.alert('Erreur', 'Impossible de lire cette note vocale.');
    }
  };

  const formatDuration = (sec?: number | null) => {
    const total = sec ?? 0;
    const m = Math.floor(total / 60);
    const s = total % 60;
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  const renderMessage = ({ item }: { item: ChatMessage }) => {
    const isMine = item.sender_id === myUserId;
    const msgType = item.message_type || item.type || 'text';

    return (
      <View style={[styles.bubbleRow, isMine ? styles.bubbleRowMine : styles.bubbleRowOther]}>
        <View style={[styles.bubble, isMine ? styles.bubbleMine : styles.bubbleOther]}>
          {msgType === 'image' && item.media_url ? (
            <Image source={{ uri: item.media_url }} style={styles.messageImage} resizeMode="cover" />
          ) : msgType === 'audio' && item.media_url ? (
            <TouchableOpacity
              style={styles.audioRow}
              onPress={() => handleToggleAudio(item)}
              activeOpacity={0.8}
            >
              <Ionicons
                name={playingId === item.id ? 'pause-circle' : 'play-circle'}
                size={30}
                color="#FFFFFF"
              />
              <View style={styles.audioBar} />
              <Text style={styles.audioDuration}>{formatDuration(item.media_duration)}</Text>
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
                  { backgroundColor: otherOnline ? '#10B981' : '#64748B' },
                ]}
              />
              <Text style={styles.statusText}>
                {otherOnline ? 'En ligne' : 'Hors ligne'}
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
          <TouchableOpacity
            style={styles.iconBtn}
            onPress={handlePickImage}
            disabled={uploading || isRecording}
          >
            <Ionicons name="image-outline" size={22} color="#93C5FD" />
          </TouchableOpacity>

          {isRecording ? (
            <View style={styles.recordingBox}>
              <View style={styles.recordingDot} />
              <Text style={styles.recordingText}>
                Enregistrement... {formatDuration(recordingSeconds)}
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

          {uploading ? (
            <View style={styles.sendBtn}>
              <ActivityIndicator size="small" color="#FFFFFF" />
            </View>
          ) : inputText.trim().length > 0 ? (
            <TouchableOpacity style={styles.sendBtn} onPress={handleSendText}>
              <Ionicons name="send" size={18} color="#FFFFFF" />
            </TouchableOpacity>
          ) : isRecording ? (
            <TouchableOpacity
              style={[styles.sendBtn, { backgroundColor: '#EF4444' }]}
              onPress={stopAndSendRecording}
            >
              <Ionicons name="stop" size={18} color="#FFFFFF" />
            </TouchableOpacity>
          ) : (
            <TouchableOpacity style={styles.sendBtn} onPress={startRecording}>
              <Ionicons name="mic" size={20} color="#FFFFFF" />
            </TouchableOpacity>
          )}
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
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  statusText: {
    color: '#94A3B8',
    fontSize: 11,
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
    paddingHorizontal: 14,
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
  messageImage: {
    width: 220,
    height: 220,
    borderRadius: 12,
  },
  audioRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minWidth: 170,
  },
  audioBar: {
    flex: 1,
    height: 3,
    borderRadius: 2,
    backgroundColor: 'rgba(255, 255, 255, 0.45)',
  },
  audioDuration: {
    color: '#E2E8F0',
    fontSize: 12,
    fontWeight: '600',
  },
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    padding: 12,
    backgroundColor: '#0D1B4B',
    borderTopWidth: 1,
    borderTopColor: 'rgba(59, 130, 246, 0.25)',
  },
  iconBtn: {
    width: 40,
    height: 44,
    borderRadius: 12,
    backgroundColor: 'rgba(59, 130, 246, 0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  recordingBox: {
    flex: 1,
    height: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    borderRadius: 14,
    backgroundColor: 'rgba(239, 68, 68, 0.15)',
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.4)',
  },
  recordingDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#EF4444',
  },
  recordingText: {
    color: '#FCA5A5',
    fontSize: 13,
    fontWeight: '600',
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
