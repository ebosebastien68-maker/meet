// app/profile.tsx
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
  Share,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { API_BASE_URL } from '../lib/api';

const SESSION_STORAGE_KEY = '@new_relation_user_session';

type ObjectiveCategory = 'business' | 'love' | 'friendship';
type AccountType = 'public' | 'private';

interface UserProfile {
  id: string;
  full_name: string;
  email: string;
  account_type: AccountType;
  objective_category: ObjectiveCategory | null;
  objective_description: string | null;
  is_verified: boolean;
  avatar_url: string | null;
  slug?: string | null;
  stars_avg?: number;
  stars_count?: number;
  views_count?: number;
  comments_count?: number;
}

interface AuthSession {
  access_token: string;
  refresh_token: string;
  user: {
    id: string;
    email: string;
  };
  profile: UserProfile | null;
}

const CATEGORY_CONFIG: Record<
  ObjectiveCategory,
  { label: string; icon: keyof typeof Ionicons.glyphMap; color: string; bg: string }
> = {
  business: {
    label: 'Affaires',
    icon: 'briefcase-outline',
    color: '#F59E0B',
    bg: 'rgba(245, 158, 11, 0.15)',
  },
  love: {
    label: 'Amour',
    icon: 'heart-outline',
    color: '#EC4899',
    bg: 'rgba(236, 72, 153, 0.15)',
  },
  friendship: {
    label: 'Amitié',
    icon: 'people-outline',
    color: '#3B82F6',
    bg: 'rgba(59, 130, 246, 0.15)',
  },
};

