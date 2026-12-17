// app/conversations.tsx (Icône Amis — Liste des conversations temps réel)
import React, { useState, useCallback, useEffect, useRef } from 'react';
import {
  StyleSheet,
  Text,
  View,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  SafeAreaView,
  StatusBar,
  Image,
  RefreshControl,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { useRouter, useFocusEffect } from 'expo-router';
import { io, Socket } from 'socket.io-client';
import { API_BASE_URL } from '../lib/api';

const SESSION_STORAGE_KEY = '@new_relation_user_session';

interface ConversationItem {
  id: string;
  last_message_at: string;
  unread_count: number;
  other_user_id?: string;
  other_user_online?: boolean;
  contact: {
    id: string;
    full_name: string;
    avatar_url: string | null;
    is_verified: boolean;
    is_online: boolean;
  } | null;
  last_message: {
    id: string;
    message_type?: 'text' | 'image' | 'audio';
    type?: 'text' | 'image' | 'audio';
    content: string;
    sender_id: string;
    is_read?: boolean;
    created_at: string;
  } | null;
}

export default function ConversationsScreen() {
  const router = useRouter();
  const socketRef = useRef<Socket | null>(null);

  const [conversations, setConversations] = useState<ConversationItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);

  const loadConversations = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);

    try {
      const stored = await AsyncStorage.getItem(SESSION_STORAGE_KEY);
      if (!stored) {
        router.replace('/');
        return;
      }
      const session = JSON.parse(stored);
      if (!session?.access_token) {
        router.replace('/');
        return;
      }

      const res = await fetch(`${API_BASE_URL}/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ action: 'list_conversations' }),
      });

      const json = await res.json();
      if (res.ok) {
        setConversations(json.conversations ?? []);
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [router]);

  useFocusEffect(
    useCallback(() => {
      loadConversations();
    }, [loadConversations])
  );

  useEffect(() => {
    let active = true;
    const initSocket = async () => {
      const stored = await AsyncStorage.getItem(SESSION_STORAGE_KEY);
      if (!stored || !active) return;
      const session = JSON.parse(stored);
      if (!session?.access_token) return;

      const socket = io(API_BASE_URL, {
        auth: { token: session.access_token },
        transports: ['websocket', 'polling'],
      });
      socketRef.current = socket;

      socket.on('presence:list', (payload: { online_user_ids?: string[] }) => {
        if (!Array.isArray(payload?.online_user_ids)) return;
        const onlineSet = new Set(payload.online_user_ids);
        setConversations((prev) =>
          prev.map((conv) => {
            const targetId = conv.contact?.id || conv.other_user_id;
            if (!targetId) return conv;
            const isOnline = onlineSet.has(targetId);
            return {
              ...conv,
              other_user_online: isOnline,
              contact: conv.contact ? { ...conv.contact, is_online: isOnline } : null,
            };
          })
        );
      });

      socket.on(
        'presence:update',
        (payload: { user_id?: string; is_online?: boolean }) => {
          if (!payload?.user_id) return;
          const isOnline = Boolean(payload.is_online);
          setConversations((prev) =>
            prev.map((conv) => {
              const targetId = conv.contact?.id || conv.other_user_id;
              if (targetId !== payload.user_id) return conv;
              return {
                ...conv,
                other_user_online: isOnline,
                contact: conv.contact ? { ...conv.contact, is_online: isOnline } : null,
              };
            })
          );
        }
      );

      socket.on(
        'conversation:updated',
        (payload: { conversation_id?: string; last_message?: ConversationItem['last_message'] }) => {
          if (!payload?.conversation_id) return;
          setConversations((prev) => {
            const exists = prev.some((c) => c.id === payload.conversation_id);
            if (!exists) {
              loadConversations(true);
              return prev;
            }
            const updated = prev.map((c) =>
              c.id === payload.conversation_id
                ? {
                    ...c,
                    last_message: payload.last_message ?? c.last_message,
                    last_message_at: payload.last_message?.created_at ?? new Date().toISOString(),
                    unread_count: (c.unread_count ?? 0) + 1,
                  }
                : c
            );
            return updated.sort(
              (a, b) =>
                new Date(b.last_message_at).getTime() - new Date(a.last_message_at).getTime()
            );
          });
        }
      );

      socket.on('message:new', (msg: any) => {
        if (!msg?.conversation_id) return;
        setConversations((prev) => {
          const exists = prev.some((c) => c.id === msg.conversation_id);
          if (!exists) {
            loadConversations(true);
            return prev;
          }
          const updated = prev.map((c) =>
            c.id === msg.conversation_id
              ? {
                  ...c,
                  last_message: msg,
                  last_message_at: msg.created_at ?? new Date().toISOString(),
                }
              : c
          );
          return updated.sort(
            (a, b) =>
              new Date(b.last_message_at).getTime() - new Date(a.last_message_at).getTime()
          );
        });
      });

      socket.on('unread_updated', () => {
        loadConversations(true);
      });
    };

    initSocket();
    return () => {
      active = false;
      socketRef.current?.disconnect();
      socketRef.current = null;
    };
  }, [loadConversations]);

  const formatPreview = (item: ConversationItem) => {
    if (!item.last_message) return 'Démarrer la discussion';
    const msgType = item.last_message.message_type || item.last_message.type || 'text';
    if (msgType === 'image') return 'Photo envoyée';
    if (msgType === 'audio') return 'Note vocale';
    return item.last_message.content;
  };

  const renderItem = ({ item }: { item: ConversationItem }) => {
    const contact = item.contact;
    if (!contact) return null;

    const isOnline = Boolean(contact.is_online || item.other_user_online);
    const initials = contact.full_name
      .split(' ')
      .map((p) => p[0])
      .join('')
      .slice(0, 2)
      .toUpperCase();

    return (
      <TouchableOpacity
        style={styles.convCard}
        activeOpacity={0.85}
        onPress={() =>
          router.push({
            pathname: '/chat/[id]',
            params: {
              id: contact.id,
              conversationId: item.id,
              name: contact.full_name,
              verified: contact.is_verified ? '1' : '0',
            },
          })
        }
      >
        <View style={styles.avatarWrap}>
          {contact.avatar_url ? (
            <Image source={{ uri: contact.avatar_url }} style={styles.avatarImg} />
          ) : (
            <Text style={styles.avatarText}>{initials || 'U'}</Text>
          )}
          {isOnline && <View style={styles.onlineDot} />}
        </View>

        <View style={styles.convBody}>
          <View style={styles.nameRow}>
            <Text style={styles.nameText} numberOfLines={1}>
              {contact.full_name}
            </Text>
            {contact.is_verified && (
              <Ionicons
                name="checkmark-circle"
                size={16}
                color="#3B82F6"
                style={{ marginLeft: 5 }}
              />
            )}
          </View>
          <Text style={styles.previewText} numberOfLines={1}>
            {formatPreview(item)}
          </Text>
        </View>

        {item.unread_count > 0 && (
          <View style={styles.unreadBadge}>
            <Text style={styles.unreadText}>
              {item.unread_count > 99 ? '99+' : item.unread_count}
            </Text>
          </View>
        )}
      </TouchableOpacity>
    );
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="light-content" backgroundColor="#070E26" />

      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={22} color="#FFFFFF" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Amis & Conversations</Text>
        <View style={{ width: 38 }} />
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color="#3B82F6" />
        </View>
      ) : (
        <FlatList
          data={conversations}
          keyExtractor={(item) => item.id}
          renderItem={renderItem}
          contentContainerStyle={styles.list}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => loadConversations(true)}
              tintColor="#3B82F6"
            />
          }
          ListEmptyComponent={
            <View style={styles.center}>
              <Ionicons name="chatbubbles-outline" size={44} color="#64748B" />
              <Text style={styles.emptyText}>
                Aucune conversation pour le moment.
              </Text>
            </View>
          }
        />
      )}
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
    paddingHorizontal: 16,
    paddingVertical: 14,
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
  headerTitle: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '800',
  },
  list: {
    padding: 16,
    maxWidth: 720,
    width: '100%',
    alignSelf: 'center',
  },
  convCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#0D1B4B',
    padding: 14,
    borderRadius: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: 'rgba(59, 130, 246, 0.22)',
  },
  avatarWrap: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: 'rgba(59, 130, 246, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
    position: 'relative',
  },
  avatarImg: {
    width: 48,
    height: 48,
    borderRadius: 24,
  },
  avatarText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
  },
  onlineDot: {
    position: 'absolute',
    bottom: 1,
    right: 1,
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: '#10B981',
    borderWidth: 2,
    borderColor: '#0D1B4B',
  },
  convBody: {
    flex: 1,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  nameText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
    flexShrink: 1,
  },
  previewText: {
    color: '#94A3B8',
    fontSize: 13,
    marginTop: 3,
  },
  unreadBadge: {
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#EF4444',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
    marginLeft: 8,
  },
  unreadText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '800',
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 60,
  },
  emptyText: {
    color: '#94A3B8',
    fontSize: 14,
    marginTop: 12,
  },
});
