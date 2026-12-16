import React, { useState, useEffect, useCallback } from 'react';
import {
  StyleSheet,
  Text,
  View,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  Modal,
  TextInput,
  KeyboardAvoidingView,
  Platform,
  SafeAreaView,
  StatusBar,
  ScrollView,
  Alert,
  Image,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { API_BASE_URL } from '../lib/api';

const SESSION_STORAGE_KEY = '@new_relation_user_session';

type ObjectiveCategory = 'business' | 'love' | 'friendship';
type AccountType = 'public' | 'private';

interface PublicProfile {
  id: string;
  full_name: string;
  account_type: AccountType;
  objective_category: ObjectiveCategory | null;
  objective_description: string | null;
  is_verified: boolean;
  avatar_url: string | null;
  display_rank: number;
  created_at: string;
}

interface AuthSession {
  access_token: string;
  refresh_token: string;
  user: {
    id: string;
    email: string;
  };
  profile: {
    id: string;
    full_name: string;
    email: string;
    account_type: AccountType;
    objective_category: ObjectiveCategory | null;
    objective_description: string | null;
    is_verified: boolean;
    avatar_url: string | null;
  } | null;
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

export default function IndexScreen() {
  const router = useRouter();

  // Fil public
  const [profiles, setProfiles] = useState<PublicProfile[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [selectedCategory, setSelectedCategory] = useState<ObjectiveCategory | 'all'>('all');
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [failedAvatars, setFailedAvatars] = useState<Record<string, boolean>>({});

  // Session utilisateur connecté (persistée via AsyncStorage)
  const [session, setSession] = useState<AuthSession | null>(null);

  // Modale Auth (Inscription / Confirmation Email / Connexion / Mot de passe oublié)
  const [authModalVisible, setAuthModalVisible] = useState<boolean>(false);
  const [authMode, setAuthMode] = useState<
    'login' | 'register' | 'confirm_sent' | 'forgot' | 'forgot_sent'
  >('register');
  const [authLoading, setAuthLoading] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Champs formulaire Auth
  const [fullName, setFullName] = useState<string>('');
  const [email, setEmail] = useState<string>('');
  const [password, setPassword] = useState<string>('');
  const [accountType, setAccountType] = useState<AccountType>('public');
  const [objectiveCategory, setObjectiveCategory] = useState<ObjectiveCategory>('business');
  const [objectiveDescription, setObjectiveDescription] = useState<string>('');

  // Cible en attente si l'utilisateur a cliqué sur "Messagerie" avant de se connecter
  const [pendingChatTarget, setPendingChatTarget] = useState<PublicProfile | null>(null);

  // Restauration de la session depuis AsyncStorage au démarrage
  useEffect(() => {
    const restoreSession = async () => {
      try {
        const stored = await AsyncStorage.getItem(SESSION_STORAGE_KEY);
        if (stored) {
          const parsed: AuthSession = JSON.parse(stored);
          if (parsed?.access_token && parsed?.user?.id) {
            setSession(parsed);
          }
        }
      } catch (err) {
        console.warn('Erreur lecture session AsyncStorage :', err);
      }
    };
    restoreSession();
  }, []);

  const persistSession = async (newSession: AuthSession) => {
    setSession(newSession);
    try {
      await AsyncStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(newSession));
    } catch (err) {
      console.warn('Erreur sauvegarde session AsyncStorage :', err);
    }
  };

  const handleLogout = async () => {
    const performLogout = async () => {
      setSession(null);
      try {
        await AsyncStorage.removeItem(SESSION_STORAGE_KEY);
      } catch (err) {
        console.warn('Erreur suppression session AsyncStorage :', err);
      }
    };

    if (Platform.OS === 'web') {
      await performLogout();
      return;
    }

    Alert.alert('Déconnexion', 'Voulez-vous vous déconnecter de votre compte ?', [
      { text: 'Annuler', style: 'cancel' },
      { text: 'Déconnexion', style: 'destructive', onPress: performLogout },
    ]);
  };

  const loadProfiles = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setFetchError(null);

      try {
        const params = new URLSearchParams({
          action: 'list',
          limit: '50',
          offset: '0',
        });

        if (selectedCategory !== 'all') {
          params.append('category', selectedCategory);
        }

        const response = await fetch(`${API_BASE_URL}/profiles/public?${params.toString()}`);
        const json = await response.json();

        if (!response.ok) {
          throw new Error(json.error || 'Erreur lors du chargement des profils.');
        }

        setFailedAvatars({});
        setProfiles(json.profiles || []);
      } catch (err: any) {
        setFetchError(err.message || 'Impossible de contacter le serveur.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [selectedCategory]
  );

  useEffect(() => {
    loadProfiles();
  }, [loadProfiles]);

  const openAuthModal = (
    mode: 'login' | 'register' | 'confirm_sent' | 'forgot' | 'forgot_sent',
    targetProfile: PublicProfile | null = null
  ) => {
    setAuthError(null);
    setPendingChatTarget(targetProfile);
    setAuthMode(mode);
    setAuthModalVisible(true);
  };

  const handleOpenChat = (target: PublicProfile) => {
    if (session?.access_token) {
      if (session.user.id === target.id) {
        Alert.alert('Information', 'Vous ne pouvez pas démarrer une conversation avec vous-même.');
        return;
      }
      router.push({
        pathname: '/chat/[id]',
        params: {
          id: target.id,
          name: target.full_name,
          verified: target.is_verified ? '1' : '0',
        },
      });
      return;
    }

    setAccountType('private');
    openAuthModal('register', target);
  };

  const handleRegister = async () => {
    setAuthError(null);
    setAuthLoading(true);
    try {
      const response = await fetch(`${API_BASE_URL}/auth`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'register',
          full_name: fullName.trim(),
          email: email.trim().toLowerCase(),
          password,
          account_type: accountType,
          objective_category: accountType === 'public' ? objectiveCategory : undefined,
          objective_description: accountType === 'public' ? objectiveDescription.trim() : undefined,
        }),
      });

      const json = await response.json();
      if (!response.ok) {
        throw new Error(json.error || 'Échec de l’inscription.');
      }

      setAuthMode('confirm_sent');
    } catch (err: any) {
      setAuthError(err.message);
    } finally {
      setAuthLoading(false);
    }
  };

  const handleResendConfirmation = async () => {
    setAuthError(null);
    setAuthLoading(true);
    try {
      const response = await fetch(`${API_BASE_URL}/auth`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'resend_confirmation',
          email: email.trim().toLowerCase(),
        }),
      });

      const json = await response.json();
      if (!response.ok) {
        throw new Error(json.error || 'Impossible de renvoyer l’email.');
      }
      Alert.alert(
        'Email envoyé',
        'Un nouvel email de confirmation vient d’être envoyé à votre adresse.'
      );
    } catch (err: any) {
      setAuthError(err.message);
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogin = async () => {
    setAuthError(null);
    setAuthLoading(true);
    try {
      const response = await fetch(`${API_BASE_URL}/auth`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'login',
          email: email.trim().toLowerCase(),
          password,
        }),
      });

      const json = await response.json();
      if (!response.ok) {
        throw new Error(json.error || 'Identifiants incorrects.');
      }

      const newSession: AuthSession = {
        access_token: json.access_token,
        refresh_token: json.refresh_token,
        user: json.user,
        profile: json.profile,
      };

      await persistSession(newSession);
      setAuthModalVisible(false);

      if (json.profile?.account_type === 'public') {
        loadProfiles(true);
      }

      if (pendingChatTarget) {
        const target = pendingChatTarget;
        setPendingChatTarget(null);
        router.push({
          pathname: '/chat/[id]',
          params: {
            id: target.id,
            name: target.full_name,
            verified: target.is_verified ? '1' : '0',
          },
        });
      }
    } catch (err: any) {
      setAuthError(err.message);
    } finally {
      setAuthLoading(false);
    }
  };

  const handleForgotPassword = async () => {
    setAuthError(null);
    setAuthLoading(true);
    try {
      const response = await fetch(`${API_BASE_URL}/auth`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'forgot_password',
          email: email.trim().toLowerCase(),
        }),
      });

      const json = await response.json();
      if (!response.ok) {
        throw new Error(json.error || 'Erreur lors de la demande.');
      }

      setAuthMode('forgot_sent');
    } catch (err: any) {
      setAuthError(err.message);
    } finally {
      setAuthLoading(false);
    }
  };

  const renderProfileCard = ({ item }: { item: PublicProfile }) => {
    const cat = item.objective_category ? CATEGORY_CONFIG[item.objective_category] : null;
    const initials = item.full_name
      .split(' ')
      .map((part) => part[0])
      .join('')
      .slice(0, 2)
      .toUpperCase();
    const showAvatarImage = Boolean(item.avatar_url && !failedAvatars[item.id]);

    return (
      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <View style={styles.avatar}>
            {showAvatarImage ? (
              <Image
                source={{ uri: item.avatar_url! }}
                style={styles.avatarImage}
                onError={() =>
                  setFailedAvatars((prev) => ({
                    ...prev,
                    [item.id]: true,
                  }))
                }
              />
            ) : (
              <Text style={styles.avatarText}>{initials || 'U'}</Text>
            )}
          </View>

          <View style={styles.identityBlock}>
            <View style={styles.nameRow}>
              <Text style={styles.fullName} numberOfLines={1}>
                {item.full_name}
              </Text>
              {item.is_verified && (
                <Ionicons
                  name="checkmark-circle"
                  size={18}
                  color="#3B82F6"
                  style={styles.verifiedIcon}
                />
              )}
            </View>

            {cat && (
              <View style={[styles.categoryBadge, { backgroundColor: cat.bg }]}>
                <Ionicons name={cat.icon} size={13} color={cat.color} />
                <Text style={[styles.categoryText, { color: cat.color }]}>{cat.label}</Text>
              </View>
            )}
          </View>
        </View>

        <View style={styles.objectiveBox}>
          <Text style={styles.objectiveLabel}>OBJECTIF</Text>
          <Text style={styles.objectiveDescription}>
            {item.objective_description || 'Aucune description renseignée.'}
          </Text>
        </View>

        <TouchableOpacity
          style={styles.messageButton}
          activeOpacity={0.85}
          onPress={() => handleOpenChat(item)}
        >
          <Ionicons name="chatbubble-ellipses" size={18} color="#FFFFFF" />
          <Text style={styles.messageButtonText}>Messagerie</Text>
        </TouchableOpacity>
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="light-content" backgroundColor="#070E26" />

      {/* EN-TÊTE */}
      <View style={styles.header}>
        <View>
          <Text style={styles.brandTitle}>NEW RELATION</Text>
          <Text style={styles.brandSubtitle}>Affaires • Amour • Amitié</Text>
        </View>

        {session ? (
          <View style={styles.headerActions}>
            <TouchableOpacity
              style={styles.iconActionBtn}
              accessibilityLabel="Amis et messages"
              onPress={() => router.push('/conversations')}
            >
              <Ionicons name="people" size={20} color="#FFFFFF" />
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.iconActionBtn}
              accessibilityLabel="Mon profil"
              onPress={() => router.push('/profile')}
            >
              {session.profile?.avatar_url ? (
                <Image
                  source={{ uri: session.profile.avatar_url }}
                  style={styles.headerAvatarImg}
                />
              ) : (
                <Ionicons name="person-circle" size={22} color="#FFFFFF" />
              )}
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.logoutIconBtn}
              accessibilityLabel="Déconnexion"
              onPress={handleLogout}
            >
              <Ionicons name="log-out-outline" size={20} color="#FCA5A5" />
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.headerActions}>
            <TouchableOpacity
              style={styles.loginBtn}
              onPress={() => openAuthModal('login', null)}
            >
              <Text style={styles.loginBtnText}>Connexion</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.registerBtn}
              onPress={() => {
                setAccountType('public');
                openAuthModal('register', null);
              }}
            >
              <Text style={styles.registerBtnText}>Inscription</Text>
            </TouchableOpacity>
          </View>
        )}
      </View>

      {/* FILTRES PAR OBJECTIF */}
      <View style={styles.filterBar}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterScroll}>
          <TouchableOpacity
            style={[styles.filterChip, selectedCategory === 'all' && styles.filterChipActive]}
            onPress={() => setSelectedCategory('all')}
          >
            <Text style={[styles.filterChipText, selectedCategory === 'all' && styles.filterChipTextActive]}>
              Tous
            </Text>
          </TouchableOpacity>

          {(Object.keys(CATEGORY_CONFIG) as ObjectiveCategory[]).map((key) => {
            const cfg = CATEGORY_CONFIG[key];
            const active = selectedCategory === key;
            return (
              <TouchableOpacity
                key={key}
                style={[styles.filterChip, active && styles.filterChipActive]}
                onPress={() => setSelectedCategory(key)}
              >
                <Ionicons
                  name={cfg.icon}
                  size={14}
                  color={active ? '#FFFFFF' : '#94A3B8'}
                  style={{ marginRight: 6 }}
                />
                <Text style={[styles.filterChipText, active && styles.filterChipTextActive]}>
                  {cfg.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {/* LISTE VERTICALE DES COMPTES PUBLICS */}
      {loading ? (
        <View style={styles.centerState}>
          <ActivityIndicator size="large" color="#3B82F6" />
          <Text style={styles.stateText}>Chargement des profils publics...</Text>
        </View>
      ) : fetchError ? (
        <View style={styles.centerState}>
          <Ionicons name="cloud-offline-outline" size={42} color="#EF4444" />
          <Text style={styles.errorText}>{fetchError}</Text>
          <TouchableOpacity style={styles.retryButton} onPress={() => loadProfiles()}>
            <Text style={styles.retryButtonText}>Réessayer</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          data={profiles}
          keyExtractor={(item) => item.id}
          renderItem={renderProfileCard}
          contentContainerStyle={styles.listContainer}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => loadProfiles(true)}
              tintColor="#3B82F6"
            />
          }
          ListEmptyComponent={
            <View style={styles.centerState}>
              <Ionicons name="people-outline" size={44} color="#64748B" />
              <Text style={styles.stateText}>Aucun compte public disponible pour le moment.</Text>
            </View>
          }
        />
      )}

      {/* MODALE INSCRIPTION / CONFIRMATION EMAIL / CONNEXION / MOT DE PASSE OUBLIÉ */}
      <Modal
        visible={authModalVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setAuthModalVisible(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalOverlay}
        >
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                {authMode === 'register' &&
                  (pendingChatTarget
                    ? `Écrire à ${pendingChatTarget.full_name}`
                    : 'Créer un compte')}
                {authMode === 'confirm_sent' && 'Confirmez votre email'}
                {authMode === 'login' && 'Connexion'}
                {authMode === 'forgot' && 'Mot de passe oublié'}
                {authMode === 'forgot_sent' && 'Email envoyé'}
              </Text>
              <TouchableOpacity onPress={() => setAuthModalVisible(false)}>
                <Ionicons name="close" size={24} color="#94A3B8" />
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false}>
              {authError && (
                <View style={styles.modalErrorBox}>
                  <Text style={styles.modalErrorText}>{authError}</Text>
                </View>
              )}

              {/* FORMULAIRE INSCRIPTION */}
              {authMode === 'register' && (
                <>
                  <Text style={styles.inputLabel}>Type de compte</Text>
                  <View style={styles.accountTypeSwitch}>
                    <TouchableOpacity
                      style={[
                        styles.typeOption,
                        accountType === 'public' && styles.typeOptionActive,
                      ]}
                      onPress={() => setAccountType('public')}
                    >
                      <Text
                        style={[
                          styles.typeOptionText,
                          accountType === 'public' && styles.typeOptionTextActive,
                        ]}
                      >
                        Compte Public (Visible)
                      </Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={[
                        styles.typeOption,
                        accountType === 'private' && styles.typeOptionActive,
                      ]}
                      onPress={() => setAccountType('private')}
                    >
                      <Text
                        style={[
                          styles.typeOptionText,
                          accountType === 'private' && styles.typeOptionTextActive,
                        ]}
                      >
                        Compte Privé
                      </Text>
                    </TouchableOpacity>
                  </View>

                  <Text style={styles.inputLabel}>Nom complet</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="Ex: Sébastien Ebo"
                    placeholderTextColor="#64748B"
                    value={fullName}
                    onChangeText={setFullName}
                  />

                  <Text style={styles.inputLabel}>Adresse Email</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="exemple@email.com"
                    placeholderTextColor="#64748B"
                    keyboardType="email-address"
                    autoCapitalize="none"
                    value={email}
                    onChangeText={setEmail}
                  />

                  <Text style={styles.inputLabel}>Mot de passe</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="Minimum 6 caractères"
                    placeholderTextColor="#64748B"
                    secureTextEntry
                    value={password}
                    onChangeText={setPassword}
                  />

                  {accountType === 'public' && (
                    <>
                      <Text style={styles.inputLabel}>Votre objectif</Text>
                      <View style={styles.categoryPickerRow}>
                        {(Object.keys(CATEGORY_CONFIG) as ObjectiveCategory[]).map((key) => {
                          const cfg = CATEGORY_CONFIG[key];
                          const selected = objectiveCategory === key;
                          return (
                            <TouchableOpacity
                              key={key}
                              style={[
                                styles.categoryPickBtn,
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
                                  styles.categoryPickText,
                                  selected && { color: cfg.color },
                                ]}
                              >
                                {cfg.label}
                              </Text>
                            </TouchableOpacity>
                          );
                        })}
                      </View>

                      <Text style={styles.inputLabel}>Description de votre objectif</Text>
                      <TextInput
                        style={[styles.input, styles.textArea]}
                        placeholder="Décrivez clairement la relation recherchée..."
                        placeholderTextColor="#64748B"
                        multiline
                        numberOfLines={3}
                        value={objectiveDescription}
                        onChangeText={setObjectiveDescription}
                      />
                    </>
                  )}

                  <TouchableOpacity
                    style={styles.submitBtn}
                    onPress={handleRegister}
                    disabled={authLoading}
                  >
                    {authLoading ? (
                      <ActivityIndicator color="#FFFFFF" />
                    ) : (
                      <Text style={styles.submitBtnText}>S'inscrire</Text>
                    )}
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.switchLink}
                    onPress={() => {
                      setAuthError(null);
                      setAuthMode('login');
                    }}
                  >
                    <Text style={styles.switchLinkText}>
                      Déjà inscrit ? Se connecter
                    </Text>
                  </TouchableOpacity>
                </>
              )}

              {/* CONFIRMATION EMAIL ENVOYÉE */}
              {authMode === 'confirm_sent' && (
                <View style={styles.infoPanel}>
                  <Ionicons name="mail-unread-outline" size={44} color="#3B82F6" />
                  <Text style={styles.infoPanelTitle}>Vérifiez votre boîte mail</Text>
                  <Text style={styles.helperTextCenter}>
                    Un email de confirmation a été envoyé à{' '}
                    <Text style={styles.emailHighlight}>{email}</Text>. Ouvrez le lien dans
                    l’email pour activer votre compte, puis connectez-vous.
                  </Text>

                  <TouchableOpacity
                    style={[styles.submitBtn, { width: '100%' }]}
                    onPress={() => {
                      setAuthError(null);
                      setAuthMode('login');
                    }}
                  >
                    <Text style={styles.submitBtnText}>Aller à la connexion</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.switchLink}
                    onPress={handleResendConfirmation}
                    disabled={authLoading}
                  >
                    <Text style={styles.switchLinkText}>Renvoyer l’email de confirmation</Text>
                  </TouchableOpacity>
                </View>
              )}

              {/* CONNEXION */}
              {authMode === 'login' && (
                <>
                  <Text style={styles.inputLabel}>Adresse Email</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="exemple@email.com"
                    placeholderTextColor="#64748B"
                    keyboardType="email-address"
                    autoCapitalize="none"
                    value={email}
                    onChangeText={setEmail}
                  />

                  <Text style={styles.inputLabel}>Mot de passe</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="Votre mot de passe"
                    placeholderTextColor="#64748B"
                    secureTextEntry
                    value={password}
                    onChangeText={setPassword}
                  />

                  <TouchableOpacity
                    style={styles.forgotLink}
                    onPress={() => {
                      setAuthError(null);
                      setAuthMode('forgot');
                    }}
                  >
                    <Text style={styles.forgotLinkText}>Mot de passe oublié ?</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.submitBtn}
                    onPress={handleLogin}
                    disabled={authLoading}
                  >
                    {authLoading ? (
                      <ActivityIndicator color="#FFFFFF" />
                    ) : (
                      <Text style={styles.submitBtnText}>Se connecter</Text>
                    )}
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.switchLink}
                    onPress={() => {
                      setAuthError(null);
                      setAuthMode('register');
                    }}
                  >
                    <Text style={styles.switchLinkText}>
                      Pas encore de compte ? S'inscrire
                    </Text>
                  </TouchableOpacity>
                </>
              )}

              {/* MOT DE PASSE OUBLIÉ */}
              {authMode === 'forgot' && (
                <>
                  <Text style={styles.helperText}>
                    Entrez votre adresse email pour recevoir un lien de réinitialisation de mot de passe.
                  </Text>

                  <Text style={styles.inputLabel}>Adresse Email</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="exemple@email.com"
                    placeholderTextColor="#64748B"
                    keyboardType="email-address"
                    autoCapitalize="none"
                    value={email}
                    onChangeText={setEmail}
                  />

                  <TouchableOpacity
                    style={styles.submitBtn}
                    onPress={handleForgotPassword}
                    disabled={authLoading}
                  >
                    {authLoading ? (
                      <ActivityIndicator color="#FFFFFF" />
                    ) : (
                      <Text style={styles.submitBtnText}>Envoyer l'email</Text>
                    )}
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.switchLink}
                    onPress={() => setAuthMode('login')}
                  >
                    <Text style={styles.switchLinkText}>Retour à la connexion</Text>
                  </TouchableOpacity>
                </>
              )}

              {/* CONFIRMATION EMAIL MOT DE PASSE OUBLIÉ */}
              {authMode === 'forgot_sent' && (
                <View style={styles.infoPanel}>
                  <Ionicons name="checkmark-circle-outline" size={44} color="#10B981" />
                  <Text style={styles.infoPanelTitle}>Lien de réinitialisation envoyé</Text>
                  <Text style={styles.helperTextCenter}>
                    Consultez votre boîte mail (<Text style={styles.emailHighlight}>{email}</Text>)
                    et cliquez sur le lien reçu pour définir votre nouveau mot de passe.
                  </Text>

                  <TouchableOpacity
                    style={[styles.submitBtn, { width: '100%' }]}
                    onPress={() => {
                      setAuthError(null);
                      setAuthMode('login');
                    }}
                  >
                    <Text style={styles.submitBtnText}>Retour à la connexion</Text>
                  </TouchableOpacity>
                </View>
              )}
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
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
    paddingHorizontal: 18,
    paddingVertical: 14,
    backgroundColor: '#0D1B4B',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(59, 130, 246, 0.25)',
  },
  brandTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: 0.8,
  },
  brandSubtitle: {
    fontSize: 12,
    color: '#F59E0B',
    fontWeight: '600',
    marginTop: 2,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  loginBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.35)',
  },
  loginBtnText: {
    color: '#E2E8F0',
    fontSize: 13,
    fontWeight: '600',
  },
  registerBtn: {
    backgroundColor: '#3B82F6',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
  },
  registerBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  iconActionBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(59, 130, 246, 0.22)',
    borderWidth: 1,
    borderColor: 'rgba(59, 130, 246, 0.45)',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  headerAvatarImg: {
    width: 38,
    height: 38,
    borderRadius: 19,
  },
  logoutIconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(239, 68, 68, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterBar: {
    paddingVertical: 12,
    backgroundColor: '#0A1437',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.06)',
  },
  filterScroll: {
    paddingHorizontal: 16,
    gap: 8,
  },
  filterChip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
  },
  filterChipActive: {
    backgroundColor: '#3B82F6',
    borderColor: '#3B82F6',
  },
  filterChipText: {
    color: '#94A3B8',
    fontSize: 13,
    fontWeight: '600',
  },
  filterChipTextActive: {
    color: '#FFFFFF',
  },
  listContainer: {
    padding: 16,
    paddingBottom: 36,
    maxWidth: 720,
    width: '100%',
    alignSelf: 'center',
  },
  card: {
    backgroundColor: '#0D1B4B',
    borderRadius: 16,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: 'rgba(59, 130, 246, 0.25)',
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  avatar: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: 'rgba(59, 130, 246, 0.2)',
    borderWidth: 1.5,
    borderColor: '#3B82F6',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
    overflow: 'hidden',
  },
  avatarImage: {
    width: '100%',
    height: '100%',
  },
  avatarText: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '800',
  },
  identityBlock: {
    flex: 1,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  fullName: {
    fontSize: 17,
    fontWeight: '700',
    color: '#FFFFFF',
    flexShrink: 1,
  },
  verifiedIcon: {
    marginLeft: 6,
  },
  categoryBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    marginTop: 6,
    gap: 5,
  },
  categoryText: {
    fontSize: 12,
    fontWeight: '700',
  },
  objectiveBox: {
    marginTop: 14,
    padding: 12,
    borderRadius: 12,
    backgroundColor: 'rgba(7, 14, 38, 0.65)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.06)',
  },
  objectiveLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: '#F59E0B',
    letterSpacing: 1,
    marginBottom: 4,
  },
  objectiveDescription: {
    fontSize: 14,
    color: '#E2E8F0',
    lineHeight: 20,
  },
  messageButton: {
    marginTop: 14,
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
  centerState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  stateText: {
    color: '#94A3B8',
    fontSize: 14,
    marginTop: 12,
    textAlign: 'center',
  },
  errorText: {
    color: '#FCA5A5',
    fontSize: 14,
    marginTop: 10,
    textAlign: 'center',
  },
  retryButton: {
    marginTop: 14,
    backgroundColor: '#3B82F6',
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 10,
  },
  retryButtonText: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(3, 7, 18, 0.82)',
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
    marginBottom: 16,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#FFFFFF',
    flex: 1,
    paddingRight: 8,
  },
  modalErrorBox: {
    backgroundColor: 'rgba(239, 68, 68, 0.15)',
    borderWidth: 1,
    borderColor: '#EF4444',
    padding: 10,
    borderRadius: 10,
    marginBottom: 12,
  },
  modalErrorText: {
    color: '#FCA5A5',
    fontSize: 13,
  },
  infoPanel: {
    alignItems: 'center',
    paddingVertical: 10,
  },
  infoPanelTitle: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '800',
    marginTop: 12,
    marginBottom: 8,
  },
  helperText: {
    color: '#CBD5E1',
    fontSize: 13,
    lineHeight: 19,
    marginBottom: 14,
  },
  helperTextCenter: {
    color: '#CBD5E1',
    fontSize: 13,
    lineHeight: 20,
    textAlign: 'center',
    marginBottom: 12,
  },
  emailHighlight: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  inputLabel: {
    color: '#CBD5E1',
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 6,
    marginTop: 10,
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
    minHeight: 84,
    textAlignVertical: 'top',
  },
  accountTypeSwitch: {
    flexDirection: 'row',
    gap: 8,
  },
  typeOption: {
    flex: 1,
    paddingVertical: 10,
    paddingHorizontal: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(148, 163, 184, 0.25)',
    alignItems: 'center',
    backgroundColor: '#070E26',
  },
  typeOptionActive: {
    borderColor: '#3B82F6',
    backgroundColor: 'rgba(59, 130, 246, 0.2)',
  },
  typeOptionText: {
    color: '#94A3B8',
    fontSize: 12,
    fontWeight: '700',
  },
  typeOptionTextActive: {
    color: '#FFFFFF',
  },
  categoryPickerRow: {
    flexDirection: 'row',
    gap: 8,
  },
  categoryPickBtn: {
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
  categoryPickText: {
    color: '#94A3B8',
    fontSize: 12,
    fontWeight: '700',
  },
  forgotLink: {
    alignSelf: 'flex-end',
    marginTop: 8,
  },
  forgotLinkText: {
    color: '#F59E0B',
    fontSize: 12,
    fontWeight: '600',
  },
  submitBtn: {
    backgroundColor: '#3B82F6',
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 18,
  },
  submitBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
  },
  switchLink: {
    marginTop: 14,
    alignItems: 'center',
    paddingVertical: 6,
  },
  switchLinkText: {
    color: '#93C5FD',
    fontSize: 13,
    fontWeight: '600',
  },
});
