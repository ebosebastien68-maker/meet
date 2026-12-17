// app/chat/[id].tsx (Messagerie temps réel Socket.io)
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
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { io, Socket } from 'socket.io-client';
import { API_BASE_URL } from '../../lib/api';

const SESSION_STORAGE_KEY = '@new_relation_user_session';

interface ChatMessage {
  id: string;
  conversation_id: string;
  sender_id: string;
  type: 'text' | 'image' | 'audio';
  content: string;
  media_duration: number | null;
  is_read: boolean;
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

  const [myUserId, setMyUserId] = useState<string>('');
  const [conversationId, setConversationId] = useState<string>(params.conversationId || '');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputText, setInputText] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(true);
  const [otherTyping, setOtherTyping] = useState<boolean>(false);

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
            target_user_id: targetUserId,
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
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          action: 'list_messages',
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
        socket.emit('join_conversation', activeConvId);
        socket.emit('mark_read', { conversation_id: activeConvId });
      });

      socket.on('receive_message', (msg: ChatMessage) => {
        if (msg.conversation_id !== activeConvId) return;
        setMessages((prev) => {
          if (prev.some((m) => m.id === msg.id)) return prev;
          return [...prev, msg];
        });
        if (msg.sender_id !== uid) {
          socket.emit('mark_read', { conversation_id: activeConvId });
        }
      });

      socket.on('user_typing', (payload: { conversation_id: string; user_id: string; typing: boolean }) => {
        if (payload.conversation_id === activeConvId && payload.user_id !== uid) {
          setOtherTyping(Boolean(payload.typing));
        }
      });

      socket.on('messages_read', (payload: { conversation_id: string; reader_id: string }) => {
        if (payload.conversation_id === activeConvId && payload.reader_id !== uid) {
          setMessages((prev) => prev.map((m) => (m.sender_id === uid ? { ...m, is_read: true } : m)));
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
      if (conversationId) {
        socketRef.current?.emit('leave_conversation', conversationId);
      }
      socketRef.current?.disconnect();
      socketRef.current = null;
    };
  }, [setupChat]);

  const handleInputChange = (val: string) => {
    setInputText(val);
    if (!socketRef.current || !conversationId) return;

    socketRef.current.emit('typing_start', { conversation_id: conversationId });

    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = setTimeout(() => {
      socketRef.current?.emit('typing_stop', { conversation_id: conversationId });
    }, 1500);
  };

  const handleSend = () => {
    const trimmed = inputText.trim();
    if (!trimmed || !conversationId || !socketRef.current) return;

    socketRef.current.emit('send_message', {
      conversation_id: conversationId,
      type: 'text',
      content: trimmed,
    });
    socketRef.current.emit('typing_stop', { conversation_id: conversationId });
    setInputText('');
  };

  const renderMessage = ({ item }: { item: ChatMessage }) => {
    const isMine = item.sender_id === myUserId;
    return (
      <View style={[styles.bubbleRow, isMine ? styles.bubbleRowMine : styles.bubbleRowOther]}>
        <View style={[styles.bubble, isMine ? styles.bubbleMine : styles.bubbleOther]}>
          <Text style={styles.bubbleText}>{item.content}</Text>
          {isMine && (
            <View style={styles.readRow}>
              <Ionicons
                name={item.is_read ? 'checkmark-done' : 'checkmark'}
                size={14}
                color={item.is_read ? '#60A5FA' : '#CBD5E1'}
              />
            </View>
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
          {otherTyping && <Text style={styles.typingText}>En train d’écrire...</Text>}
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
          <TextInput
            style={styles.input}
            placeholder="Écrire un message..."
            placeholderTextColor="#64748B"
            value={inputText}
            onChangeText={handleInputChange}
            multiline
          />
          <TouchableOpacity style={styles.sendBtn} onPress={handleSend}>
            <Ionicons name="send" size={18} color="#FFFFFF" />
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
  readRow: {
    alignItems: 'flex-end',
    marginTop: 2,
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
