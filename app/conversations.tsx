// app/conversations.tsx
import React, { useCallback, useEffect, useState } from 'react'
import {
  ActivityIndicator,
  FlatList,
  Image,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native'
import { useRouter } from 'expo-router'
import { supabase } from '../src/lib/supabase'
import { connectSocket, getSocket } from '../src/lib/socket'

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL || 'https://backhend-new-relation.onrender.com'

interface ConversationItem {
  id: string
  user1_id: string
  user2_id: string
  other_user_id: string
  other_user_online?: boolean
  updated_at: string
  last_message?: {
    content?: string
    message_type?: 'text' | 'image' | 'audio'
    created_at?: string
  } | null
  other_profile?: {
    id: string
    full_name: string
    avatar_url?: string | null
    is_verified?: boolean
  } | null
}

export default function ConversationsScreen() {
  const router = useRouter()
  const [conversations, setConversations] = useState<ConversationItem[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [onlineIds, setOnlineIds] = useState<Set<string>>(new Set())

  const loadConversations = useCallback(async () => {
    try {
      const { data: sessionData } = await supabase.auth.getSession()
      const token = sessionData?.session?.access_token
      if (!token) {
        setConversations([])
        return
      }

      const res = await fetch(`${BACKEND_URL}/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ action: 'list_conversations' }),
      })

      if (!res.ok) return
      const json = await res.json()
      const rows: ConversationItem[] = json.conversations ?? []

      const otherIds = Array.from(new Set(rows.map((r) => r.other_user_id).filter(Boolean)))
      let profilesMap: Record<string, any> = {}

      if (otherIds.length > 0) {
        const { data: profiles } = await supabase
          .from('profiles')
          .select('id, full_name, avatar_url, is_verified')
          .in('id', otherIds)

        for (const p of profiles ?? []) {
          profilesMap[p.id] = p
        }
      }

      const initialOnline = new Set<string>()
      const enriched = rows.map((r) => {
        if (r.other_user_online) initialOnline.add(r.other_user_id)
        return {
          ...r,
          other_profile: profilesMap[r.other_user_id] ?? null,
        }
      })

      setOnlineIds((prev) => new Set([...prev, ...initialOnline]))
      setConversations(enriched)
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [])

  useEffect(() => {
    let mounted = true
    let cleanup: (() => void) | undefined

    ;(async () => {
      await loadConversations()

      const { data: sessionData } = await supabase.auth.getSession()
      const token = sessionData?.session?.access_token
      if (!token || !mounted) return

      const socket = connectSocket(token)

      const onPresenceList = (payload: { online_user_ids?: string[] }) => {
        if (!Array.isArray(payload?.online_user_ids)) return
        setOnlineIds(new Set(payload.online_user_ids))
      }

      const onPresenceUpdate = (payload: { user_id: string; is_online: boolean }) => {
        setOnlineIds((prev) => {
          const next = new Set(prev)
          if (payload.is_online) next.add(payload.user_id)
          else next.delete(payload.user_id)
          return next
        })
      }

      const onConversationUpdated = (payload: { conversation_id: string; last_message: any }) => {
        setConversations((prev) => {
          const exists = prev.some((c) => c.id === payload.conversation_id)
          if (!exists) {
            loadConversations()
            return prev
          }
          const updated = prev.map((c) =>
            c.id === payload.conversation_id
              ? {
                  ...c,
                  last_message: payload.last_message,
                  updated_at: payload.last_message?.created_at || new Date().toISOString(),
                }
              : c
          )
          return updated.sort(
            (a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime()
          )
        })
      }

      const onNewMessage = (message: any) => {
        onConversationUpdated({
          conversation_id: message.conversation_id,
          last_message: message,
        })
      }

      socket.on('presence:list', onPresenceList)
      socket.on('presence:update', onPresenceUpdate)
      socket.on('conversation:updated', onConversationUpdated)
      socket.on('message:new', onNewMessage)

      cleanup = () => {
        const s = getSocket()
        s?.off('presence:list', onPresenceList)
        s?.off('presence:update', onPresenceUpdate)
        s?.off('conversation:updated', onConversationUpdated)
        s?.off('message:new', onNewMessage)
      }
    })()

    return () => {
      mounted = false
      cleanup?.()
    }
  }, [loadConversations])

  const formatPreview = (item: ConversationItem) => {
    if (!item.last_message) return 'Démarrer la discussion'
    if (item.last_message.message_type === 'image') return 'Photo'
    if (item.last_message.message_type === 'audio') return 'Note vocale'
    return item.last_message.content || ''
  }

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#2563EB" />
      </View>
    )
  }

  return (
    <View style={styles.container}>
      <FlatList
        data={conversations}
        keyExtractor={(item) => item.id}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true)
              loadConversations()
            }}
          />
        }
        ListEmptyComponent={
          <View style={styles.center}>
            <Text style={styles.emptyText}>Aucune conversation pour le moment.</Text>
          </View>
        }
        renderItem={({ item }) => {
          const isOnline = onlineIds.has(item.other_user_id)
          const name = item.other_profile?.full_name || 'Utilisateur'
          const avatar = item.other_profile?.avatar_url

          return (
            <TouchableOpacity
              style={styles.row}
              onPress={() =>
                router.push({
                  pathname: '/chat/[id]',
                  params: {
                    id: item.id,
                    otherUserId: item.other_user_id,
                    otherName: name,
                  },
                })
              }
            >
              <View style={styles.avatarWrap}>
                {avatar ? (
                  <Image source={{ uri: avatar }} style={styles.avatar} />
                ) : (
                  <View style={[styles.avatar, styles.avatarFallback]}>
                    <Text style={styles.avatarInitial}>{name.charAt(0).toUpperCase()}</Text>
                  </View>
                )}
                <View style={[styles.statusDot, isOnline ? styles.online : styles.offline]} />
              </View>

              <View style={styles.content}>
                <View style={styles.topLine}>
                  <Text style={styles.name} numberOfLines={1}>
                    {name}
                  </Text>
                  <Text style={styles.statusText}>{isOnline ? 'En ligne' : 'Hors ligne'}</Text>
                </View>
                <Text style={styles.preview} numberOfLines={1}>
                  {formatPreview(item)}
                </Text>
              </View>
            </TouchableOpacity>
          )
        }}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FFFFFF' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 },
  emptyText: { color: '#6B7280', fontSize: 15 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#E5E7EB',
  },
  avatarWrap: { position: 'relative', marginRight: 12 },
  avatar: { width: 48, height: 48, borderRadius: 24 },
  avatarFallback: { backgroundColor: '#E5E7EB', justifyContent: 'center', alignItems: 'center' },
  avatarInitial: { fontSize: 18, fontWeight: '600', color: '#374151' },
  statusDot: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    width: 13,
    height: 13,
    borderRadius: 7,
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  online: { backgroundColor: '#22C55E' },
  offline: { backgroundColor: '#9CA3AF' },
  content: { flex: 1 },
  topLine: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  name: { fontSize: 16, fontWeight: '600', color: '#111827', flex: 1, marginRight: 8 },
  statusText: { fontSize: 12, color: '#6B7280' },
  preview: { fontSize: 14, color: '#6B7280', marginTop: 2 },
})
