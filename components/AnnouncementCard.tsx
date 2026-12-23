// components/AnnouncementCard.tsx
import React, { useState, useEffect, useRef } from 'react';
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
  Image,
  Linking,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { AuthSession } from './AuthModal';
import {
  InteractionUser,
  RenderVerifiedLinksText,
  callProfilesApi,
  notifyError,
} from './ProfileCard';

export interface AnnouncementItem {
  id: string;
  profile_id: string;
  profile_full_name?: string | null;
  profile_slug?: string | null;
  profile_avatar_url?: string | null;
  profile_is_verified?: boolean;
  profile_language?: string | null;
  title: string;
  content: string;
  image_urls: string[];
  video_urls: string[];
  link_url: string | null;
  link_title: string | null;
  likes_count: number;
  comments_count: number;
  liked_by_me: boolean;
  created_at: string;
  updated_at: string;
}

interface AnnouncementLikeItem {
  id: string;
  announcement_id: string;
  author_id: string;
  full_name: string;
  created_at: string;
  user: InteractionUser | null;
}

interface AnnouncementReplyItem {
  id: string;
  comment_id: string;
  author_id?: string;
  full_name?: string;
  content: string;
  created_at: string;
  updated_at: string;
  user: InteractionUser | null;
}

interface AnnouncementCommentItem {
  id: string;
  announcement_id?: string;
  author_id?: string;
  full_name?: string;
  content: string;
  created_at: string;
  user: InteractionUser | null;
  replies: AnnouncementReplyItem[];
}

interface AnnouncementCardProps {
  ann: AnnouncementItem;
  session: AuthSession | null;
  onRequireAuth: () => void;
  onUpdate: (id: string, update: (a: AnnouncementItem) => AnnouncementItem) => void;
}

function AnnouncementFullImage({
  url,
  onPress,
}: {
  url: string;
  onPress: () => void;
}) {
  const [aspectRatio, setAspectRatio] = useState<number>(16 / 9);

  useEffect(() => {
    let active = true;
    Image.getSize(
      url,
      (width, height) => {
        if (active && width > 0 && height > 0) {
          setAspectRatio(width / height);
        }
      },
      () => {}
    );
    return () => {
      active = false;
    };
  }, [url]);

  return (
    <TouchableOpacity
      activeOpacity={0.92}
      onPress={onPress}
      style={styles.announcementImageFrame}
    >
      <Image
        source={{ uri: url }}
        style={[styles.announcementFullImage, { aspectRatio }]}
        resizeMode="contain"
      />
    </TouchableOpacity>
  );
}

