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

  const initials = fullName
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="light-content" backgroundColor="#070E26" />

      {/* EN-TÊTE */}
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={22} color="#FFFFFF" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Mon Profil</Text>
        <View style={{ width: 38 }} />
      </View>

      {loadingProfile ? (
        <View style={styles.centerState}>
          <ActivityIndicator size="large" color="#3B82F6" />
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
          {/* BLOC PHOTO DE PROFIL + BADGE */}
          <View style={styles.avatarSection}>
            <TouchableOpacity
              style={styles.avatarWrapper}
              onPress={pickAndUploadAvatar}
              disabled={uploadingAvatar}
              activeOpacity={0.85}
            >
              {avatarUrl ? (
                <Image source={{ uri: avatarUrl }} style={styles.avatarImg} />
              ) : (
                <Text style={styles.avatarInitials}>{initials || 'U'}</Text>
              )}

              <View style={styles.cameraBadge}>
                {uploadingAvatar ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Ionicons name="camera" size={16} color="#FFFFFF" />
                )}
              </View>
            </TouchableOpacity>

            <View style={styles.nameBadgeRow}>
              <Text style={styles.displayName}>{fullName || 'Utilisateur'}</Text>
              {isVerified && (
                <Ionicons
                  name="checkmark-circle"
                  size={20}
                  color="#3B82F6"
                  style={{ marginLeft: 6 }}
                />
              )}
            </View>
            <Text style={styles.emailText}>{email}</Text>
          </View>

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

          {/* FORMULAIRE DE MISE À JOUR */}
          <View style={styles.formCard}>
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
                  Public (Affiché)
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
                  Privé (Masqué)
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
                          style={[
                            styles.categoryBtnText,
                            selected && { color: cfg.color },
                          ]}
                        >
                          {cfg.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                <Text style={styles.label}>Description de votre objectif</Text>
                <TextInput
                  style={[styles.input, styles.textArea]}
                  value={objectiveDescription}
                  onChangeText={setObjectiveDescription}
                  placeholder="Décrivez votre objectif en affaires, amour ou amitié..."
                  placeholderTextColor="#64748B"
                  multiline
                  numberOfLines={4}
                />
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
    fontSize: 17,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  centerState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  container: {
    padding: 18,
    paddingBottom: 40,
    maxWidth: 640,
    width: '100%',
    alignSelf: 'center',
  },
  avatarSection: {
    alignItems: 'center',
    marginBottom: 20,
    marginTop: 6,
  },
  avatarWrapper: {
    width: 104,
    height: 104,
    borderRadius: 52,
    backgroundColor: 'rgba(59, 130, 246, 0.2)',
    borderWidth: 2,
    borderColor: '#3B82F6',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  avatarImg: {
    width: 100,
    height: 100,
    borderRadius: 50,
  },
  avatarInitials: {
    color: '#FFFFFF',
    fontSize: 32,
    fontWeight: '800',
  },
  cameraBadge: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#3B82F6',
    borderWidth: 2,
    borderColor: '#070E26',
    alignItems: 'center',
    justifyContent: 'center',
  },
  nameBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 12,
  },
  displayName: {
    fontSize: 20,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  emailText: {
    fontSize: 13,
    color: '#94A3B8',
    marginTop: 4,
  },
  statusBanner: {
    padding: 12,
    borderRadius: 12,
    marginBottom: 14,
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
  formCard: {
    backgroundColor: '#0D1B4B',
    borderRadius: 18,
    padding: 18,
    borderWidth: 1,
    borderColor: 'rgba(59, 130, 246, 0.25)',
  },
  label: {
    color: '#CBD5E1',
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 8,
    marginTop: 12,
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
    paddingVertical: 11,
    borderRadius: 12,
    backgroundColor: '#070E26',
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
    backgroundColor: '#070E26',
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.25)',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: '#FFFFFF',
    fontSize: 14,
  },
  textArea: {
    minHeight: 96,
    textAlignVertical: 'top',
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
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.25)',
    backgroundColor: '#070E26',
  },
  categoryBtnText: {
    color: '#94A3B8',
    fontSize: 12,
    fontWeight: '700',
  },
  saveBtn: {
    backgroundColor: '#3B82F6',
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 22,
  },
  saveBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
  },
});