export default function ProfileScreen() {
  const router = useRouter();

  const [session, setSession] = useState<AuthSession | null>(null);
  const [profileData, setProfileData] = useState<UserProfile | null>(null);
  const [loadingProfile, setLoadingProfile] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);
  const [uploadingAvatar, setUploadingAvatar] = useState<boolean>(false);

  const [fullName, setFullName] = useState<string>('');
  const [email, setEmail] = useState<string>('');
  const [isVerified, setIsVerified] = useState<boolean>(false);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [accountType, setAccountType] = useState<AccountType>('private');
  const [objectiveCategory, setObjectiveCategory] = useState<ObjectiveCategory>('business');
  const [objectiveDescription, setObjectiveDescription] = useState<string>('');

  const [statusMessage, setStatusMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  const goHome = () => router.replace('/');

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

        if (parsed.profile) {
          hydrateForm(parsed.profile);
        }

        // Synchronisation fraîche depuis le backend
        const res = await fetch(`${API_BASE_URL}/profile`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${parsed.access_token}`,
          },
          body: JSON.stringify({ action: 'get_me' }),
        });

        const json = await res.json();
        if (res.ok && json.profile) {
          hydrateForm(json.profile);
          const updatedSession: AuthSession = { ...parsed, profile: json.profile };
          setSession(updatedSession);
          await AsyncStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(updatedSession));
        }
      } catch (err) {
        console.warn('Erreur chargement profil :', err);
      } finally {
        setLoadingProfile(false);
      }
    };

    init();
  }, [router]);

  const hydrateForm = (p: UserProfile) => {
    setProfileData(p);
    setFullName(p.full_name || '');
    setEmail(p.email || '');
    setIsVerified(Boolean(p.is_verified));
    setAvatarUrl(p.avatar_url || null);
    setAccountType(p.account_type || 'private');
    setObjectiveCategory(p.objective_category || 'business');
    setObjectiveDescription(p.objective_description || '');
  };

  // Upload photo de profil en 3 étapes (Signed URL Supabase Storage)
  const pickAndUploadAvatar = async () => {
    if (!session?.access_token) return;
    setStatusMessage(null);

    if (Platform.OS !== 'web') {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        Alert.alert('Permission requise', 'Autorisez l’accès à vos photos pour changer votre avatar.');
        return;
      }
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.85,
    });

    if (result.canceled || !result.assets?.[0]) {
      return;
    }

    const asset = result.assets[0];
    setUploadingAvatar(true);

    try {
      // Étape 1 : Demander la Signed Upload URL au backend
      const signRes = await fetch(`${API_BASE_URL}/profile`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({
          action: 'get-upload-url',
          context: 'avatar',
        }),
      });

      const signJson = await signRes.json();
      if (!signRes.ok || !signJson.signed_url || !signJson.path) {
        throw new Error(signJson.error || 'Impossible d’obtenir l’autorisation d’upload.');
      }

      // Étape 2 : Lire l'image locale et envoyer en PUT direct vers Supabase Storage
      const localFileResponse = await fetch(asset.uri);
      const fileBlob = await localFileResponse.blob();
      const contentType = asset.mimeType || fileBlob.type || 'image/jpeg';

      const uploadRes = await fetch(signJson.signed_url, {
        method: 'PUT',
        headers: {
          'Content-Type': contentType,
        },
        body: fileBlob,
      });

      if (!uploadRes.ok) {
        throw new Error('Échec de l’envoi de l’image vers le stockage.');
      }

      // Étape 3 : Confirmer l'upload auprès du backend
      const confirmRes = await fetch(`${API_BASE_URL}/profile`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({
          action: 'confirm-upload',
          context: 'avatar',
          path: signJson.path,
        }),
      });

      const confirmJson = await confirmRes.json();
      if (!confirmRes.ok || !confirmJson.public_url) {
        throw new Error(confirmJson.error || 'Erreur lors de l’enregistrement de la photo.');
      }

      setAvatarUrl(confirmJson.public_url);

      if (confirmJson.profile) {
        setProfileData(confirmJson.profile);
        const updatedSession: AuthSession = {
          ...session,
          profile: confirmJson.profile,
        };
        setSession(updatedSession);
        await AsyncStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(updatedSession));
      }

      setStatusMessage({ type: 'success', text: 'Photo de profil mise à jour.' });
    } catch (err: any) {
      setStatusMessage({ type: 'error', text: err.message || 'Erreur lors de l’upload.' });
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleSaveProfile = async () => {
    if (!session?.access_token) return;
    setStatusMessage(null);
    setSaving(true);

    try {
      const res = await fetch(`${API_BASE_URL}/profile`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({
          action: 'update_profile',
          full_name: fullName.trim(),
          account_type: accountType,
          objective_category: accountType === 'public' ? objectiveCategory : undefined,
          objective_description: accountType === 'public' ? objectiveDescription.trim() : undefined,
        }),
      });

      const json = await res.json();
      if (!res.ok || !json.profile) {
        throw new Error(json.error || 'Impossible de mettre à jour le profil.');
      }

      setProfileData(json.profile);
      const updatedSession: AuthSession = {
        ...session,
        profile: json.profile,
      };
      setSession(updatedSession);
      await AsyncStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(updatedSession));

      setStatusMessage({ type: 'success', text: 'Profil enregistré avec succès.' });
    } catch (err: any) {
      setStatusMessage({ type: 'error', text: err.message || 'Erreur de mise à jour.' });
    } finally {
      setSaving(false);
    }
  };

  const buildPublicUrl = (): string | null => {
    if (!profileData?.slug) return null;
    const baseUrl =
      Platform.OS === 'web' && typeof window !== 'undefined'
        ? window.location.origin
        : API_BASE_URL;
    return `${baseUrl}/${profileData.slug}`;
  };

  const handleOpenPublicPage = () => {
    if (!profileData?.slug) return;
    router.push(`/${profileData.slug}` as any);
  };

  const handleShareMyProfile = async () => {
    const url = buildPublicUrl();
    if (!url || !profileData) return;
    const intro = `Découvrez mon profil sur MIVO pour répondre à mon objectif :`;
    const message = `${intro} ${url}`;

    if (Platform.OS === 'web') {
      try {
        const nav: any = navigator;
        if (nav.share) {
          await nav.share({ title: profileData.full_name, text: intro, url });
          return;
        }
        if (nav.clipboard) {
          await nav.clipboard.writeText(message);
          setStatusMessage({ type: 'success', text: 'Message copié. Vous pouvez le coller pour le partager.' });
          return;
        }
      } catch {
        // Ignorer
      }
      setStatusMessage({ type: 'success', text: message });
      return;
    }

    try {
      await Share.share({ message, url });
    } catch {
      // Ignorer
    }
  };

  const initials = fullName
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const savedCat = profileData?.objective_category
    ? CATEGORY_CONFIG[profileData.objective_category]
    : null;
  const accent = savedCat?.color ?? '#3B82F6';
  const isPublicSaved = profileData?.account_type === 'public';
  const starsCount = profileData?.stars_count || 0;

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="light-content" backgroundColor="#070E26" />

      {/* EN-TÊTE */}
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} accessibilityLabel="Retour" onPress={goHome}>
          <Ionicons name="arrow-back" size={22} color="#FFFFFF" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Mon profil</Text>
        <View style={{ width: 38 }} />
      </View>

      {loadingProfile ? (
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
          <View style={styles.pageRow}>
            {/* ===== Aperçu de mon profil ===== */}
            <View style={styles.leftPane}>
              <TouchableOpacity
                style={styles.heroPhoto}
                activeOpacity={0.9}
                onPress={pickAndUploadAvatar}
                disabled={uploadingAvatar}
              >
                {avatarUrl ? (
                  <Image
                    source={{ uri: avatarUrl }}
                    style={StyleSheet.absoluteFillObject}
                    resizeMode="cover"
                  />
                ) : (
                  <Text style={styles.heroInitials}>{initials || 'U'}</Text>
                )}

                <View style={styles.cameraPill}>
                  {uploadingAvatar ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <Ionicons name="camera" size={16} color="#FFFFFF" />
                  )}
                  <Text style={styles.cameraPillText}>
                    {uploadingAvatar ? 'Envoi...' : 'Changer la photo'}
                  </Text>
                </View>

                <View style={styles.heroOverlay}>
                  <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                    <Text style={styles.heroName} numberOfLines={2}>
                      {fullName || 'Utilisateur'}
                    </Text>
                    {isVerified && (
                      <Ionicons
                        name="checkmark-circle"
                        size={24}
                        color="#3B82F6"
                        style={{ marginLeft: 8 }}
                      />
                    )}
                  </View>
                  <View style={styles.heroMeta}>
                    {isPublicSaved && savedCat ? (
                      <>
                        <Ionicons name={savedCat.icon} size={16} color={savedCat.color} />
                        <Text style={[styles.heroCategory, { color: savedCat.color }]}>
                          {savedCat.label}
                        </Text>
                      </>
                    ) : (
                      <Text style={styles.heroPrivate}>{email}</Text>
                    )}
                  </View>
                </View>
              </TouchableOpacity>

              <View style={styles.previewInfo}>
                {isPublicSaved ? (
                  <>
                    <View style={[styles.objectiveWrap, { borderLeftColor: accent }]}>
                      <Text style={[styles.objectiveLabel, { color: accent }]}>Objectif</Text>
                      <Text style={styles.objectiveText}>
                        {profileData?.objective_description || 'Aucune description renseignée.'}
                      </Text>
                    </View>

                    <View style={styles.statsRow}>
                      <View style={styles.statItem}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                          <Ionicons name="star" size={18} color="#FBBF24" />
                          <Text style={styles.statValue}>
                            {starsCount > 0 ? Number(profileData?.stars_avg || 0).toFixed(1) : '–'}
                          </Text>
                        </View>
                        <Text style={styles.statLabel}>{starsCount} avis</Text>
                      </View>
                      <View style={styles.statDivider} />
                      <View style={styles.statItem}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                          <Ionicons name="chatbubble-outline" size={17} color="#94A3B8" />
                          <Text style={styles.statValue}>{profileData?.comments_count || 0}</Text>
                        </View>
                        <Text style={styles.statLabel}>commentaires</Text>
                      </View>
                      <View style={styles.statDivider} />
                      <View style={styles.statItem}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                          <Ionicons name="eye-outline" size={18} color="#94A3B8" />
                          <Text style={styles.statValue}>{profileData?.views_count || 0}</Text>
                        </View>
                        <Text style={styles.statLabel}>vues</Text>
                      </View>
                    </View>

                    {profileData?.slug ? (
                      <View style={styles.actionsRow}>
                        <TouchableOpacity style={styles.outlineBtn} onPress={handleOpenPublicPage}>
                          <Ionicons name="open-outline" size={17} color="#93C5FD" />
                          <Text style={styles.outlineBtnText}>Voir ma page publique</Text>
                        </TouchableOpacity>
                        <TouchableOpacity style={styles.outlineBtn} onPress={handleShareMyProfile}>
                          <Ionicons name="share-social-outline" size={17} color="#93C5FD" />
                          <Text style={styles.outlineBtnText}>Partager mon lien</Text>
                        </TouchableOpacity>
                      </View>
                    ) : null}
                  </>
                ) : (
                  <View style={styles.privateNotice}>
                    <Ionicons name="lock-closed-outline" size={20} color="#F59E0B" />
                    <Text style={styles.privateNoticeText}>
                      Votre compte est privé : il n’apparaît pas dans la liste des profils. Passez en
                      public pour être découvert et recevoir des étoiles et des commentaires.
                    </Text>
                  </View>
                )}
              </View>
            </View>

            {/* ===== Formulaire ===== */}
            <View style={styles.formPane}>
              <Text style={styles.formTitle}>Modifier mon profil</Text>
              <Text style={styles.emailText}>{email}</Text>

              {statusMessage && (
                <View
                  style={[
                    styles.statusBanner,
                    statusMessage.type === 'success' ? styles.statusSuccess : styles.statusError,
                  ]}
                >
                  <Text
                    style={
                      statusMessage.type === 'success'
                        ? styles.statusSuccessText
                        : styles.statusErrorText
                    }
                  >
                    {statusMessage.text}
                  </Text>
                </View>
              )}

              <Text style={styles.label}>Visibilité du compte</Text>
              <View style={styles.switchRow}>
                <TouchableOpacity
                  style={[styles.switchBtn, accountType === 'public' && styles.switchBtnActive]}
                  onPress={() => setAccountType('public')}
                >
                  <Ionicons
                    name="globe-outline"
                    size={16}
                    color={accountType === 'public' ? '#FFFFFF' : '#94A3B8'}
                  />
                  <Text
                    style={[
                      styles.switchBtnText,
                      accountType === 'public' && styles.switchBtnTextActive,
                    ]}
                  >
                    Public (affiché)
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.switchBtn, accountType === 'private' && styles.switchBtnActive]}
                  onPress={() => setAccountType('private')}
                >
                  <Ionicons
                    name="lock-closed-outline"
                    size={16}
                    color={accountType === 'private' ? '#FFFFFF' : '#94A3B8'}
                  />
                  <Text
                    style={[
                      styles.switchBtnText,
                      accountType === 'private' && styles.switchBtnTextActive,
                    ]}
                  >
                    Privé (masqué)
                  </Text>
                </TouchableOpacity>
              </View>

              <Text style={styles.label}>Nom complet</Text>
              <TextInput
                style={styles.input}
                value={fullName}
                onChangeText={setFullName}
                placeholder="Votre nom complet"
                placeholderTextColor="#64748B"
              />

              {accountType === 'public' && (
                <>
                  <Text style={styles.label}>Catégorie d’objectif</Text>
                  <View style={styles.categoryRow}>
                    {(Object.keys(CATEGORY_CONFIG) as ObjectiveCategory[]).map((key) => {
                      const cfg = CATEGORY_CONFIG[key];
                      const selected = objectiveCategory === key;
                      return (
                        <TouchableOpacity
                          key={key}
                          style={[
                            styles.categoryBtn,
                            selected && { borderColor: cfg.color, backgroundColor: cfg.bg },
                          ]}
                          onPress={() => setObjectiveCategory(key)}
                        >
                          <Ionicons
                            name={cfg.icon}
                            size={16}
                            color={selected ? cfg.color : '#94A3B8'}
                          />
                          <Text
                            style={[styles.categoryBtnText, selected && { color: cfg.color }]}
                          >
                            {cfg.label}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>

                  <Text style={styles.label}>Votre objectif</Text>
                  <TextInput
                    style={[styles.input, styles.textArea]}
                    value={objectiveDescription}
                    onChangeText={setObjectiveDescription}
                    placeholder="Décrivez clairement la relation recherchée..."
                    placeholderTextColor="#64748B"
                    multiline
                    numberOfLines={5}
                  />
                  <Text style={styles.hint}>
                    {objectiveDescription.trim().length}/10 caractères minimum
                  </Text>
                </>
              )}

              <TouchableOpacity
                style={styles.saveBtn}
                onPress={handleSaveProfile}
                disabled={saving}
                activeOpacity={0.85}
              >
                {saving ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={styles.saveBtnText}>Enregistrer les modifications</Text>
                )}
              </TouchableOpacity>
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

  // Mise en page plein écran
  pageScroll: { flexGrow: 1 },
  pageRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    flexGrow: 1,
    alignContent: 'stretch',
  },
  leftPane: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 420,
    maxWidth: '100%',
  },
  heroPhoto: {
    flexGrow: 1,
    minHeight: 340,
    backgroundColor: 'rgba(59, 130, 246, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  heroInitials: { color: '#FFFFFF', fontSize: 72, fontWeight: '800' },
  cameraPill: {
    position: 'absolute',
    top: 14,
    right: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: 'rgba(7, 14, 38, 0.75)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.2)',
  },
  cameraPillText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  heroOverlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 22,
    paddingVertical: 18,
    backgroundColor: 'rgba(7, 14, 38, 0.72)',
  },
  heroName: {
    color: '#FFFFFF',
    fontSize: 28,
    fontWeight: '800',
    letterSpacing: -0.5,
    flexShrink: 1,
  },
  heroMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 6,
  },
  heroCategory: { fontSize: 14, fontWeight: '700' },
  heroPrivate: { color: '#94A3B8', fontSize: 13, fontWeight: '600' },

  previewInfo: {
    padding: 22,
  },
  objectiveWrap: {
    borderLeftWidth: 3,
    paddingLeft: 16,
  },
  objectiveLabel: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 1,
    textTransform: 'uppercase',
    marginBottom: 6,
  },
  objectiveText: {
    color: '#F1F5F9',
    fontSize: 16,
    lineHeight: 24,
  },
  statsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 22,
    paddingVertical: 14,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.16)',
  },
  statItem: {
    flex: 1,
    alignItems: 'center',
    gap: 4,
  },
  statValue: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '800',
  },
  statLabel: {
    color: '#94A3B8',
    fontSize: 12,
    fontWeight: '600',
  },
  statDivider: {
    width: 1,
    height: 32,
    backgroundColor: 'rgba(148, 163, 184, 0.16)',
  },
  actionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginTop: 18,
  },
  outlineBtn: {
    flexGrow: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(147, 197, 253, 0.4)',
    backgroundColor: 'rgba(59, 130, 246, 0.1)',
  },
  outlineBtnText: {
    color: '#93C5FD',
    fontSize: 13,
    fontWeight: '700',
  },
  privateNotice: {
    flexDirection: 'row',
    gap: 12,
    padding: 14,
    borderRadius: 12,
    backgroundColor: 'rgba(245, 158, 11, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.35)',
  },
  privateNoticeText: {
    flex: 1,
    color: '#FDE68A',
    fontSize: 13,
    lineHeight: 19,
  },

  // Formulaire
  formPane: {
    flexGrow: 1.1,
    flexShrink: 1,
    flexBasis: 440,
    maxWidth: '100%',
    padding: 22,
    paddingBottom: 36,
    borderLeftWidth: 0,
  },
  formTitle: {
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  emailText: {
    fontSize: 13,
    color: '#94A3B8',
    marginTop: 4,
    marginBottom: 6,
  },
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
  statusError: {
    backgroundColor: 'rgba(239, 68, 68, 0.14)',
    borderColor: '#EF4444',
  },
  statusSuccessText: {
    color: '#6EE7B7',
    fontSize: 13,
    fontWeight: '600',
  },
  statusErrorText: {
    color: '#FCA5A5',
    fontSize: 13,
    fontWeight: '600',
  },
  label: {
    color: '#CBD5E1',
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 8,
    marginTop: 18,
  },
  switchRow: {
    flexDirection: 'row',
    gap: 10,
  },
  switchBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: '#0D1B4B',
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.25)',
  },
  switchBtnActive: {
    borderColor: '#3B82F6',
    backgroundColor: 'rgba(59, 130, 246, 0.2)',
  },
  switchBtnText: {
    color: '#94A3B8',
    fontSize: 12,
    fontWeight: '700',
  },
  switchBtnTextActive: {
    color: '#FFFFFF',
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
  textArea: {
    minHeight: 120,
    textAlignVertical: 'top',
  },
  hint: {
    color: '#64748B',
    fontSize: 12,
    marginTop: 6,
  },
  categoryRow: {
    flexDirection: 'row',
    gap: 8,
  },
  categoryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 11,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.25)',
    backgroundColor: '#0D1B4B',
  },
  categoryBtnText: {
    color: '#94A3B8',
    fontSize: 12,
    fontWeight: '700',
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
});