export default function AnnouncementCard({
  ann,
  session,
  onRequireAuth,
  onUpdate,
}: AnnouncementCardProps) {
  const router = useRouter();
  const { t } = useTranslation();
  const [zoomedImageUrl, setZoomedImageUrl] = useState<string | null>(null);
  const [isModalOpen, setAnnouncementTarget] = useState<boolean>(false);
  const [announcementTab, setAnnouncementTab] = useState<'comments' | 'likes'>('comments');
  const [loadingAnnouncementInteractions, setLoadingAnnouncementInteractions] = useState<boolean>(false);
  const [announcementLikesList, setAnnouncementLikesList] = useState<AnnouncementLikeItem[]>([]);
  const [announcementCommentsList, setAnnouncementCommentsList] = useState<AnnouncementCommentItem[]>([]);
  const [announcementCommentInput, setAnnouncementCommentInput] = useState<string>('');
  const [submittingAnnouncementComment, setSubmittingAnnouncementComment] = useState<boolean>(false);
  const [announcementReplyTarget, setAnnouncementReplyTarget] = useState<AnnouncementCommentItem | null>(null);
  const [likingAnnouncementIds, setLikingAnnouncementIds] = useState<Record<string, boolean>>({});
  const openAnnouncementIdRef = useRef<string | null>(null);

  const announcementTarget = isModalOpen ? ann : null;

  const patchAnnouncement = (_id: string, patch: Partial<AnnouncementItem>) => {
    onUpdate(ann.id, (a) => ({ ...a, ...patch }));
  };

  const bumpAnnouncementComments = (_id: string, delta: number) => {
    onUpdate(ann.id, (a) => ({
      ...a,
      comments_count: Math.max(0, (a.comments_count || 0) + delta),
    }));
  };

  const fetchAnnouncementInteractions = async (id: string) => {
    setLoadingAnnouncementInteractions(true);
    try {
      const token = session?.access_token;
      const [likesRes, commentsRes] = await Promise.all([
        callProfilesApi({ action: 'list_announcement_likes', announcement_id: id }, token),
        callProfilesApi({ action: 'list_announcement_comments', announcement_id: id }, token),
      ]);
      if (openAnnouncementIdRef.current !== id) return;
      if (likesRes.ok) setAnnouncementLikesList(likesRes.json.likes || []);
      if (commentsRes.ok) setAnnouncementCommentsList(commentsRes.json.comments || []);
      if (!likesRes.ok || !commentsRes.ok) {
        notifyError(
          t('announcement.errors.load_incomplete', 'Impossible de charger toutes les interactions.')
        );
      }
    } catch {
      if (openAnnouncementIdRef.current === id) {
        notifyError(
          t('announcement.errors.load_failed', 'Impossible de charger les interactions.')
        );
      }
    } finally {
      if (openAnnouncementIdRef.current === id) setLoadingAnnouncementInteractions(false);
    }
  };

  const handleToggleAnnouncementLike = async (ann: AnnouncementItem) => {
    if (!session?.access_token) {
      setAnnouncementTarget(false);
      onRequireAuth();
      return;
    }
    if (likingAnnouncementIds[ann.id]) return;

    setLikingAnnouncementIds((prev) => ({ ...prev, [ann.id]: true }));
    try {
      const { ok, json } = await callProfilesApi(
        { action: 'toggle_announcement_like', announcement_id: ann.id },
        session.access_token
      );
      if (!ok) {
        throw new Error(
          json.error || t('announcement.errors.like_failed', 'Impossible de mettre à jour le j’aime.')
        );
      }
      patchAnnouncement(ann.id, {
        liked_by_me: Boolean(json.liked_by_me),
        likes_count: Number(json.likes_count ?? ann.likes_count),
      });
      if (openAnnouncementIdRef.current === ann.id && announcementTab === 'likes') {
        fetchAnnouncementInteractions(ann.id);
      }
    } catch (err: any) {
      notifyError(
        err.message || t('announcement.errors.like_failed', 'Impossible de mettre à jour le j’aime.')
      );
    } finally {
      setLikingAnnouncementIds((prev) => ({ ...prev, [ann.id]: false }));
    }
  };

  const openAnnouncementModal = (ann: AnnouncementItem, tab: 'comments' | 'likes') => {
    openAnnouncementIdRef.current = ann.id;
    setAnnouncementTarget(true);
    setAnnouncementTab(tab);
    setAnnouncementCommentInput('');
    setAnnouncementReplyTarget(null);
    setAnnouncementLikesList([]);
    setAnnouncementCommentsList([]);
    fetchAnnouncementInteractions(ann.id);
  };

  const handleSendAnnouncementComment = async () => {
    if (!announcementTarget) return;
    if (!session?.access_token) {
      setAnnouncementTarget(false);
      onRequireAuth();
      return;
    }
    const content = announcementCommentInput.trim();
    if (!content) return;

    const id = announcementTarget.id;
    const parentId = announcementReplyTarget?.id;
    setSubmittingAnnouncementComment(true);
    try {
      const { ok, json } = await callProfilesApi(
        parentId
          ? { action: 'add_announcement_reply', comment_id: parentId, content }
          : { action: 'add_announcement_comment', announcement_id: id, content },
        session.access_token
      );
      if (!ok) {
        throw new Error(
          json.error || t('announcement.errors.send_failed', 'Impossible d’envoyer le message.')
        );
      }

      if (!parentId) bumpAnnouncementComments(id, 1);
      if (openAnnouncementIdRef.current !== id) return;

      if (parentId && json.reply) {
        setAnnouncementCommentsList((prev) =>
          prev.map((c) =>
            c.id === parentId ? { ...c, replies: [...(c.replies || []), json.reply] } : c
          )
        );
      } else if (!parentId && json.comment) {
        setAnnouncementCommentsList((prev) => [...prev, json.comment]);
      }
      setAnnouncementReplyTarget(null);
      setAnnouncementCommentInput('');
    } catch (err: any) {
      notifyError(
        err.message || t('announcement.errors.publish_failed', 'Impossible de publier le commentaire.')
      );
    } finally {
      setSubmittingAnnouncementComment(false);
    }
  };

  const handleDeleteAnnouncementComment = async (commentId: string) => {
    if (!session?.access_token || !announcementTarget) return;
    const id = announcementTarget.id;
    try {
      const { ok, json } = await callProfilesApi(
        { action: 'delete_announcement_comment', comment_id: commentId },
        session.access_token
      );
      if (!ok) {
        throw new Error(
          json.error || t('announcement.errors.delete_failed', 'Impossible de supprimer.')
        );
      }
      setAnnouncementCommentsList((prev) => prev.filter((c) => c.id !== commentId));
      bumpAnnouncementComments(id, -1);
      if (announcementReplyTarget?.id === commentId) setAnnouncementReplyTarget(null);
    } catch (err: any) {
      notifyError(
        err.message || t('announcement.errors.delete_failed', 'Impossible de supprimer.')
      );
    }
  };

  const handleDeleteAnnouncementReply = async (commentId: string, replyId: string) => {
    if (!session?.access_token) return;
    try {
      const { ok, json } = await callProfilesApi(
        { action: 'delete_announcement_reply', reply_id: replyId },
        session.access_token
      );
      if (!ok) {
        throw new Error(
          json.error || t('announcement.errors.delete_failed', 'Impossible de supprimer.')
        );
      }
      setAnnouncementCommentsList((prev) =>
        prev.map((c) =>
          c.id === commentId
            ? { ...c, replies: (c.replies || []).filter((r) => r.id !== replyId) }
            : c
        )
      );
    } catch (err: any) {
      notifyError(
        err.message || t('announcement.errors.delete_failed', 'Impossible de supprimer.')
      );
    }
  };

  const hasImages = Array.isArray(ann.image_urls) && ann.image_urls.length > 0;
  const hasVideos = Array.isArray(ann.video_urls) && ann.video_urls.length > 0;

  return (
    <>
      <View style={styles.announcementCard}>
        <View style={styles.announcementHeader}>
          <View style={styles.announcementBadge}>
            <Ionicons name="megaphone" size={12} color="#FBBF24" />
            <Text style={styles.announcementBadgeText}>
              {t('announcement.badge', 'Annonce')}
            </Text>
          </View>
          {ann.profile_full_name ? (
            <TouchableOpacity
              style={{ flexDirection: 'row', alignItems: 'center', flex: 1, marginLeft: 10 }}
              onPress={() => {
                if (ann.profile_slug) router.push(`/${ann.profile_slug}` as any);
              }}
            >
              <Text style={styles.announcementAuthorName} numberOfLines={1}>
                {ann.profile_full_name}
              </Text>
              {ann.profile_is_verified && (
                <Ionicons
                  name="checkmark-circle"
                  size={14}
                  color="#3B82F6"
                  style={{ marginLeft: 4 }}
                />
              )}
            </TouchableOpacity>
          ) : null}
        </View>

        <Text style={styles.announcementTitle}>{ann.title}</Text>
        <RenderVerifiedLinksText
          text={ann.content}
          isAuthorVerified={Boolean(ann.profile_is_verified)}
          textStyle={styles.announcementBody}
        />

        {hasImages && (
          <View style={styles.announcementImagesContainer}>
            {ann.image_urls.map((url, idx) => (
              <AnnouncementFullImage
                key={`ann-img-${ann.id}-${idx}`}
                url={url}
                onPress={() => setZoomedImageUrl(url)}
              />
            ))}
          </View>
        )}

        {hasVideos && (
          <View style={{ marginTop: 10, gap: 6 }}>
            {ann.video_urls.map((url, idx) => (
              <TouchableOpacity
                key={`ann-vid-${ann.id}-${idx}`}
                style={styles.announcementVideoBtn}
                onPress={() => Linking.openURL(url).catch(() => {})}
              >
                <Ionicons name="play-circle" size={20} color="#F59E0B" />
                <Text style={styles.announcementVideoText}>
                  {ann.video_urls.length > 1
                    ? t('announcement.watch_video_n', {
                        index: idx + 1,
                        defaultValue: `Regarder la vidéo ${idx + 1}`,
                      })
                    : t('announcement.watch_video', 'Regarder la vidéo')}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        )}

        {ann.link_url ? (
          <TouchableOpacity
            style={styles.announcementLinkBtn}
            onPress={() => {
              const href = ann.link_url!.startsWith('http')
                ? ann.link_url!
                : `https://${ann.link_url!}`;
              Linking.openURL(href).catch(() => {});
            }}
          >
            <Ionicons name="link-outline" size={16} color="#93C5FD" />
            <Text style={styles.announcementLinkText} numberOfLines={1}>
              {ann.link_title || ann.link_url}
            </Text>
            <Ionicons name="open-outline" size={14} color="#93C5FD" />
          </TouchableOpacity>
        ) : null}

        <View style={styles.itemFooter}>
          <View style={styles.itemStats}>
            <TouchableOpacity
              style={[
                styles.statPill,
                ann.liked_by_me && { backgroundColor: 'rgba(239, 68, 68, 0.14)' },
              ]}
              accessibilityLabel={t('announcement.a11y.like', 'Aimer cette annonce')}
              onPress={() => handleToggleAnnouncementLike(ann)}
              disabled={Boolean(likingAnnouncementIds[ann.id])}
            >
              <Ionicons
                name={ann.liked_by_me ? 'heart' : 'heart-outline'}
                size={18}
                color={ann.liked_by_me ? '#EF4444' : '#94A3B8'}
              />
              <Text style={[styles.statText, ann.liked_by_me && { color: '#FCA5A5' }]}>
                {ann.likes_count || 0}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.statPill}
              accessibilityLabel={t('announcement.a11y.view_likes', 'Voir les j’aime')}
              onPress={() => openAnnouncementModal(ann, 'likes')}
            >
              <Text style={styles.statSubText}>
                {t('announcement.likes', "j'aime")}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.statPill}
              accessibilityLabel={t('announcement.a11y.comments', 'Voir les commentaires')}
              onPress={() => openAnnouncementModal(ann, 'comments')}
            >
              <Ionicons name="chatbubble-outline" size={16} color="#94A3B8" />
              <Text style={styles.statText}>{ann.comments_count || 0}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>

      {/* MODALE ZOOM IMAGE ANNONCE */}
      <Modal
        visible={Boolean(zoomedImageUrl)}
        animationType="fade"
        transparent
        onRequestClose={() => setZoomedImageUrl(null)}
      >
        <View style={styles.zoomOverlay}>
          <TouchableOpacity
            style={styles.zoomCloseBtn}
            onPress={() => setZoomedImageUrl(null)}
            accessibilityLabel={t('announcement.a11y.close_image', 'Fermer l’image')}
          >
            <Ionicons name="close" size={26} color="#FFFFFF" />
          </TouchableOpacity>
          {zoomedImageUrl && (
            <Image
              source={{ uri: zoomedImageUrl }}
              style={styles.zoomImage}
              resizeMode="contain"
            />
          )}
        </View>
      </Modal>

      {/* MODALE LIKES & COMMENTAIRES D'ANNONCE */}
      <Modal
        visible={Boolean(announcementTarget)}
        animationType="slide"
        transparent
        onRequestClose={() => setAnnouncementTarget(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalOverlay}
        >
          <View style={[styles.modalCard, { maxHeight: '85%' }]}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle} numberOfLines={1}>
                {announcementTarget?.title || t('announcement.badge', 'Annonce')}
              </Text>
              <TouchableOpacity onPress={() => setAnnouncementTarget(false)}>
                <Ionicons name="close" size={24} color="#94A3B8" />
              </TouchableOpacity>
            </View>

            {announcementTarget && (
              <TouchableOpacity
                style={[
                  styles.statPill,
                  { marginBottom: 12, alignSelf: 'flex-start' },
                  announcementTarget.liked_by_me && { backgroundColor: 'rgba(239, 68, 68, 0.14)' },
                ]}
                disabled={Boolean(likingAnnouncementIds[announcementTarget.id])}
                onPress={() => handleToggleAnnouncementLike(announcementTarget)}
              >
                <Ionicons
                  name={announcementTarget.liked_by_me ? 'heart' : 'heart-outline'}
                  size={20}
                  color={announcementTarget.liked_by_me ? '#EF4444' : '#94A3B8'}
                />
                <Text
                  style={[
                    styles.statText,
                    announcementTarget.liked_by_me && { color: '#FCA5A5' },
                  ]}
                >
                  {announcementTarget.liked_by_me
                    ? t('announcement.unlike_this', 'Aimé')
                    : t('announcement.like_this', "J'aime")}
                </Text>
              </TouchableOpacity>
            )}

            <View style={styles.tabRow}>
              <TouchableOpacity
                style={[styles.tabBtn, announcementTab === 'comments' && styles.tabBtnActive]}
                onPress={() => setAnnouncementTab('comments')}
              >
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.8}
                  style={[
                    styles.tabBtnText,
                    announcementTab === 'comments' && styles.tabBtnTextActive,
                  ]}
                >
                  {t('announcement.comments_tab', {
                    count: announcementTarget?.comments_count || 0,
                    defaultValue: `Commentaires (${announcementTarget?.comments_count || 0})`,
                  })}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.tabBtn, announcementTab === 'likes' && styles.tabBtnActive]}
                onPress={() => setAnnouncementTab('likes')}
              >
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.8}
                  style={[
                    styles.tabBtnText,
                    announcementTab === 'likes' && styles.tabBtnTextActive,
                  ]}
                >
                  {t('announcement.likes_tab', {
                    count: announcementTarget?.likes_count || 0,
                    defaultValue: `J'aime (${announcementTarget?.likes_count || 0})`,
                  })}
                </Text>
              </TouchableOpacity>
            </View>

            {loadingAnnouncementInteractions ? (
              <View style={{ paddingVertical: 36, alignItems: 'center' }}>
                <ActivityIndicator color="#3B82F6" />
              </View>
            ) : announcementTab === 'likes' ? (
              <ScrollView style={{ maxHeight: 380 }}>
                {announcementLikesList.length === 0 ? (
                  <Text style={styles.emptyInteractionText}>
                    {t('announcement.empty_likes', "Aucun j'aime pour le moment.")}
                  </Text>
                ) : (
                  announcementLikesList.map((row) => {
                    const displayName =
                      row.user?.full_name ||
                      row.full_name ||
                      t('announcement.default_user', 'Utilisateur');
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
                        <Ionicons name="heart" size={16} color="#EF4444" />
                      </View>
                    );
                  })
                )}
              </ScrollView>
            ) : (
              <>
                <ScrollView style={{ maxHeight: 320 }}>
                  {announcementCommentsList.length === 0 ? (
                    <Text style={styles.emptyInteractionText}>
                      {t('announcement.empty_comments', 'Aucun commentaire pour le moment.')}
                    </Text>
                  ) : (
                    announcementCommentsList.map((c) => {
                      const isVerifiedAuthor = Boolean(c.user?.is_verified);
                      const authorId = c.user?.id || c.author_id;
                      const displayName =
                        c.user?.full_name ||
                        c.full_name ||
                        t('announcement.default_user', 'Utilisateur');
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
                              <TouchableOpacity
                                onPress={() => handleDeleteAnnouncementComment(c.id)}
                              >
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
                              onPress={() => setAnnouncementReplyTarget(c)}
                            >
                              <Text style={styles.replyBtnText}>
                                {t('announcement.reply', 'Répondre')}
                              </Text>
                            </TouchableOpacity>
                          )}

                          {(c.replies || []).map((r) => {
                            const replyVerified = Boolean(r.user?.is_verified);
                            const replyAuthorId = r.user?.id || r.author_id;
                            const replyName =
                              r.user?.full_name ||
                              r.full_name ||
                              t('announcement.default_user', 'Utilisateur');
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
                                    <TouchableOpacity
                                      onPress={() => handleDeleteAnnouncementReply(c.id, r.id)}
                                    >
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
                    {announcementReplyTarget && (
                      <View style={styles.replyChip}>
                        <Text style={styles.replyChipText} numberOfLines={1}>
                          {t('announcement.replying_to', {
                            name:
                              announcementReplyTarget.user?.full_name ||
                              announcementReplyTarget.full_name ||
                              t('announcement.default_user', 'Utilisateur'),
                            defaultValue: `Réponse à ${
                              announcementReplyTarget.user?.full_name ||
                              announcementReplyTarget.full_name ||
                              t('announcement.default_user', 'Utilisateur')
                            }`,
                          })}
                        </Text>
                        <TouchableOpacity onPress={() => setAnnouncementReplyTarget(null)}>
                          <Ionicons name="close-circle" size={18} color="#94A3B8" />
                        </TouchableOpacity>
                      </View>
                    )}
                    <View style={styles.commentComposer}>
                      <TextInput
                        style={styles.commentInput}
                        placeholder={
                          announcementReplyTarget
                            ? t('announcement.placeholder_reply', 'Écrire une réponse...')
                            : t('announcement.placeholder_comment', 'Écrire un commentaire...')
                        }
                        placeholderTextColor="#64748B"
                        value={announcementCommentInput}
                        onChangeText={setAnnouncementCommentInput}
                        multiline
                      />
                      <TouchableOpacity
                        style={styles.sendCommentBtn}
                        onPress={handleSendAnnouncementComment}
                        disabled={submittingAnnouncementComment}
                      >
                        {submittingAnnouncementComment ? (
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
                      setAnnouncementTarget(false);
                      onRequireAuth();
                    }}
                  >
                    <Text style={styles.loginToCommentText}>
                      {t('announcement.login_to_interact', 'Connectez-vous pour interagir')}
                    </Text>
                  </TouchableOpacity>
                )}
              </>
            )}
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  announcementCard: {
    width: '100%',
    backgroundColor: 'rgba(245, 158, 11, 0.07)',
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.3)',
    borderLeftWidth: 4,
    borderLeftColor: '#F59E0B',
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
  statSubText: {
    color: '#94A3B8',
    fontSize: 12,
    fontWeight: '600',
  },
  announcementHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 10,
  },
  announcementBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    backgroundColor: 'rgba(245, 158, 11, 0.18)',
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.4)',
  },
  announcementBadgeText: {
    color: '#FBBF24',
    fontSize: 10,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  announcementAuthorName: {
    color: '#CBD5E1',
    fontSize: 13,
    fontWeight: '700',
    flexShrink: 1,
  },
  announcementTitle: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '800',
    marginBottom: 6,
  },
  announcementBody: {
    color: '#E2E8F0',
    fontSize: 14,
    lineHeight: 21,
  },
  announcementImagesContainer: {
    marginTop: 12,
    gap: 10,
  },
  announcementImageFrame: {
    width: '100%',
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: '#040918',
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.2)',
  },
  announcementFullImage: {
    width: '100%',
    maxHeight: 500,
  },
  announcementVideoBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: 'rgba(245, 158, 11, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.35)',
  },
  announcementVideoText: {
    color: '#FCD34D',
    fontSize: 13,
    fontWeight: '700',
  },
  announcementLinkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 12,
    paddingVertical: 9,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: 'rgba(59, 130, 246, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(59, 130, 246, 0.35)',
  },
  announcementLinkText: {
    color: '#93C5FD',
    fontSize: 13,
    fontWeight: '700',
    flex: 1,
  },
  zoomOverlay: {
    flex: 1,
    backgroundColor: 'rgba(2, 6, 16, 0.96)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 12,
  },
  zoomCloseBtn: {
    position: 'absolute',
    top: 24,
    right: 20,
    zIndex: 10,
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  zoomImage: {
    width: '100%',
    height: '88%',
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
    minWidth: 0,
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderRadius: 12,
    backgroundColor: '#070E26',
    alignItems: 'center',
    justifyContent: 'center',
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
    textAlign: 'center',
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
});
