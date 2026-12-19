// =====================================================
// ÉCRAN NOTIFICATIONS — app/notifications.tsx
// =====================================================

import React, { useCallback, useEffect, useState } from 'react'
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { useRouter } from 'expo-router'

const API_BASE_URL = 'https://backhend-new-relation.onrender.com'
const SESSION_KEY = '@new_relation_user_session'

type NotificationCategory =
  | 'system'
  | 'message'
  | 'profile_comment'
  | 'profile_comment_reply'
  | 'profile_star'

interface NotificationItem {
  id: string
  recipient_id: string | null
  recipient_language: string | null
  category: NotificationCategory
  actor_id: string | null
  actor_full_name: string | null
  title: string
  body: string | null
  reference_id: string | null
  is_read: boolean
  created_at: string
}

export default function NotificationsScreen() {
  const router = useRouter()
  const [notifications, setNotifications] = useState<NotificationItem[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [markingAll, setMarkingAll] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const getToken = useCallback(async (): Promise<string | null> => {
    try {
      const raw = await AsyncStorage.getItem(SESSION_KEY)
      if (!raw) return null
      const parsed = JSON.parse(raw)
      return parsed?.access_token || parsed?.token || null
    } catch {
      return null
    }
  }, [])

  const fetchNotifications = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) setRefreshing(true)
      else setLoading(true)
      setError(null)

      try {
        const token = await getToken()
        if (!token) {
          setError('Session expirée. Veuillez vous reconnecter.')
          setNotifications([])
          return
        }

        const res = await fetch(`${API_BASE_URL}/notifications`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ action: 'list', limit: 50 }),
        })

        const json = await res.json()
        if (!res.ok) {
          throw new Error(json?.error || 'Impossible de charger les notifications.')
        }

        setNotifications(Array.isArray(json.notifications) ? json.notifications : [])
      } catch (err: any) {
        setError(err?.message || 'Erreur réseau.')
      } finally {
        setLoading(false)
        setRefreshing(false)
      }
    },
    [getToken]
  )

  useEffect(() => {
    fetchNotifications()
  }, [fetchNotifications])

  const markAsReadAndOpen = useCallback(
    async (item: NotificationItem) => {
      const token = await getToken()
      if (!token) return

      setNotifications((prev) => prev.filter((n) => n.id !== item.id))

      try {
        await fetch(`${API_BASE_URL}/notifications`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            action: 'mark_read',
            notification_id: item.id,
          }),
        })
      } catch {
        // Silencieux si la requête échoue après suppression optimiste
      }

      if (item.category === 'message' && item.reference_id) {
        router.push(`/chat/${item.reference_id}`)
      }
    },
    [getToken, router]
  )

  const markAllRead = useCallback(async () => {
    if (notifications.length === 0 || markingAll) return
    const token = await getToken()
    if (!token) return

    setMarkingAll(true)
    try {
      const res = await fetch(`${API_BASE_URL}/notifications`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ action: 'mark_all_read' }),
      })

      if (res.ok) {
        setNotifications([])
      }
    } finally {
      setMarkingAll(false)
    }
  }, [getToken, markingAll, notifications.length])

  const getBadgeLabel = (category: NotificationCategory) => {
    switch (category) {
      case 'system':
        return 'Système'
      case 'message':
        return 'Message'
      case 'profile_comment':
        return 'Commentaire'
      case 'profile_comment_reply':
        return 'Réponse'
      case 'profile_star':
        return 'Étoile'
      default:
        return 'Notification'
    }
  }

  const formatDate = (iso: string) => {
    try {
      const date = new Date(iso)
      return date.toLocaleString('fr-FR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    } catch {
      return ''
    }
  }

  const renderItem = ({ item }: { item: NotificationItem }) => (
    <TouchableOpacity
      style={styles.card}
      activeOpacity={0.8}
      onPress={() => markAsReadAndOpen(item)}
    >
      <View style={styles.cardHeader}>
        <Text style={styles.badge}>{getBadgeLabel(item.category)}</Text>
        <Text style={styles.date}>{formatDate(item.created_at)}</Text>
      </View>

      <Text style={styles.title}>{item.title}</Text>

      {item.body ? <Text style={styles.body}>{item.body}</Text> : null}

      <Text style={styles.hint}>Appuyer pour marquer comme lue</Text>
    </TouchableOpacity>
  )

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Text style={styles.backText}>← Retour</Text>
        </TouchableOpacity>

        <Text style={styles.headerTitle}>Notifications</Text>

        <TouchableOpacity
          onPress={markAllRead}
          disabled={notifications.length === 0 || markingAll}
          style={[
            styles.markAllBtn,
            (notifications.length === 0 || markingAll) && styles.disabledBtn,
          ]}
        >
          <Text style={styles.markAllText}>
            {markingAll ? '...' : 'Tout lire'}
          </Text>
        </TouchableOpacity>
      </View>

      {error ? <Text style={styles.errorText}>{error}</Text> : null}

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color="#2563EB" />
        </View>
      ) : (
        <FlatList
          data={notifications}
          keyExtractor={(item) => item.id}
          renderItem={renderItem}
          contentContainerStyle={
            notifications.length === 0 ? styles.emptyContainer : styles.listContent
          }
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => fetchNotifications(true)}
            />
          }
          ListEmptyComponent={
            <View style={styles.center}>
              <Text style={styles.emptyTitle}>Aucune notification non lue</Text>
              <Text style={styles.emptySubtitle}>
                Les nouvelles notifications apparaîtront ici.
              </Text>
            </View>
          }
        />
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 52,
    paddingBottom: 14,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  backBtn: {
    paddingVertical: 4,
    paddingRight: 8,
  },
  backText: {
    color: '#2563EB',
    fontSize: 15,
    fontWeight: '600',
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#0F172A',
  },
  markAllBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: '#EFF6FF',
  },
  disabledBtn: {
    opacity: 0.4,
  },
  markAllText: {
    color: '#2563EB',
    fontSize: 13,
    fontWeight: '600',
  },
  errorText: {
    color: '#DC2626',
    backgroundColor: '#FEF2F2',
    paddingHorizontal: 16,
    paddingVertical: 10,
    fontSize: 14,
  },
  listContent: {
    padding: 16,
    gap: 12,
  },
  emptyContainer: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 12,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  badge: {
    fontSize: 12,
    fontWeight: '700',
    color: '#1D4ED8',
    backgroundColor: '#DBEAFE',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
    overflow: 'hidden',
  },
  date: {
    fontSize: 12,
    color: '#64748B',
  },
  title: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0F172A',
    marginBottom: 4,
  },
  body: {
    fontSize: 14,
    color: '#334155',
    lineHeight: 20,
    marginBottom: 8,
  },
  hint: {
    fontSize: 12,
    color: '#94A3B8',
  },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#1E293B',
    marginBottom: 4,
  },
  emptySubtitle: {
    fontSize: 14,
    color: '#64748B',
    textAlign: 'center',
  },
})
