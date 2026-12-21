// app/notifications.tsx
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  SafeAreaView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { API_BASE_URL } from '../lib/api';
import {
  getWebPushStatus,
  registerWebPush,
  unregisterWebPush,
  WebPushStatus,
} from '../lib/webPush';

const SESSION_STORAGE_KEY = '@new_relation_user_session';

type NotificationCategory =
  | 'system'
  | 'message'
  | 'profile_comment'
  | 'profile_comment_reply'
  | 'profile_star'
  | 'announcement_like'
  | 'announcement_comment'
  | 'announcement_reply';

interface NotificationItem {
  id: string;
  recipient_id: string | null;
  recipient_language: string | null;
  category: NotificationCategory;
  actor_id: string | null;
  actor_full_name: string | null;
  title: string;
  body: string | null;
  reference_id: string | null;
  is_read: boolean;
  created_at: string;
}

const CATEGORY_CONFIG: Record<
  NotificationCategory,
  { label: string; icon: keyof typeof Ionicons.glyphMap; color: string; bg: string }
> = {
  system: {
    label: 'Système',
    icon: 'information-circle',
    color: '#F59E0B',
    bg: 'rgba(245, 158, 11, 0.15)',
  },
  message: {
    label: 'Message',
    icon: 'chatbubble-ellipses',
    color: '#3B82F6',
    bg: 'rgba(59, 130, 246, 0.15)',
  },
  profile_comment: {
    label: 'Commentaire',
    icon: 'chatbubble',
    color: '#10B981',
    bg: 'rgba(16, 185, 129, 0.15)',
  },
  profile_comment_reply: {
    label: 'Réponse',
    icon: 'return-down-forward',
    color: '#A78BFA',
    bg: 'rgba(167, 139, 250, 0.15)',
  },
  profile_star: {
    label: 'Étoile',
    icon: 'star',
    color: '#FBBF24',
    bg: 'rgba(251, 191, 36, 0.15)',
  },
  announcement_like: {
    label: 'Like annonce',
    icon: 'heart',
    color: '#EF4444',
    bg: 'rgba(239, 68, 68, 0.15)',
  },
  announcement_comment: {
    label: 'Commentaire annonce',
    icon: 'megaphone',
    color: '#F59E0B',
    bg: 'rgba(245, 158, 11, 0.15)',
  },
  announcement_reply: {
    label: 'Réponse annonce',
    icon: 'return-down-forward',
    color: '#A78BFA',
    bg: 'rgba(167, 139, 250, 0.15)',
  },
};

const FALLBACK_CONFIG = {
  label: 'Notification',
  icon: 'notifications' as keyof typeof Ionicons.glyphMap,
  color: '#94A3B8',
  bg: 'rgba(148, 163, 184, 0.15)',
};

