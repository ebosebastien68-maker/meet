// components/ProfileCard.tsx
import React, { useState } from 'react';
import {
  StyleSheet,
  Text,
  View,
  TouchableOpacity,
  ActivityIndicator,
  Modal,
  TextInput,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Alert,
  Image,
  Linking,
  Share,
  LayoutChangeEvent,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import i18next from '../i18n';
import { API_BASE_URL } from '../lib/api';
import {
  CATEGORY_CONFIG,
  ObjectiveCategory,
  AccountType,
  AuthSession,
} from './AuthModal';

export interface PublicProfile {
  id: string;
  slug: string | null;
  full_name: string;
  account_type: AccountType;
  objective_category: ObjectiveCategory | null;
  objective_description: string | null;
  is_verified: boolean;
  is_online: boolean;
  last_seen_at: string | null;
  avatar_url: string | null;
  created_at: string;
  stars_avg: number;
  stars_count: number;
  stars_sum: number;
  views_count: number;
  comments_count: number;
  my_star: number | null;
}

export interface InteractionUser {
  id: string;
  full_name: string;
  is_verified: boolean;
  account_type: AccountType;
  language?: string;
}

interface ProfileStarItem {
  id: string;
  author_id?: string;
  full_name?: string;
  stars: number;
  created_at: string;
  updated_at: string;
  user: InteractionUser | null;
}

interface ProfileReplyItem {
  id: string;
  comment_id: string;
  author_id?: string;
  full_name?: string;
  content: string;
  created_at: string;
  updated_at: string;
  user: InteractionUser | null;
}

interface ProfileCommentItem {
  id: string;
  author_id?: string;
  full_name?: string;
  content: string;
  created_at: string;
  user: InteractionUser | null;
  replies: ProfileReplyItem[];
}

interface ProfileCardProps {
  item: PublicProfile;
  session: AuthSession | null;
  avatarFailed: boolean;
  onAvatarError: () => void;
  onLayout: (e: LayoutChangeEvent) => void;
  onMarkSeen: (profileId: string) => void;
  onOpenChat: (target: PublicProfile) => void;
  onRequireAuth: () => void;
  onUpdate: (profileId: string, update: (p: PublicProfile) => PublicProfile) => void;
  onHidden: (profileId: string) => void;
}

export async function callProfilesApi(body: Record<string, any>, token?: string | null) {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${API_BASE_URL}/profiles/public`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
  const json: any = await res.json().catch(() => ({}));
  return { ok: res.ok, json };
}

export function notifyError(message: string) {
  if (Platform.OS === 'web') window.alert(message);
  else Alert.alert(i18next.t('profile_card.error_title'), message);
}

export function notifyInfo(title: string, message: string) {
  if (Platform.OS === 'web') window.alert(message);
  else Alert.alert(title, message);
}

function isRecentProfile(createdAt: string): boolean {
  const ts = new Date(createdAt).getTime();
  if (Number.isNaN(ts)) return false;
  return Date.now() - ts < 7 * 24 * 60 * 60 * 1000;
}

const URL_SPLIT_REGEX = /(https?:\/\/[^\s]+|www\.[^\s]+)/gi;
const URL_TEST_REGEX = /^(https?:\/\/|www\.)/i;

export function RenderVerifiedLinksText({
  text,
  isAuthorVerified,
  textStyle,
  numberOfLines,
}: {
  text: string;
  isAuthorVerified: boolean;
  textStyle: any;
  numberOfLines?: number;
}) {
  if (!isAuthorVerified) {
    return (
      <Text style={textStyle} numberOfLines={numberOfLines}>
        {text}
      </Text>
    );
  }

  const parts = text.split(URL_SPLIT_REGEX);

  return (
    <Text style={textStyle} numberOfLines={numberOfLines}>
      {parts.map((part, index) => {
        if (URL_TEST_REGEX.test(part)) {
          const href = part.startsWith('http') ? part : `https://${part}`;
          return (
            <Text
              key={`link-${index}`}
              style={styles.verifiedLink}
              onPress={() => Linking.openURL(href).catch(() => {})}
            >
              {part}
            </Text>
          );
        }
        return <Text key={`txt-${index}`}>{part}</Text>;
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
  const { t } = useTranslation();
  return (
    <View style={{ flexDirection: 'row', gap: 4 }}>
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
            accessibilityLabel={t('profile_card.a11y.star', { count: n })}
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

export default function ProfileCard({
  item,
  session,
  avatarFailed,
  onAvatarError,
  onLayout,
  onMarkSeen: markSeen,
  onOpenChat,
  onRequireAuth,
  onUpdate,
  onHidden,
}: ProfileCardProps) {
  const { t } = useTranslation();
  const [isExpanded, setExpandedProfile] = useState<boolean>(false);
  const [isInteractionsOpen, setInteractionsTarget] = useState<boolean>(false);
  const [interactionsTab, setInteractionsTab] = useState<'stars' | 'comments'>('stars');
  const [loadingInteractions, setLoadingInteractions] = useState<boolean>(false);
  const [starsList, setStarsList] = useState<ProfileStarItem[]>([]);
  const [commentsList, setCommentsList] = useState<ProfileCommentItem[]>([]);
  const [commentInput, setCommentInput] = useState<string>('');
  const [submittingComment, setSubmittingComment] = useState<boolean>(false);
  const [submittingStar, setSubmittingStar] = useState<boolean>(false);
  const [replyTarget, setReplyTarget] = useState<ProfileCommentItem | null>(null);
  const [reportTarget, setReportTarget] = useState<PublicProfile | null>(null);
  const [reportLoading, setReportLoading] = useState<boolean>(false);

  const expandedProfile = isExpanded ? item : null;
  const interactionsTarget = isInteractionsOpen ? item : null;

  const patchProfile = (_profileId: string, patch: Partial<PublicProfile>) => {
    onUpdate(item.id, (p) => ({ ...p, ...patch }));
  };

  const bumpCommentsCount = (_profileId: string, delta: number) => {
    onUpdate(item.id, (p) => ({
      ...p,
      comments_count: Math.max(0, (p.comments_count || 0) + delta),
    }));
  };

  const openExpandedProfile = (target: PublicProfile) => {
    setExpandedProfile(true);
    markSeen(target.id);
  };

  const handleOpenChat = (target: PublicProfile) => {
    setExpandedProfile(false);
    onOpenChat(target);
  };

  const handleShareProfile = async (target: PublicProfile) => {
    const slugCode = target.slug || target.id;
    const baseUrl =
      Platform.OS === 'web' && typeof window !== 'undefined'
        ? window.location.origin
        : API_BASE_URL;
    const shareUrl = `${baseUrl}/${slugCode}`;
    const shareIntro = t('profile_card.share_intro', { name: target.full_name });
    const shareMessage = `${shareIntro} ${shareUrl}`;

    if (Platform.OS === 'web') {
      try {
        const nav: any = navigator;
        if (nav.share) {
          await nav.share({ title: target.full_name, text: shareIntro, url: shareUrl });
          return;
        }
        if (nav.clipboard) {
          await nav.clipboard.writeText(shareMessage);
          window.alert(t('profile_card.share_copied', { message: shareMessage }));
          return;
        }
      } catch {
        // Ignorer
      }
      window.alert(shareMessage);
      return;
    }

    try {
      await Share.share({
        message: shareMessage,
        url: shareUrl,
      });
    } catch {
      // Ignorer
    }
  };

  const handleReportProfile = (target: PublicProfile) => {
    setReportTarget(target);
  };

  const confirmReportProfile = async () => {
    if (!reportTarget) return;
    setReportLoading(true);
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (session?.access_token) {
        headers.Authorization = `Bearer ${session.access_token}`;
      }

      const res = await fetch(`${API_BASE_URL}/profiles/public`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          action: 'report',
          profile_id: reportTarget.id,
          reason: t('profile_card.report.default_reason'),
        }),
      });

      const json = await res.json();
      if (!res.ok) throw new Error(json.error || t('profile_card.errors.report_failed'));

      if (json.hidden) {
        setExpandedProfile(false);
        onHidden(reportTarget.id);
      }

      setReportTarget(null);
      notifyInfo(
        t('profile_card.report.title'),
        json.message || t('profile_card.report.success_default')
      );
    } catch (err: any) {
      notifyError(err.message || t('profile_card.errors.report_error'));
    } finally {
      setReportLoading(false);
    }
  };

  const fetchInteractions = async (profileId: string) => {
    setLoadingInteractions(true);
    try {
      const [starsRes, commentsRes] = await Promise.all([
        callProfilesApi({ action: 'get_stars', profile_id: profileId }),
        callProfilesApi({ action: 'list_comments', profile_id: profileId }),
      ]);
      if (starsRes.ok) setStarsList(starsRes.json.stars || []);
      if (commentsRes.ok) setCommentsList(commentsRes.json.comments || []);
    } catch {
      notifyError(t('profile_card.errors.load_interactions'));
    } finally {
      setLoadingInteractions(false);
    }
  };

  const openInteractionsModal = (target: PublicProfile, initialTab: 'stars' | 'comments') => {
    setExpandedProfile(false);
    setInteractionsTarget(true);
    setInteractionsTab(initialTab);
    setCommentInput('');
    setReplyTarget(null);
    setStarsList([]);
    setCommentsList([]);
    fetchInteractions(target.id);
  };

  const handleSetStar = async (stars: number) => {
    if (!interactionsTarget) return;
    if (!session?.access_token) {
      setInteractionsTarget(false);
      onRequireAuth();
      return;
    }

    setSubmittingStar(true);
    try {
      const { ok, json } = await callProfilesApi(
        { action: 'set_star', profile_id: interactionsTarget.id, stars },
        session.access_token
      );
      if (!ok) throw new Error(json.error || t('profile_card.errors.set_star'));

      patchProfile(interactionsTarget.id, {
        stars_avg: Number(json.summary?.stars_avg ?? 0),
        stars_count: Number(json.summary?.stars_count ?? 0),
        stars_sum: Number(json.summary?.stars_sum ?? 0),
        my_star: stars,
      });
      markSeen(interactionsTarget.id);
      fetchInteractions(interactionsTarget.id);
    } catch (err: any) {
      notifyError(err.message || t('profile_card.errors.set_star'));
    } finally {
      setSubmittingStar(false);
    }
  };

  const handleDeleteStar = async () => {
    if (!interactionsTarget || !session?.access_token) return;

    setSubmittingStar(true);
    try {
      const { ok, json } = await callProfilesApi(
        { action: 'delete_star', profile_id: interactionsTarget.id },
        session.access_token
      );
      if (!ok) throw new Error(json.error || t('profile_card.errors.delete_star'));

      patchProfile(interactionsTarget.id, {
        stars_avg: Number(json.summary?.stars_avg ?? 0),
        stars_count: Number(json.summary?.stars_count ?? 0),
        stars_sum: Number(json.summary?.stars_sum ?? 0),
        my_star: null,
      });
      fetchInteractions(interactionsTarget.id);
    } catch (err: any) {
      notifyError(err.message || t('profile_card.errors.delete_star'));
    } finally {
      setSubmittingStar(false);
    }
  };

  const handleSendComment = async () => {
    if (!interactionsTarget) return;
    if (!session?.access_token) {
      setInteractionsTarget(false);
      onRequireAuth();
      return;
    }

    const trimmed = commentInput.trim();
    if (!trimmed) return;

    setSubmittingComment(true);
    try {
      if (replyTarget) {
        const targetCommentId = replyTarget.id;
        const { ok, json } = await callProfilesApi(
          { action: 'add_reply', comment_id: targetCommentId, content: trimmed },
          session.access_token
        );
        if (!ok) throw new Error(json.error || t('profile_card.errors.send_reply'));

        if (json.reply) {
          setCommentsList((prev) =>
            prev.map((c) =>
              c.id === targetCommentId
                ? { ...c, replies: [...(c.replies || []), json.reply] }
                : c
            )
          );
        }
        setReplyTarget(null);
      } else {
        const { ok, json } = await callProfilesApi(
          { action: 'add_comment', profile_id: interactionsTarget.id, content: trimmed },
          session.access_token
        );
        if (!ok) throw new Error(json.error || t('profile_card.errors.send_comment'));

        if (json.comment) setCommentsList((prev) => [...prev, json.comment]);
        bumpCommentsCount(interactionsTarget.id, 1);
      }
      setCommentInput('');
    } catch (err: any) {
      notifyError(err.message || t('profile_card.errors.publish_failed'));
    } finally {
      setSubmittingComment(false);
    }
  };

  const handleDeleteComment = async (commentId: string) => {
    if (!session?.access_token || !interactionsTarget) return;

    try {
      const { ok, json } = await callProfilesApi(
        { action: 'delete_comment', comment_id: commentId },
        session.access_token
      );
      if (!ok) throw new Error(json.error || t('profile_card.errors.delete_failed'));
      setCommentsList((prev) => prev.filter((c) => c.id !== commentId));
      bumpCommentsCount(interactionsTarget.id, -1);
      if (replyTarget?.id === commentId) setReplyTarget(null);
    } catch (err: any) {
      notifyError(err.message || t('profile_card.errors.delete_failed'));
    }
  };

  const handleDeleteReply = async (commentId: string, replyId: string) => {
    if (!session?.access_token) return;

    try {
      const { ok, json } = await callProfilesApi(
        { action: 'delete_reply', reply_id: replyId },
        session.access_token
      );
      if (!ok) throw new Error(json.error || t('profile_card.errors.delete_failed'));
      setCommentsList((prev) =>
        prev.map((c) =>
          c.id === commentId
            ? { ...c, replies: (c.replies || []).filter((r) => r.id !== replyId) }
            : c
        )
      );
    } catch (err: any) {
      notifyError(err.message || t('profile_card.errors.delete_failed'));
    }
  };

  const cat = item.objective_category ? CATEGORY_CONFIG[item.objective_category] : null;
  const initials = item.full_name
    .split(' ')
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
  const showAvatarImage = Boolean(item.avatar_url && !avatarFailed);
  const isNew = isRecentProfile(item.created_at);
  const accent = cat?.color ?? '#3B82F6';
  const totalStars = Number(item.stars_sum ?? 0);

  const expandedCat = expandedProfile?.objective_category
    ? CATEGORY_CONFIG[expandedProfile.objective_category]
    : null;
  const expandedInitials = (expandedProfile?.full_name || 'U')
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
  const expandedHasValidImg = Boolean(
    expandedProfile?.avatar_url && !avatarFailed
  );

  return (
    <>
      <View
        style={styles.profileCard}
        onLayout={onLayout}
      >
        <View style={styles.itemHeader}>
          <TouchableOpacity
            style={[styles.itemAvatar, { borderColor: accent }]}
            activeOpacity={0.85}
            onPress={() => openExpandedProfile(item)}
          >
            {showAvatarImage ? (
              <Image
                source={{ uri: item.avatar_url! }}
                style={styles.avatarImage}
                onError={onAvatarError}
              />
            ) : (
              <Text style={styles.avatarText}>{initials || 'U'}</Text>
            )}
            {item.is_online && <View style={styles.onlineDotCard} />}
          </TouchableOpacity>

          <View style={styles.identityBlock}>
            <View style={styles.nameRow}>
              <Text style={styles.itemName} numberOfLines={1}>
                {item.full_name}
              </Text>
              {item.is_verified && (
                <Ionicons
                  name="checkmark-circle"
                  size={17}
                  color="#3B82F6"
                  style={styles.verifiedIcon}
                />
              )}
              {isNew && (
                <View style={styles.newBadge}>
                  <Text style={styles.newBadgeText}>{t('profile_card.new_badge')}</Text>
                </View>
              )}
            </View>

            <View style={styles.itemMetaRow}>
              {cat && (
                <View style={[styles.inlineCategoryPill, { backgroundColor: cat.bg }]}>
                  <Ionicons name={cat.icon} size={12} color={cat.color} />
                  <Text style={[styles.inlineCategoryText, { color: cat.color }]}>{t(cat.label)}</Text>
                </View>
              )}
              {item.is_online && <Text style={styles.onlineLabelText}>{t('profile_card.online')}</Text>}
            </View>
          </View>

          <View style={styles.topRightIcons}>
            <TouchableOpacity
              style={styles.ghostBtn}
              accessibilityLabel={t('profile_card.a11y.share')}
              onPress={() => handleShareProfile(item)}
            >
              <Ionicons name="share-social-outline" size={18} color="#93C5FD" />
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.ghostBtn}
              accessibilityLabel={t('profile_card.a11y.report')}
              onPress={() => handleReportProfile(item)}
            >
              <Ionicons name="flag-outline" size={17} color="#64748B" />
            </TouchableOpacity>
          </View>
        </View>

        <View style={[styles.itemObjectiveBox, { borderLeftColor: accent }]}>
          <Text style={[styles.itemObjectiveLabel, { color: accent }]}>
            {t('profile_card.objective_label')}
          </Text>
          <RenderVerifiedLinksText
            text={item.objective_description || t('profile_card.no_description')}
            isAuthorVerified={item.is_verified}
            textStyle={styles.itemObjectiveText}
          />
        </View>

        <View style={styles.itemFooter}>
          <View style={styles.itemStats}>
            <TouchableOpacity
              style={styles.statPill}
              accessibilityLabel={t('profile_card.a11y.view_stars')}
              onPress={() => openInteractionsModal(item, 'stars')}
            >
              <Ionicons name="star" size={16} color="#FBBF24" />
              <Text style={styles.statTextGold}>{totalStars}</Text>
              <Text style={styles.statSubText}>({item.stars_count || 0})</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.statPill}
              accessibilityLabel={t('profile_card.a11y.comments')}
              onPress={() => openInteractionsModal(item, 'comments')}
            >
              <Ionicons name="chatbubble-outline" size={16} color="#94A3B8" />
              <Text style={styles.statText}>{item.comments_count || 0}</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.itemActions}>
            <TouchableOpacity
              style={styles.ghostBtn}
              accessibilityLabel={t('profile_card.a11y.expand')}
              onPress={() => openExpandedProfile(item)}
            >
              <Ionicons name="expand-outline" size={18} color="#CBD5E1" />
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.itemMessageBtn}
              activeOpacity={0.85}
              onPress={() => handleOpenChat(item)}
            >
              <Ionicons name="chatbubble-ellipses" size={16} color="#FFFFFF" />
              <Text style={styles.itemMessageText}>{t('profile_card.message_btn')}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>

      {/* MODALE PROFIL AGRANDI */}
      <Modal
        visible={Boolean(expandedProfile)}
        animationType="fade"
        transparent
        onRequestClose={() => setExpandedProfile(false)}
      >
        <View style={styles.expandedOverlay}>
          <View style={styles.expandedCard}>
            <View style={styles.expandedTopBar}>
              <Text style={styles.expandedHeaderTitle}>{t('profile_card.full_profile')}</Text>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                {expandedProfile && (
                  <TouchableOpacity
                    style={styles.miniIconBtn}
                    onPress={() => handleShareProfile(expandedProfile)}
                  >
                    <Ionicons name="share-social-outline" size={18} color="#93C5FD" />
                  </TouchableOpacity>
                )}
                {expandedProfile && (
                  <TouchableOpacity
                    style={styles.miniIconBtn}
                    onPress={() => handleReportProfile(expandedProfile)}
                  >
                    <Ionicons name="flag-outline" size={18} color="#FCA5A5" />
                  </TouchableOpacity>
                )}
                <TouchableOpacity
                  style={styles.shrinkBtn}
                  onPress={() => setExpandedProfile(false)}
                >
                  <Ionicons name="contract-outline" size={18} color="#FFFFFF" />
                  <Text style={styles.shrinkBtnText}>{t('profile_card.shrink')}</Text>
                </TouchableOpacity>
              </View>
            </View>

            <ScrollView showsVerticalScrollIndicator={false}>
              <View style={styles.expandedImageWrapper}>
                {expandedHasValidImg ? (
                  <Image
                    source={{ uri: expandedProfile!.avatar_url! }}
                    style={styles.expandedFullImage}
                    resizeMode="contain"
                  />
                ) : (
                  <View style={styles.expandedFallbackAvatar}>
                    <Text style={styles.expandedFallbackInitials}>{expandedInitials}</Text>
                  </View>
                )}
              </View>

              <View style={styles.expandedInfoBody}>
                <View style={styles.expandedNameRow}>
                  <Text style={styles.expandedName}>{expandedProfile?.full_name}</Text>
                  {expandedProfile?.is_verified && (
                    <Ionicons
                      name="checkmark-circle"
                      size={22}
                      color="#3B82F6"
                      style={{ marginLeft: 8 }}
                    />
                  )}
                </View>

                <View style={[styles.metaRow, { marginTop: 8 }]}>
                  {expandedCat && (
                    <View
                      style={[styles.categoryBadge, { backgroundColor: expandedCat.bg, marginTop: 0 }]}
                    >
                      <Ionicons name={expandedCat.icon} size={14} color={expandedCat.color} />
                      <Text style={[styles.categoryText, { color: expandedCat.color, fontSize: 13 }]}>
                        {t(expandedCat.label)}
                      </Text>
                    </View>
                  )}
                  {expandedProfile?.is_online && (
                    <Text style={styles.onlineLabelText}>{t('profile_card.online')}</Text>
                  )}
                </View>

                {expandedProfile && (
                  <View style={[styles.itemStats, { marginTop: 14 }]}>
                    <TouchableOpacity
                      style={styles.statPill}
                      onPress={() => openInteractionsModal(expandedProfile, 'stars')}
                    >
                      <Ionicons name="star" size={16} color="#FBBF24" />
                      <Text style={styles.statTextGold}>
                        {Number(expandedProfile.stars_sum ?? 0)}
                      </Text>
                      <Text style={styles.statSubText}>({expandedProfile.stars_count || 0})</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={styles.statPill}
                      onPress={() => openInteractionsModal(expandedProfile, 'comments')}
                    >
                      <Ionicons name="chatbubble-outline" size={16} color="#94A3B8" />
                      <Text style={styles.statText}>{expandedProfile.comments_count || 0}</Text>
                    </TouchableOpacity>
                  </View>
                )}

                <View style={styles.expandedObjectiveBox}>
                  <Text style={styles.objectiveLabel}>{t('profile_card.objective_label')}</Text>
                  <RenderVerifiedLinksText
                    text={
                      expandedProfile?.objective_description || t('profile_card.no_description')
                    }
                    isAuthorVerified={Boolean(expandedProfile?.is_verified)}
                    textStyle={styles.expandedObjectiveText}
                  />
                </View>

                {expandedProfile && (
                  <TouchableOpacity
                    style={[styles.messageButton, { marginTop: 16 }]}
                    activeOpacity={0.85}
                    onPress={() => handleOpenChat(expandedProfile)}
                  >
                    <Ionicons name="chatbubble-ellipses" size={18} color="#FFFFFF" />
                    <Text style={styles.messageButtonText}>
                      {t('profile_card.send_message_btn')}
                    </Text>
                  </TouchableOpacity>
                )}
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* MODALE ÉTOILES & COMMENTAIRES DU PROFIL */}
      <Modal
        visible={Boolean(interactionsTarget)}
        animationType="slide"
        transparent
        onRequestClose={() => setInteractionsTarget(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalOverlay}
        >
          <View style={[styles.modalCard, { maxHeight: '85%' }]}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle} numberOfLines={1}>
                {interactionsTarget?.full_name}
              </Text>
              <TouchableOpacity onPress={() => setInteractionsTarget(false)}>
                <Ionicons name="close" size={24} color="#94A3B8" />
              </TouchableOpacity>
            </View>

            <View style={styles.tabRow}>
              <TouchableOpacity
                style={[styles.tabBtn, interactionsTab === 'stars' && styles.tabBtnActive]}
                onPress={() => setInteractionsTab('stars')}
              >
                <Text
                  style={[
                    styles.tabBtnText,
                    interactionsTab === 'stars' && styles.tabBtnTextActive,
                  ]}
                >
                  {t('profile_card.stars_tab', { count: Number(interactionsTarget?.stars_sum ?? 0) })}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.tabBtn, interactionsTab === 'comments' && styles.tabBtnActive]}
                onPress={() => setInteractionsTab('comments')}
              >
                <Text
                  style={[
                    styles.tabBtnText,
                    interactionsTab === 'comments' && styles.tabBtnTextActive,
                  ]}
                >
                  {t('profile_card.comments_tab', { count: interactionsTarget?.comments_count || 0 })}
                </Text>
              </TouchableOpacity>
            </View>

            {loadingInteractions ? (
              <View style={{ paddingVertical: 36, alignItems: 'center' }}>
                <ActivityIndicator color="#3B82F6" />
              </View>
            ) : interactionsTab === 'stars' ? (
              <ScrollView style={{ maxHeight: 400 }}>
                <View style={styles.ratingSummaryBox}>
                  <Text style={styles.ratingAvgText}>
                    {Number(interactionsTarget?.stars_sum ?? 0)}
                  </Text>
                  <View style={{ marginLeft: 14, flex: 1 }}>
                    <StarRow value={Math.round(Number(interactionsTarget?.stars_avg || 0))} size={20} />
                    <Text style={styles.ratingMetaText}>
                      {t('profile_card.stars_summary', {
                        sum: Number(interactionsTarget?.stars_sum ?? 0),
                        count: interactionsTarget?.stars_count || 0,
                        avg:
                          (interactionsTarget?.stars_count || 0) > 0
                            ? Number(interactionsTarget?.stars_avg).toFixed(1)
                            : '–',
                      })}
                    </Text>
                  </View>
                </View>

                <View style={styles.myRatingBox}>
                  <Text style={styles.myRatingLabel}>
                    {session ? t('profile_card.your_rating') : t('profile_card.login_to_rate')}
                  </Text>
                  <StarRow
                    value={interactionsTarget?.my_star || 0}
                    size={30}
                    onSelect={handleSetStar}
                    disabled={submittingStar}
                  />
                  {session && interactionsTarget?.my_star ? (
                    <TouchableOpacity onPress={handleDeleteStar} disabled={submittingStar}>
                      <Text style={styles.removeRatingText}>{t('profile_card.remove_rating')}</Text>
                    </TouchableOpacity>
                  ) : null}
                </View>

                {starsList.length === 0 ? (
                  <Text style={styles.emptyInteractionText}>{t('profile_card.empty_stars')}</Text>
                ) : (
                  starsList.map((row) => {
                    const displayName =
                      row.user?.full_name || row.full_name || t('profile_card.default_user');
                    return (
                      <View key={row.id} style={styles.interactionRow}>
                        <View style={styles.smallAvatar}>
                          <Text style={styles.smallAvatarText}>
                            {displayName.slice(0, 1).toUpperCase()}
                          </Text>
                        </View>
                        <Text style={[styles.interactionAuthor, { flex: 1 }]} numberOfLines={1}>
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
                        <StarRow value={row.stars} size={14} />
                      </View>
                    );
                  })
                )}
              </ScrollView>
            ) : (
              <>
                <ScrollView style={{ maxHeight: 320 }}>
                  {commentsList.length === 0 ? (
                    <Text style={styles.emptyInteractionText}>
                      {t('profile_card.empty_comments')}
                    </Text>
                  ) : (
                    commentsList.map((c) => {
                      const isVerifiedAuthor = Boolean(c.user?.is_verified);
                      const authorId = c.user?.id || c.author_id;
                      const displayName =
                        c.user?.full_name || c.full_name || t('profile_card.default_user');
                      const isOwnComment = Boolean(session?.user?.id && session.user.id === authorId);
                      return (
                        <View key={c.id} style={styles.commentItem}>
                          <View style={styles.commentHeader}>
                            <View style={styles.smallAvatar}>
                              <Text style={styles.smallAvatarText}>
                                {displayName.slice(0, 1).toUpperCase()}
                              </Text>
                            </View>

                            <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center' }}>
                              <Text style={styles.interactionAuthor}>{displayName}</Text>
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
                              <TouchableOpacity onPress={() => handleDeleteComment(c.id)}>
                                <Ionicons name="trash-outline" size={16} color="#EF4444" />
                              </TouchableOpacity>
                            )}
                          </View>

                          <RenderVerifiedLinksText
                            text={c.content}
                            isAuthorVerified={isVerifiedAuthor}
                            textStyle={styles.commentBody}
                          />

                          {session && (
                            <TouchableOpacity
                              style={styles.replyBtn}
                              onPress={() => setReplyTarget(c)}
                            >
                              <Text style={styles.replyBtnText}>{t('profile_card.reply')}</Text>
                            </TouchableOpacity>
                          )}

                          {(c.replies || []).map((r) => {
                            const replyVerified = Boolean(r.user?.is_verified);
                            const replyAuthorId = r.user?.id || r.author_id;
                            const replyName =
                              r.user?.full_name || r.full_name || t('profile_card.default_user');
                            const isOwnReply = Boolean(
                              session?.user?.id && session.user.id === replyAuthorId
                            );
                            return (
                              <View key={r.id} style={styles.replyItem}>
                                <View
                                  style={{
                                    flexDirection: 'row',
                                    alignItems: 'center',
                                    justifyContent: 'space-between',
                                    marginBottom: 4,
                                  }}
                                >
                                  <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1 }}>
                                    <Text style={styles.replyAuthor}>{replyName}</Text>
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
                                <RenderVerifiedLinksText
                                  text={r.content}
                                  isAuthorVerified={replyVerified}
                                  textStyle={styles.commentBody}
                                />
                              </View>
                            );
                          })}
                        </View>
                      );
                    })
                  )}
                </ScrollView>

                {session ? (
                  <View>
                    {replyTarget && (
                      <View style={styles.replyChip}>
                        <Text style={styles.replyChipText} numberOfLines={1}>
                          {t('profile_card.replying_to', {
                            name:
                              replyTarget.user?.full_name ||
                              replyTarget.full_name ||
                              t('profile_card.default_user'),
                          })}
                        </Text>
                        <TouchableOpacity onPress={() => setReplyTarget(null)}>
                          <Ionicons name="close-circle" size={18} color="#94A3B8" />
                        </TouchableOpacity>
                      </View>
                    )}
                    <View style={styles.commentComposer}>
                      <TextInput
                        style={styles.commentInput}
                        placeholder={
                          replyTarget
                            ? t('profile_card.placeholder_reply')
                            : t('profile_card.placeholder_comment')
                        }
                        placeholderTextColor="#64748B"
                        value={commentInput}
                        onChangeText={setCommentInput}
                        multiline
                      />
                      <TouchableOpacity
                        style={styles.sendCommentBtn}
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
                  <TouchableOpacity
                    style={styles.loginToCommentBtn}
                    onPress={() => {
                      setInteractionsTarget(false);
                      onRequireAuth();
                    }}
                  >
                    <Text style={styles.loginToCommentText}>
                      {t('profile_card.login_to_interact')}
                    </Text>
                  </TouchableOpacity>
                )}
              </>
            )}
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* MODALE CONFIRMATION SIGNALEMENT */}
      <Modal
        visible={Boolean(reportTarget)}
        animationType="fade"
        transparent
        onRequestClose={() => setReportTarget(null)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>{t('profile_card.report.confirm_title')}</Text>
              <TouchableOpacity onPress={() => setReportTarget(null)}>
                <Ionicons name="close" size={24} color="#94A3B8" />
              </TouchableOpacity>
            </View>

            <Text style={styles.helperText}>
              {t('profile_card.report.confirm_prefix')}
              <Text style={styles.emailHighlight}>{reportTarget?.full_name}</Text>
              {t('profile_card.report.confirm_suffix')}
            </Text>

            <View style={{ flexDirection: 'row', gap: 10, marginTop: 10 }}>
              <TouchableOpacity
                style={[styles.detailsButton, { flex: 1 }]}
                onPress={() => setReportTarget(null)}
                disabled={reportLoading}
              >
                <Text style={styles.detailsButtonText}>{t('profile_card.report.cancel')}</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.messageButton, { flex: 1, backgroundColor: '#EF4444' }]}
                onPress={confirmReportProfile}
                disabled={reportLoading}
              >
                {reportLoading ? (
                  <ActivityIndicator color="#FFFFFF" size="small" />
                ) : (
                  <Text style={styles.messageButtonText}>
                    {t('profile_card.report.confirm_btn')}
                  </Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  profileCard: {
    width: '100%',
    backgroundColor: '#0B1638',
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: 'rgba(59, 130, 246, 0.2)',
  },
  itemHeader: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  itemAvatar: {
    width: 56,
    height: 56,
    borderRadius: 28,
    borderWidth: 2,
    backgroundColor: 'rgba(59, 130, 246, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
    position: 'relative',
  },
  avatarImage: {
    width: '100%',
    height: '100%',
    borderRadius: 26,
  },
  avatarText: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '800',
  },
  onlineDotCard: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: 13,
    height: 13,
    borderRadius: 7,
    backgroundColor: '#10B981',
    borderWidth: 2,
    borderColor: '#0B1638',
  },
  identityBlock: {
    flex: 1,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
  },
  itemName: {
    fontSize: 17,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: -0.2,
    flexShrink: 1,
  },
  verifiedIcon: {
    marginLeft: 5,
  },
  newBadge: {
    marginLeft: 7,
    backgroundColor: 'rgba(16, 185, 129, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(16, 185, 129, 0.6)',
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
  newBadgeText: {
    color: '#6EE7B7',
    fontSize: 10,
    fontWeight: '700',
  },
  itemMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 5,
  },
  inlineCategoryPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  inlineCategoryText: {
    fontSize: 11,
    fontWeight: '700',
  },
  onlineLabelText: {
    color: '#10B981',
    fontSize: 12,
    fontWeight: '700',
  },
  topRightIcons: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  ghostBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
  },
  itemObjectiveBox: {
    marginTop: 14,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: 'rgba(5, 11, 30, 0.65)',
    borderLeftWidth: 3,
  },
  itemObjectiveLabel: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.9,
    marginBottom: 4,
  },
  itemObjectiveText: {
    fontSize: 14,
    lineHeight: 21,
    color: '#E2E8F0',
  },
  itemFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.06)',
  },
  itemStats: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  statPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
  },
  statText: {
    color: '#CBD5E1',
    fontSize: 13,
    fontWeight: '700',
  },
  statTextGold: {
    color: '#FBBF24',
    fontSize: 13,
    fontWeight: '800',
  },
  statSubText: {
    color: '#94A3B8',
    fontSize: 12,
    fontWeight: '600',
  },
  itemActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  itemMessageBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#3B82F6',
    borderRadius: 999,
    paddingHorizontal: 16,
    paddingVertical: 9,
  },
  itemMessageText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  ratingSummaryBox: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    marginBottom: 8,
  },
  ratingAvgText: {
    color: '#FBBF24',
    fontSize: 40,
    fontWeight: '900',
    letterSpacing: -1,
  },
  ratingMetaText: {
    color: '#94A3B8',
    fontSize: 12,
    fontWeight: '600',
    marginTop: 4,
  },
  myRatingBox: {
    alignItems: 'flex-start',
    gap: 10,
    paddingVertical: 14,
    marginBottom: 8,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  myRatingLabel: {
    color: '#CBD5E1',
    fontSize: 13,
    fontWeight: '700',
  },
  removeRatingText: {
    color: '#FCA5A5',
    fontSize: 13,
    fontWeight: '600',
  },
  replyBtn: {
    alignSelf: 'flex-start',
    marginTop: 8,
    paddingVertical: 2,
  },
  replyBtnText: {
    color: '#93C5FD',
    fontSize: 12,
    fontWeight: '700',
  },
  replyItem: {
    marginTop: 10,
    marginLeft: 12,
    paddingLeft: 10,
    borderLeftWidth: 2,
    borderLeftColor: 'rgba(148, 163, 184, 0.25)',
  },
  replyAuthor: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  replyChip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: 'rgba(59, 130, 246, 0.15)',
  },
  replyChipText: {
    color: '#93C5FD',
    fontSize: 12,
    fontWeight: '600',
    flex: 1,
    paddingRight: 8,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  miniIconBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  categoryBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    gap: 5,
  },
  categoryText: {
    fontSize: 12,
    fontWeight: '700',
  },
  objectiveLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: '#F59E0B',
    letterSpacing: 1,
    marginBottom: 4,
  },
  detailsButton: {
    backgroundColor: 'rgba(255, 255, 255, 0.07)',
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.25)',
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  detailsButtonText: {
    color: '#E2E8F0',
    fontSize: 14,
    fontWeight: '700',
  },
  messageButton: {
    backgroundColor: '#3B82F6',
    borderRadius: 12,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  messageButtonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  expandedOverlay: {
    flex: 1,
    backgroundColor: 'rgba(3, 7, 18, 0.94)',
    justifyContent: 'center',
    padding: 14,
  },
  expandedCard: {
    backgroundColor: '#0D1B4B',
    borderRadius: 22,
    maxHeight: '92%',
    maxWidth: 680,
    width: '100%',
    alignSelf: 'center',
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(59, 130, 246, 0.4)',
  },
  expandedTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#070E26',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.08)',
  },
  expandedHeaderTitle: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
  },
  shrinkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(59, 130, 246, 0.25)',
    borderWidth: 1,
    borderColor: '#3B82F6',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
  },
  shrinkBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  expandedImageWrapper: {
    width: '100%',
    height: 360,
    backgroundColor: '#040918',
    alignItems: 'center',
    justifyContent: 'center',
  },
  expandedFullImage: {
    width: '100%',
    height: '100%',
  },
  expandedFallbackAvatar: {
    width: 140,
    height: 140,
    borderRadius: 70,
    backgroundColor: 'rgba(59, 130, 246, 0.22)',
    borderWidth: 2,
    borderColor: '#3B82F6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  expandedFallbackInitials: {
    color: '#FFFFFF',
    fontSize: 48,
    fontWeight: '800',
  },
  expandedInfoBody: {
    padding: 18,
  },
  expandedNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  expandedName: {
    color: '#FFFFFF',
    fontSize: 22,
    fontWeight: '800',
    flexShrink: 1,
  },
  expandedObjectiveBox: {
    marginTop: 14,
    padding: 14,
    borderRadius: 14,
    backgroundColor: 'rgba(7, 14, 38, 0.72)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  expandedObjectiveText: {
    color: '#F1F5F9',
    fontSize: 15,
    lineHeight: 22,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(3, 7, 18, 0.84)',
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
  smallAvatar: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(59, 130, 246, 0.25)',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
    overflow: 'hidden',
  },
  smallAvatarText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  interactionAuthor: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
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
  commentBody: {
    color: '#E2E8F0',
    fontSize: 13,
    lineHeight: 19,
  },
  verifiedLink: {
    color: '#60A5FA',
    textDecorationLine: 'underline',
    fontWeight: '700',
  },
  commentComposer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.08)',
  },
  commentInput: {
    flex: 1,
    backgroundColor: '#070E26',
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.25)',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: '#FFFFFF',
    fontSize: 14,
    maxHeight: 90,
  },
  sendCommentBtn: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: '#3B82F6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  loginToCommentBtn: {
    marginTop: 12,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: 'rgba(59, 130, 246, 0.18)',
    borderWidth: 1,
    borderColor: '#3B82F6',
    alignItems: 'center',
  },
  loginToCommentText: {
    color: '#93C5FD',
    fontSize: 13,
    fontWeight: '700',
  },
  helperText: {
    color: '#CBD5E1',
    fontSize: 13,
    lineHeight: 19,
    marginBottom: 14,
  },
  emailHighlight: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
});
