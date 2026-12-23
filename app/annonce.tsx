// app/annonce.tsx
import React, { useState, useEffect } from 'react';
import {
  StyleSheet,
  Text,
  View,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  SafeAreaView,
  StatusBar,
  ScrollView,
  Image,
  Alert,
  Platform,
  Linking,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { API_BASE_URL } from '../lib/api';

const SESSION_STORAGE_KEY = '@new_relation_user_session';
const MAX_PENDING_ANNOUNCEMENTS = 5;

// Passer à true pour réactiver le service et toutes les requêtes
const ANNOUNCEMENT_SERVICE_ENABLED = false;

interface PendingAnnouncement {
  id: string;
  profile_id: string;
  title: string;
  content: string;
  image_urls?: string[];
  video_urls?: string[];
  link_url?: string | null;
  link_title?: string | null;
  created_at: string;
}

interface AuthSession {
  access_token: string;
  refresh_token: string;
  user: {
    id: string;
    email: string;
  };
  profile: any | null;
}

function formatDate(iso?: string | null, lang = 'fr'): string {
  if (!iso) return '';
  try {
    const locale = lang.startsWith('en') ? 'en-US' : lang.startsWith('es') ? 'es-ES' : lang.startsWith('pt') ? 'pt-BR' : 'fr-FR';
    return new Date(iso).toLocaleDateString(locale, {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return '';
  }
}

export default function AnnonceScreen() {
  const { t, i18n } = useTranslation();
  const router = useRouter();

  const [session, setSession] = useState<AuthSession | null>(null);
  const [loadingInit, setLoadingInit] = useState<boolean>(true);
  const [pendingAnnouncements, setPendingAnnouncements] = useState<PendingAnnouncement[]>([]);
  const [loadingPending, setLoadingPending] = useState<boolean>(false);

  const [announcementError, setAnnouncementError] = useState<string | null>(null);
  const [announcementSuccess, setAnnouncementSuccess] = useState<string | null>(null);

  const [newTitle, setNewTitle] = useState<string>('');
  const [newContent, setNewContent] = useState<string>('');
  const [newLinkUrl, setNewLinkUrl] = useState<string>('');
  const [newLinkTitle, setNewLinkTitle] = useState<string>('');
  const [newImageUrls, setNewImageUrls] = useState<string[]>([]);
  const [newVideoUrls, setNewVideoUrls] = useState<string[]>([]);
  const [uploadingMedia, setUploadingMedia] = useState<'image' | 'video' | null>(null);
  const [creatingAnnouncement, setCreatingAnnouncement] = useState<boolean>(false);
  const [deletingPendingId, setDeletingPendingId] = useState<string | null>(null);

  const callProfileBackend = async (body: Record<string, any>, token?: string | null) => {
    if (!ANNOUNCEMENT_SERVICE_ENABLED) {
      return { ok: false, json: { error: t('announcement.serviceUnavailable', 'Service momentanément indisponible.') } };
    }
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(`${API_BASE_URL}/profile`, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    });
    const json: any = await res.json().catch(() => ({}));
    return { ok: res.ok, json };
  };

  const loadPendingAnnouncements = async (token: string) => {
    if (!ANNOUNCEMENT_SERVICE_ENABLED) return;
    setLoadingPending(true);
    try {
      const { ok, json } = await callProfileBackend(
        { action: 'list_my_pending_announcements' },
        token
      );
      if (ok) {
        setPendingAnnouncements(json.pending_announcements || []);
      }
    } catch {
      // Ignorer
    } finally {
      setLoadingPending(false);
    }
  };

  useEffect(() => {
    const init = async () => {
      try {
        const stored = await AsyncStorage.getItem(SESSION_STORAGE_KEY);
        if (!stored) {
          router.replace('/');
          return;
        }
        const parsed: AuthSession = JSON.parse(stored);
        if (!parsed?.access_token) {
          router.replace('/');
          return;
        }
        setSession(parsed);
        if (ANNOUNCEMENT_SERVICE_ENABLED) {
          await loadPendingAnnouncements(parsed.access_token);
        }
      } catch {
        router.replace('/');
      } finally {
        setLoadingInit(false);
      }
    };
    init();
  }, [router]);

  const uploadMediaViaSignedUrl = async (
    asset: ImagePicker.ImagePickerAsset,
    context: 'announcement_image' | 'announcement_video'
  ): Promise<{ signed_url: string; path: string; public_url: string }> => {
    if (!ANNOUNCEMENT_SERVICE_ENABLED) {
      throw new Error(t('announcement.serviceUnavailable', 'Service momentanément indisponible.'));
    }
    if (!session?.access_token) {
      throw new Error(t('announcement.sessionExpired', 'Session expirée.'));
    }

    const { ok: signOk, json: signJson } = await callProfileBackend(
      { action: 'get-upload-url', context },
      session.access_token
    );
    if (!signOk || !signJson.signed_url || !signJson.path || !signJson.public_url) {
      throw new Error(signJson.error || t('announcement.uploadAuthError', 'Impossible d’obtenir l’autorisation d’upload.'));
    }

    const localFileResponse = await fetch(asset.uri);
    const fileBlob = await localFileResponse.blob();
    const fallbackType = context === 'announcement_video' ? 'video/mp4' : 'image/jpeg';
    const contentType = asset.mimeType || fileBlob.type || fallbackType;

    const uploadRes = await fetch(signJson.signed_url, {
      method: 'PUT',
      headers: {
        'Content-Type': contentType,
      },
      body: fileBlob,
    });

    if (!uploadRes.ok) {
      throw new Error(t('announcement.uploadFailed', 'Échec de l’envoi du fichier vers le stockage.'));
    }

    return {
      signed_url: signJson.signed_url,
      path: signJson.path,
      public_url: signJson.public_url,
    };
  };

  const pickAndUploadAnnouncementMedia = async (type: 'image' | 'video') => {
    if (!ANNOUNCEMENT_SERVICE_ENABLED || !session?.access_token || uploadingMedia) return;
    setAnnouncementError(null);
    setAnnouncementSuccess(null);

    if (Platform.OS !== 'web') {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        Alert.alert(
          t('announcement.permissionRequired', 'Permission requise'),
          t('announcement.galleryPermissionMsg', 'Autorisez l’accès à votre galerie pour ajouter des médias à votre annonce.')
        );
        return;
      }
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: type === 'image' ? ['images'] : ['videos'],
      allowsEditing: false,
      quality: 0.85,
    });

    if (result.canceled || !result.assets?.[0]) {
      return;
    }

    setUploadingMedia(type);
    try {
      const context = type === 'image' ? 'announcement_image' : 'announcement_video';
      const uploaded = await uploadMediaViaSignedUrl(result.assets[0], context);
      if (type === 'image') {
        setNewImageUrls((prev) => [...prev, uploaded.public_url]);
      } else {
        setNewVideoUrls((prev) => [...prev, uploaded.public_url]);
      }
    } catch (err: any) {
      setAnnouncementError(err.message || t('announcement.mediaUploadError', 'Erreur lors de l’envoi du média.'));
    } finally {
      setUploadingMedia(null);
    }
  };

  const handleCreatePendingAnnouncement = async () => {
    if (!ANNOUNCEMENT_SERVICE_ENABLED || !session?.access_token) return;
    setAnnouncementError(null);
    setAnnouncementSuccess(null);

    if (pendingAnnouncements.length >= MAX_PENDING_ANNOUNCEMENTS) {
      setAnnouncementError(
        t('announcement.limitReachedError', {
          max: MAX_PENDING_ANNOUNCEMENTS,
          defaultValue: `Limite atteinte (${MAX_PENDING_ANNOUNCEMENTS} annonces en attente maximum).`,
        })
      );
      return;
    }

    const title = newTitle.trim();
    const content = newContent.trim();
    if (title.length < 3) {
      setAnnouncementError(t('announcement.titleTooShort', 'Le titre doit contenir au moins 3 caractères.'));
      return;
    }
    if (content.length < 5) {
      setAnnouncementError(t('announcement.contentTooShort', 'Le contenu doit contenir au moins 5 caractères.'));
      return;
    }

    setCreatingAnnouncement(true);
    try {
      const { ok, json } = await callProfileBackend(
        {
          action: 'create_pending_announcement',
          title,
          content,
          image_urls: newImageUrls,
          video_urls: newVideoUrls,
          link_url: newLinkUrl.trim() || undefined,
          link_title: newLinkTitle.trim() || undefined,
        },
        session.access_token
      );
      if (!ok || !json.pending_announcement) {
        throw new Error(json.error || t('announcement.createError', 'Impossible de créer l’annonce provisoire.'));
      }

      setPendingAnnouncements((prev) => [json.pending_announcement, ...prev]);
      setNewTitle('');
      setNewContent('');
      setNewImageUrls([]);
      setNewVideoUrls([]);
      setNewLinkUrl('');
      setNewLinkTitle('');
      setAnnouncementSuccess(t('announcement.submittedSuccess', 'Annonce envoyée pour validation.'));
    } catch (err: any) {
      setAnnouncementError(err.message || t('announcement.createGenericError', 'Erreur lors de la création de l’annonce.'));
    } finally {
      setCreatingAnnouncement(false);
    }
  };

  const handleDeletePendingAnnouncement = async (pendingId: string) => {
    if (!ANNOUNCEMENT_SERVICE_ENABLED || !session?.access_token) return;
    setAnnouncementError(null);
    setDeletingPendingId(pendingId);
    try {
      const { ok, json } = await callProfileBackend(
        { action: 'delete_my_pending_announcement', pending_id: pendingId },
        session.access_token
      );
      if (!ok) {
        throw new Error(json.error || t('announcement.deleteError', 'Impossible de supprimer cette annonce.'));
      }
      setPendingAnnouncements((prev) => prev.filter((item) => item.id !== pendingId));
    } catch (err: any) {
      setAnnouncementError(err.message || t('announcement.deleteGenericError', 'Erreur lors de la suppression.'));
    } finally {
      setDeletingPendingId(null);
    }
  };

  const pendingFull = pendingAnnouncements.length >= MAX_PENDING_ANNOUNCEMENTS;
  const serviceDisabled = !ANNOUNCEMENT_SERVICE_ENABLED;
  const inputsDisabled = serviceDisabled || pendingFull || creatingAnnouncement;

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="light-content" backgroundColor="#070E26" />

      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backBtn}
          accessibilityLabel={t('announcement.back', 'Retour')}
          onPress={() => router.replace('/profile' as any)}
        >
          <Ionicons name="arrow-back" size={22} color="#FFFFFF" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{t('announcement.headerTitle', 'Créer une annonce')}</Text>
        <View style={{ width: 38 }} />
      </View>

      {loadingInit ? (
        <View style={styles.centerState}>
          <ActivityIndicator size="large" color="#3B82F6" />
        </View>
      ) : (
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={styles.pageScroll}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {serviceDisabled && (
            <View style={styles.maintenanceBanner}>
              <Ionicons name="construct-outline" size={22} color="#FCD34D" />
              <Text style={styles.maintenanceBannerText}>
                {t('announcement.serviceUnavailableShort', 'Service momentanément indisponible')}
              </Text>
            </View>
          )}

          <View style={styles.announcementsHeaderRow}>
            <Text style={styles.colTitle}>
              {t('announcement.newAnnouncementTitle', 'Nouvelle annonce (validation requise)')}
            </Text>
            <View style={[styles.pendingBadge, pendingFull && styles.pendingBadgeFull]}>
              <Text style={[styles.pendingBadgeText, pendingFull && styles.pendingBadgeTextFull]}>
                {t('announcement.pendingBadge', {
                  count: pendingAnnouncements.length,
                  max: MAX_PENDING_ANNOUNCEMENTS,
                  defaultValue: `En attente : ${pendingAnnouncements.length}/${MAX_PENDING_ANNOUNCEMENTS}`,
                })}
              </Text>
            </View>
          </View>

          {announcementError && (
            <View style={styles.errorBanner}>
              <Text style={styles.errorBannerText}>{announcementError}</Text>
            </View>
          )}

          {announcementSuccess && (
            <View style={[styles.statusBanner, styles.statusSuccess]}>
              <Text style={styles.statusSuccessText}>{announcementSuccess}</Text>
            </View>
          )}

          <View style={[styles.announcementsRow, serviceDisabled && styles.disabledSection]}>
            <View style={styles.announcementFormCol}>
              <Text style={styles.label}>{t('announcement.titleLabel', 'Titre')}</Text>
              <TextInput
                style={styles.input}
                value={newTitle}
                onChangeText={setNewTitle}
                placeholder={t('announcement.titlePlaceholder', 'Titre de votre annonce (min. 3 caractères)')}
                placeholderTextColor="#64748B"
                editable={!inputsDisabled}
              />

              <Text style={styles.label}>{t('announcement.contentLabel', 'Contenu')}</Text>
              <TextInput
                style={[styles.input, styles.announcementTextArea]}
                value={newContent}
                onChangeText={setNewContent}
                placeholder={t('announcement.contentPlaceholder', 'Décrivez votre annonce en détail...')}
                placeholderTextColor="#64748B"
                multiline
                numberOfLines={4}
                editable={!inputsDisabled}
              />

              <Text style={styles.label}>{t('announcement.mediaLabel', 'Médias (images & vidéos)')}</Text>
              <View style={styles.mediaActionsRow}>
                <TouchableOpacity
                  style={[
                    styles.mediaBtn,
                    (inputsDisabled || Boolean(uploadingMedia)) && styles.btnDisabled,
                  ]}
                  onPress={() => pickAndUploadAnnouncementMedia('image')}
                  disabled={inputsDisabled || Boolean(uploadingMedia)}
                >
                  {uploadingMedia === 'image' ? (
                    <ActivityIndicator size="small" color="#93C5FD" />
                  ) : (
                    <Ionicons name="image-outline" size={18} color="#93C5FD" />
                  )}
                  <Text style={styles.mediaBtnText}>
                    {uploadingMedia === 'image'
                      ? t('announcement.uploading', 'Envoi...')
                      : t('announcement.addImage', 'Ajouter une image')}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.mediaBtn,
                    (inputsDisabled || Boolean(uploadingMedia)) && styles.btnDisabled,
                  ]}
                  onPress={() => pickAndUploadAnnouncementMedia('video')}
                  disabled={inputsDisabled || Boolean(uploadingMedia)}
                >
                  {uploadingMedia === 'video' ? (
                    <ActivityIndicator size="small" color="#93C5FD" />
                  ) : (
                    <Ionicons name="videocam-outline" size={18} color="#93C5FD" />
                  )}
                  <Text style={styles.mediaBtnText}>
                    {uploadingMedia === 'video'
                      ? t('announcement.uploading', 'Envoi...')
                      : t('announcement.addVideo', 'Ajouter une vidéo')}
                  </Text>
                </TouchableOpacity>
              </View>

              {newImageUrls.length > 0 && (
                <View style={styles.mediaPreviewRow}>
                  {newImageUrls.map((url, idx) => (
                    <View key={`img-${idx}`} style={styles.mediaThumbWrap}>
                      <Image source={{ uri: url }} style={styles.mediaThumb} />
                      <TouchableOpacity
                        style={styles.mediaRemoveBtn}
                        disabled={serviceDisabled}
                        onPress={() =>
                          setNewImageUrls((prev) => prev.filter((_, i) => i !== idx))
                        }
                      >
                        <Ionicons name="close" size={14} color="#FFFFFF" />
                      </TouchableOpacity>
                    </View>
                  ))}
                </View>
              )}

              {newVideoUrls.length > 0 && (
                <View style={styles.videoListWrap}>
                  {newVideoUrls.map((url, idx) => (
                    <View key={`vid-${idx}`} style={styles.videoChip}>
                      <Ionicons name="videocam" size={16} color="#93C5FD" />
                      <Text style={styles.videoChipText} numberOfLines={1}>
                        {t('announcement.videoAdded', { index: idx + 1, defaultValue: `Vidéo ${idx + 1} ajoutée` })}
                      </Text>
                      <TouchableOpacity
                        disabled={serviceDisabled}
                        onPress={() =>
                          setNewVideoUrls((prev) => prev.filter((_, i) => i !== idx))
                        }
                      >
                        <Ionicons name="close-circle" size={18} color="#EF4444" />
                      </TouchableOpacity>
                    </View>
                  ))}
                </View>
              )}

              <Text style={styles.label}>{t('announcement.linkLabel', 'Lien (optionnel)')}</Text>
              <TextInput
                style={styles.input}
                value={newLinkUrl}
                onChangeText={setNewLinkUrl}
                placeholder="https://..."
                placeholderTextColor="#64748B"
                autoCapitalize="none"
                editable={!inputsDisabled}
              />

              <Text style={styles.label}>{t('announcement.linkTitleLabel', 'Titre du lien (optionnel)')}</Text>
              <TextInput
                style={styles.input}
                value={newLinkTitle}
                onChangeText={setNewLinkTitle}
                placeholder={t('announcement.linkTitlePlaceholder', 'Ex : Voir mon site')}
                placeholderTextColor="#64748B"
                editable={!inputsDisabled}
              />

              <TouchableOpacity
                style={[
                  styles.saveBtn,
                  (inputsDisabled || Boolean(uploadingMedia)) && styles.btnDisabled,
                ]}
                onPress={handleCreatePendingAnnouncement}
                disabled={inputsDisabled || Boolean(uploadingMedia)}
                activeOpacity={0.85}
              >
                {creatingAnnouncement ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={styles.saveBtnText}>
                    {serviceDisabled
                      ? t('announcement.serviceUnavailableShort', 'Service momentanément indisponible')
                      : pendingFull
                      ? t('announcement.limitReachedBtn', {
                          count: MAX_PENDING_ANNOUNCEMENTS,
                          max: MAX_PENDING_ANNOUNCEMENTS,
                          defaultValue: `Limite atteinte (${MAX_PENDING_ANNOUNCEMENTS}/${MAX_PENDING_ANNOUNCEMENTS})`,
                        })
                      : t('announcement.submitBtn', 'Soumettre l’annonce')}
                  </Text>
                )}
              </TouchableOpacity>
            </View>

            <View style={styles.announcementListCol}>
              <Text style={styles.subTitle}>
                {t('announcement.pendingListTitle', {
                  count: pendingAnnouncements.length,
                  defaultValue: `En attente de validation (${pendingAnnouncements.length})`,
                })}
              </Text>

              {loadingPending ? (
                <ActivityIndicator color="#3B82F6" style={{ marginVertical: 14 }} />
              ) : pendingAnnouncements.length === 0 ? (
                <Text style={styles.emptyText}>
                  {serviceDisabled
                    ? t('announcement.serviceUnavailable', 'Service momentanément indisponible.')
                    : t('announcement.noPending', 'Aucune annonce en attente.')}
                </Text>
              ) : (
                pendingAnnouncements.map((item) => (
                  <View key={item.id} style={styles.announcementCard}>
                    <View style={styles.announcementCardHeader}>
                      <Text style={styles.announcementCardTitle} numberOfLines={2}>
                        {item.title}
                      </Text>
                      <TouchableOpacity
                        onPress={() => handleDeletePendingAnnouncement(item.id)}
                        disabled={serviceDisabled || deletingPendingId === item.id}
                        style={{ padding: 4 }}
                      >
                        {deletingPendingId === item.id ? (
                          <ActivityIndicator size="small" color="#EF4444" />
                        ) : (
                          <Ionicons name="trash-outline" size={18} color="#EF4444" />
                        )}
                      </TouchableOpacity>
                    </View>
                    <Text style={styles.announcementCardBody}>{item.content}</Text>
                    {Array.isArray(item.image_urls) && item.image_urls.length > 0 && (
                      <View style={styles.mediaPreviewRow}>
                        {item.image_urls.map((url, idx) => (
                          <Image key={idx} source={{ uri: url }} style={styles.cardImageThumb} />
                        ))}
                      </View>
                    )}
                    {Array.isArray(item.video_urls) && item.video_urls.length > 0 && (
                      <Text style={styles.metaText}>
                        {t('announcement.videosAttached', {
                          count: item.video_urls.length,
                          defaultValue: `🎬 ${item.video_urls.length} vidéo(s) jointe(s)`,
                        })}
                      </Text>
                    )}
                    {item.link_url ? (
                      <TouchableOpacity
                        onPress={() => Linking.openURL(item.link_url!).catch(() => {})}
                        style={styles.announcementLinkRow}
                      >
                        <Ionicons name="link-outline" size={14} color="#60A5FA" />
                        <Text style={styles.linkText} numberOfLines={1}>
                          {item.link_title || item.link_url}
                        </Text>
                      </TouchableOpacity>
                    ) : null}
                    <Text style={styles.metaText}>
                      {t('announcement.submittedOn', {
                        date: formatDate(item.created_at, i18n.language),
                        defaultValue: `Soumise le ${formatDate(item.created_at, i18n.language)} • En attente`,
                      })}
                    </Text>
                  </View>
                ))
              )}
            </View>
          </View>
        </ScrollView>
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
  centerState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pageScroll: {
    paddingHorizontal: 22,
    paddingTop: 22,
    paddingBottom: 40,
  },
  maintenanceBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    backgroundColor: 'rgba(245, 158, 11, 0.15)',
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.5)',
    borderRadius: 12,
    paddingVertical: 14,
    paddingHorizontal: 16,
    marginBottom: 18,
  },
  maintenanceBannerText: {
    color: '#FCD34D',
    fontSize: 15,
    fontWeight: '800',
    textAlign: 'center',
  },
  disabledSection: {
    opacity: 0.5,
  },
  announcementsHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 6,
  },
  colTitle: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '800',
  },
  pendingBadge: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(59, 130, 246, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(59, 130, 246, 0.45)',
  },
  pendingBadgeFull: {
    backgroundColor: 'rgba(245, 158, 11, 0.16)',
    borderColor: 'rgba(245, 158, 11, 0.5)',
  },
  pendingBadgeText: {
    color: '#93C5FD',
    fontSize: 12,
    fontWeight: '700',
  },
  pendingBadgeTextFull: {
    color: '#FCD34D',
  },
  errorBanner: {
    marginTop: 12,
    backgroundColor: 'rgba(239, 68, 68, 0.14)',
    borderWidth: 1,
    borderColor: '#EF4444',
    borderRadius: 12,
    padding: 12,
  },
  errorBannerText: { color: '#FCA5A5', fontSize: 13, fontWeight: '600' },
  statusBanner: {
    padding: 12,
    borderRadius: 12,
    marginTop: 12,
    borderWidth: 1,
  },
  statusSuccess: {
    backgroundColor: 'rgba(16, 185, 129, 0.14)',
    borderColor: '#10B981',
  },
  statusSuccessText: {
    color: '#6EE7B7',
    fontSize: 13,
    fontWeight: '600',
  },
  announcementsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: 40,
    marginTop: 8,
  },
  announcementFormCol: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 360,
    maxWidth: '100%',
    paddingTop: 4,
  },
  announcementListCol: {
    flexGrow: 1.2,
    flexShrink: 1,
    flexBasis: 380,
    maxWidth: '100%',
    paddingTop: 16,
  },
  subTitle: {
    color: '#E2E8F0',
    fontSize: 15,
    fontWeight: '700',
    marginBottom: 8,
  },
  label: {
    color: '#CBD5E1',
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 8,
    marginTop: 16,
  },
  input: {
    backgroundColor: '#0D1B4B',
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.25)',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: '#FFFFFF',
    fontSize: 14,
  },
  announcementTextArea: {
    minHeight: 110,
    textAlignVertical: 'top',
  },
  mediaActionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  mediaBtn: {
    flexGrow: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 11,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: 'rgba(59, 130, 246, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(59, 130, 246, 0.35)',
  },
  mediaBtnText: {
    color: '#93C5FD',
    fontSize: 13,
    fontWeight: '700',
  },
  mediaPreviewRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 10,
    marginBottom: 4,
  },
  mediaThumbWrap: {
    position: 'relative',
    width: 72,
    height: 72,
    borderRadius: 10,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.3)',
  },
  mediaThumb: {
    width: '100%',
    height: '100%',
  },
  mediaRemoveBtn: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: 'rgba(7, 14, 38, 0.85)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  videoListWrap: {
    marginTop: 10,
    gap: 6,
  },
  videoChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: '#0D1B4B',
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.25)',
  },
  videoChipText: {
    flex: 1,
    color: '#E2E8F0',
    fontSize: 13,
    fontWeight: '600',
  },
  saveBtn: {
    backgroundColor: '#3B82F6',
    borderRadius: 999,
    paddingVertical: 15,
    alignItems: 'center',
    marginTop: 26,
  },
  saveBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
  },
  btnDisabled: {
    opacity: 0.5,
  },
  emptyText: {
    color: '#94A3B8',
    fontSize: 14,
    paddingVertical: 14,
  },
  announcementCard: {
    backgroundColor: '#0D1B4B',
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.2)',
    borderRadius: 12,
    padding: 14,
    marginTop: 10,
  },
  announcementCardHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
  },
  announcementCardTitle: {
    flex: 1,
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
    marginBottom: 6,
  },
  announcementCardBody: {
    color: '#E2E8F0',
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 8,
  },
  cardImageThumb: {
    width: 64,
    height: 64,
    borderRadius: 8,
  },
  announcementLinkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 8,
  },
  linkText: {
    color: '#60A5FA',
    textDecorationLine: 'underline',
    fontWeight: '700',
  },
  metaText: {
    color: '#64748B',
    fontSize: 12,
    marginTop: 2,
  },
});
