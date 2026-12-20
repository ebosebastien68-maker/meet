// components/AuthModal.tsx — Inscription / Connexion / Mot de passe oublié
import React, { useState, useEffect } from 'react';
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
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { API_BASE_URL } from '../lib/api';
import i18next from '../i18n';
import { SUPPORTED_LANGUAGES, AppLanguage, saveStoredLanguage } from '../services/storage';

export type ObjectiveCategory = 'business' | 'love' | 'friendship';
export type AccountType = 'public' | 'private';
export type AuthMode = 'login' | 'register' | 'confirm_sent' | 'forgot' | 'forgot_sent';

export interface AuthSession {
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

export const CATEGORY_CONFIG: Record<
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

interface AuthModalProps {
  visible: boolean;
  initialMode: 'login' | 'register';
  initialAccountType: AccountType;
  pendingChatTarget: { full_name: string } | null;
  onClose: () => void;
  onLoginSuccess: (session: AuthSession) => void | Promise<void>;
}

export default function AuthModal({
  visible,
  initialMode,
  initialAccountType,
  pendingChatTarget,
  onClose,
  onLoginSuccess,
}: AuthModalProps) {
  const [authMode, setAuthMode] = useState<AuthMode>(initialMode);
  const [authLoading, setAuthLoading] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [fullName, setFullName] = useState<string>('');
  const [email, setEmail] = useState<string>('');
  const [password, setPassword] = useState<string>('');
  const [accountType, setAccountType] = useState<AccountType>(initialAccountType);
  const [objectiveCategory, setObjectiveCategory] = useState<ObjectiveCategory>('business');
  const [objectiveDescription, setObjectiveDescription] = useState<string>('');

  // À chaque ouverture, on repart du mode et du type de compte demandés par l'écran
  useEffect(() => {
    if (visible) {
      setAuthError(null);
      setAuthMode(initialMode);
      setAccountType(initialAccountType);
    }
  }, [visible, initialMode, initialAccountType]);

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
          language: i18next.language,
          account_type: accountType,
          objective_category: accountType === 'public' ? objectiveCategory : undefined,
          objective_description: accountType === 'public' ? objectiveDescription.trim() : undefined,
        }),
      });

      const json = await response.json();
      if (!response.ok) throw new Error(json.error || 'Échec de l’inscription.');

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
      if (!response.ok) throw new Error(json.error || 'Impossible de renvoyer l’email.');
      Alert.alert('Email envoyé', 'Un nouvel email de confirmation vient d’être envoyé.');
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
      if (!response.ok) throw new Error(json.error || 'Identifiants incorrects.');

      const newSession: AuthSession = {
        access_token: json.access_token,
        refresh_token: json.refresh_token,
        user: json.user,
        profile: json.profile,
      };

      // La langue enregistrée sur le compte s'applique à la connexion
      const accountLanguage = json.profile?.language;
      if (
        typeof accountLanguage === 'string' &&
        (SUPPORTED_LANGUAGES as readonly string[]).includes(accountLanguage)
      ) {
        i18next.changeLanguage(accountLanguage);
        saveStoredLanguage(accountLanguage as AppLanguage);
      }

      setPassword('');
      await onLoginSuccess(newSession);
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
      if (!response.ok) throw new Error(json.error || 'Erreur lors de la demande.');

      setAuthMode('forgot_sent');
    } catch (err: any) {
      setAuthError(err.message);
    } finally {
      setAuthLoading(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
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
            <TouchableOpacity onPress={onClose}>
              <Ionicons name="close" size={24} color="#94A3B8" />
            </TouchableOpacity>
          </View>

          <ScrollView showsVerticalScrollIndicator={false}>
            {authError && (
              <View style={styles.modalErrorBox}>
                <Text style={styles.modalErrorText}>{authError}</Text>
              </View>
            )}

            {authMode === 'register' && (
              <>
                <Text style={styles.inputLabel}>Type de compte</Text>
                <View style={styles.accountTypeSwitch}>
                  <TouchableOpacity
                    style={[styles.typeOption, accountType === 'public' && styles.typeOptionActive]}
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
                    style={[styles.typeOption, accountType === 'private' && styles.typeOptionActive]}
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
                              style={[styles.categoryPickText, selected && { color: cfg.color }]}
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
                  <Text style={styles.switchLinkText}>Déjà inscrit ? Se connecter</Text>
                </TouchableOpacity>
              </>
            )}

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
                  <Text style={styles.switchLinkText}>Pas encore de compte ? S'inscrire</Text>
                </TouchableOpacity>
              </>
            )}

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

                <TouchableOpacity style={styles.switchLink} onPress={() => setAuthMode('login')}>
                  <Text style={styles.switchLinkText}>Retour à la connexion</Text>
                </TouchableOpacity>
              </>
            )}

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
  );
}

const styles = StyleSheet.create({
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
    marginBottom: 14,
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