function formatRelative(iso: string): string {
  const time = new Date(iso).getTime();
  if (!Number.isFinite(time)) return '';
  const minutes = Math.floor((Date.now() - time) / 60000);
  if (minutes < 1) return 'À l’instant';
  if (minutes < 60) return `Il y a ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `Il y a ${hours} h`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `Il y a ${days} j`;
  return new Date(iso).toLocaleDateString('fr-FR', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export default function NotificationsScreen() {
  const router = useRouter();

  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [markingAll, setMarkingAll] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [sessionMissing, setSessionMissing] = useState<boolean>(false);

  // Notifications push (navigateur)
  const [pushStatus, setPushStatus] = useState<WebPushStatus>('unsupported');
  const [pushBusy, setPushBusy] = useState<boolean>(false);
  const [pushMessage, setPushMessage] = useState<string | null>(null);

  const getToken = useCallback(async (): Promise<string | null> => {
    try {
      const raw = await AsyncStorage.getItem(SESSION_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed?.access_token || null;
    } catch {
      return null;
    }
  }, []);

  const callNotificationsApi = useCallback(async (body: Record<string, any>, token: string) => {
    const res = await fetch(`${API_BASE_URL}/notifications`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(body),
    });
    const json: any = await res.json().catch(() => ({}));
    return { ok: res.ok, json };
  }, []);

  const fetchNotifications = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      setError(null);

      try {
        const token = await getToken();
        if (!token) {
          setSessionMissing(true);
          setNotifications([]);
          return;
        }
        setSessionMissing(false);

        const { ok, json } = await callNotificationsApi({ action: 'list', limit: 50 }, token);
        if (!ok) {
          throw new Error(json?.error || 'Impossible de charger les notifications.');
        }

        setNotifications(Array.isArray(json.notifications) ? json.notifications : []);
      } catch (err: any) {
        setError(err?.message || 'Impossible de contacter le serveur.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [getToken, callNotificationsApi]
  );

  useEffect(() => {
    fetchNotifications();
  }, [fetchNotifications]);

  const markAsReadAndOpen = useCallback(
    async (item: NotificationItem) => {
      const token = await getToken();
      if (!token) return;

      // Suppression optimiste : la notification lue disparaît de la liste
      setNotifications((prev) => prev.filter((n) => n.id !== item.id));

      callNotificationsApi({ action: 'mark_read', notification_id: item.id }, token).catch(
        () => {}
      );

      if (item.category === 'message') {
        if (item.actor_id) {
          router.push({
            pathname: '/chat/[id]',
            params: {
              id: item.actor_id,
              conversationId: item.reference_id ?? '',
              name: item.actor_full_name ?? 'Conversation',
              verified: '0',
            },
          });
        } else if (item.reference_id) {
          router.push(`/chat/${item.reference_id}` as any);
        }
        return;
      }

      // Étoiles et commentaires reçus : visibles sur « Mon profil »
      if (
        item.category === 'profile_comment' ||
        item.category === 'profile_comment_reply' ||
        item.category === 'profile_star'
      ) {
        router.push('/profile');
        return;
      }

      // Annonces : retour au fil principal (les annonces sont affichées dans l'intervalle des profils)
      if (
        item.category === 'announcement_like' ||
        item.category === 'announcement_comment' ||
        item.category === 'announcement_reply'
      ) {
        router.replace('/');
      }
    },
    [getToken, callNotificationsApi, router]
  );

  const markAllRead = useCallback(async () => {
    if (notifications.length === 0 || markingAll) return;
    const token = await getToken();
    if (!token) return;

    setMarkingAll(true);
    try {
      const { ok } = await callNotificationsApi({ action: 'mark_all_read' }, token);
      if (ok) setNotifications([]);
    } catch {
      // Ignorer
    } finally {
      setMarkingAll(false);
    }
  }, [getToken, callNotificationsApi, markingAll, notifications.length]);

  useEffect(() => {
    getWebPushStatus()
      .then(setPushStatus)
      .catch(() => {});
  }, []);

  const handleEnablePush = async () => {
    setPushBusy(true);
    setPushMessage(null);
    try {
      const ok = await registerWebPush();
      if (!ok) {
        setPushMessage(
          'Impossible d’activer les notifications. Vérifiez que vous les avez autorisées dans votre navigateur.'
        );
      }
    } finally {
      setPushStatus(await getWebPushStatus().catch(() => 'available' as WebPushStatus));
      setPushBusy(false);
    }
  };

  const handleDisablePush = async () => {
    setPushBusy(true);
    setPushMessage(null);
    try {
      await unregisterWebPush();
    } finally {
      setPushStatus(await getWebPushStatus().catch(() => 'available' as WebPushStatus));
      setPushBusy(false);
    }
  };

  const goHome = () => router.replace('/');

  const renderItem = ({ item }: { item: NotificationItem }) => {
    const cfg = CATEGORY_CONFIG[item.category] ?? FALLBACK_CONFIG;

    return (
      <TouchableOpacity style={styles.item} activeOpacity={0.8} onPress={() => markAsReadAndOpen(item)}>
        <View style={[styles.iconCircle, { backgroundColor: cfg.bg }]}>
          <Ionicons name={cfg.icon} size={20} color={cfg.color} />
        </View>

        <View style={{ flex: 1 }}>
          <View style={styles.itemTop}>
            <Text style={[styles.categoryLabel, { color: cfg.color }]}>{cfg.label}</Text>
            <Text style={styles.dateText}>{formatRelative(item.created_at)}</Text>
          </View>

          <Text style={styles.titleText}>{item.title}</Text>
          {item.body ? <Text style={styles.bodyText}>{item.body}</Text> : null}
        </View>

        <View style={[styles.unreadDot, { backgroundColor: cfg.color }]} />
      </TouchableOpacity>
    );
  };

  const canMarkAll = notifications.length > 0 && !markingAll;

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="light-content" backgroundColor="#070E26" />

      {/* EN-TÊTE */}
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} accessibilityLabel="Retour" onPress={goHome}>
          <Ionicons name="arrow-back" size={22} color="#FFFFFF" />
        </TouchableOpacity>

        <Text style={styles.headerTitle}>Notifications</Text>

        <TouchableOpacity
          style={[styles.markAllBtn, !canMarkAll && styles.disabledBtn]}
          onPress={markAllRead}
          disabled={!canMarkAll}
        >
          {markingAll ? (
            <ActivityIndicator size="small" color="#93C5FD" />
          ) : (
            <Text style={styles.markAllText}>Tout lire</Text>
          )}
        </TouchableOpacity>
      </View>

      {error ? (
        <View style={styles.errorBanner}>
          <Text style={styles.errorBannerText}>{error}</Text>
        </View>
      ) : null}

      {!sessionMissing && pushStatus === 'available' && (
        <View style={styles.pushBanner}>
          <Ionicons name="notifications-outline" size={22} color="#93C5FD" />
          <Text style={styles.pushBannerText}>
            Activez les notifications pour être alerté même quand MEET est fermé.
          </Text>
          <TouchableOpacity style={styles.pushBtn} onPress={handleEnablePush} disabled={pushBusy}>
            {pushBusy ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <Text style={styles.pushBtnText}>Activer</Text>
            )}
          </TouchableOpacity>
        </View>
      )}

      {!sessionMissing && pushStatus === 'enabled' && (
        <View style={styles.pushEnabledRow}>
          <Ionicons name="checkmark-circle" size={18} color="#10B981" />
          <Text style={styles.pushEnabledText}>Notifications activées sur cet appareil</Text>
          <TouchableOpacity onPress={handleDisablePush} disabled={pushBusy}>
            <Text style={styles.pushLink}>{pushBusy ? '...' : 'Désactiver'}</Text>
          </TouchableOpacity>
        </View>
      )}

      {!sessionMissing && pushStatus === 'denied' && (
        <View style={styles.pushBlocked}>
          <Ionicons name="notifications-off-outline" size={20} color="#F59E0B" />
          <Text style={styles.pushBlockedText}>
            Les notifications sont bloquées pour ce site. Autorisez-les dans les réglages de votre
            navigateur, puis rechargez la page.
          </Text>
        </View>
      )}

      {pushMessage ? (
        <View style={styles.errorBanner}>
          <Text style={styles.errorBannerText}>{pushMessage}</Text>
        </View>
      ) : null}

      {loading ? (
        <View style={styles.centerState}>
          <ActivityIndicator size="large" color="#3B82F6" />
        </View>
      ) : sessionMissing ? (
        <View style={styles.centerState}>
          <Ionicons name="lock-closed-outline" size={44} color="#64748B" />
          <Text style={styles.emptyTitle}>Session expirée</Text>
          <Text style={styles.emptyText}>Veuillez vous reconnecter pour voir vos notifications.</Text>
          <TouchableOpacity style={styles.primaryBtn} onPress={goHome}>
            <Text style={styles.primaryBtnText}>Retour à l’accueil</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          data={notifications}
          keyExtractor={(item) => item.id}
          renderItem={renderItem}
          contentContainerStyle={notifications.length === 0 ? styles.emptyContainer : undefined}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => fetchNotifications(true)}
              tintColor="#3B82F6"
            />
          }
          ListEmptyComponent={
            <View style={styles.centerState}>
              <Ionicons name="checkmark-done-circle-outline" size={56} color="#10B981" />
              <Text style={styles.emptyTitle}>Vous êtes à jour</Text>
              <Text style={styles.emptyText}>
                Les nouvelles notifications apparaîtront ici.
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
  markAllBtn: {
    minWidth: 76,
    height: 38,
    paddingHorizontal: 12,
    borderRadius: 19,
    backgroundColor: 'rgba(59, 130, 246, 0.18)',
    borderWidth: 1,
    borderColor: 'rgba(59, 130, 246, 0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabledBtn: {
    opacity: 0.4,
  },
  markAllText: {
    color: '#93C5FD',
    fontSize: 13,
    fontWeight: '700',
  },
  errorBanner: {
    backgroundColor: 'rgba(239, 68, 68, 0.14)',
    borderBottomWidth: 1,
    borderBottomColor: '#EF4444',
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  errorBannerText: {
    color: '#FCA5A5',
    fontSize: 13,
    fontWeight: '600',
  },

  // Notifications push
  pushBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 18,
    paddingVertical: 14,
    backgroundColor: 'rgba(59, 130, 246, 0.12)',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(59, 130, 246, 0.35)',
  },
  pushBannerText: {
    flex: 1,
    color: '#E2E8F0',
    fontSize: 13,
    lineHeight: 19,
    fontWeight: '600',
  },
  pushBtn: {
    minWidth: 78,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 999,
    backgroundColor: '#3B82F6',
  },
  pushBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  pushEnabledRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(148, 163, 184, 0.16)',
  },
  pushEnabledText: {
    flex: 1,
    color: '#94A3B8',
    fontSize: 12,
    fontWeight: '600',
  },
  pushLink: {
    color: '#93C5FD',
    fontSize: 12,
    fontWeight: '700',
  },
  pushBlocked: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 18,
    paddingVertical: 12,
    backgroundColor: 'rgba(245, 158, 11, 0.1)',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(245, 158, 11, 0.35)',
  },
  pushBlockedText: {
    flex: 1,
    color: '#FDE68A',
    fontSize: 12,
    lineHeight: 18,
  },

  // Liste plein écran, séparateurs fins
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 18,
    paddingVertical: 18,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(148, 163, 184, 0.16)',
  },
  iconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  categoryLabel: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  dateText: {
    color: '#64748B',
    fontSize: 12,
    fontWeight: '600',
  },
  titleText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
    lineHeight: 21,
  },
  bodyText: {
    color: '#CBD5E1',
    fontSize: 14,
    lineHeight: 20,
    marginTop: 4,
  },
  unreadDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
  },

  // États
  emptyContainer: {
    flexGrow: 1,
    justifyContent: 'center',
  },
  centerState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  emptyTitle: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '800',
    marginTop: 12,
    textAlign: 'center',
  },
  emptyText: {
    color: '#94A3B8',
    fontSize: 14,
    marginTop: 8,
    textAlign: 'center',
    lineHeight: 20,
  },
  primaryBtn: {
    marginTop: 18,
    backgroundColor: '#3B82F6',
    borderRadius: 999,
    paddingHorizontal: 22,
    paddingVertical: 12,
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
});
