// components/AuthModal.tsx — Inscription / Vérification OTP / Connexion / Mot de passe oublié
import React, { useState, useEffect } from 'react';
import {
  StyleSheet, Text, View, TouchableOpacity, ActivityIndicator, Modal, TextInput,
  KeyboardAvoidingView, Platform, ScrollView, Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { API_BASE_URL } from '../lib/api';
import i18next from '../i18n';
import { SUPPORTED_LANGUAGES, AppLanguage, saveStoredLanguage } from '../services/storage';
import TermsScreen from '../app/terms';

export type ObjectiveCategory = 'business' | 'love' | 'friendship';
export type AccountType = 'public' | 'private';
export type AuthMode = 'login' | 'register' | 'confirm_sent' | 'forgot' | 'forgot_sent';

export interface AuthSession {
  access_token: string;
  refresh_token: string;
  user: { id: string; email: string };
  profile: {
    id: string;
    full_name: string;
    email: string;
    account_type: AccountType;
    objective_category: ObjectiveCategory | null;
    objective_description: string | null;
    is_verified: boolean;
    avatar_url: string | null;
    language?: AppLanguage;
  } | null;
}

export const CATEGORY_CONFIG: Record<
  ObjectiveCategory,
  { label: string; icon: keyof typeof Ionicons.glyphMap; color: string; bg: string }
> = {
  business: { label: 'auth.categories.business', icon: 'briefcase-outline', color: '#F59E0B', bg: 'rgba(245, 158, 11, 0.15)' },
  love: { label: 'auth.categories.love', icon: 'heart-outline', color: '#EC4899', bg: 'rgba(236, 72, 153, 0.15)' },
  friendship: { label: 'auth.categories.friendship', icon: 'people-outline', color: '#3B82F6', bg: 'rgba(59, 130, 246, 0.15)' },
};

const RESEND_COOLDOWN_SECONDS = 60;

interface AuthModalProps {
  visible: boolean;
  initialMode: 'login' | 'register';
  initialAccountType: AccountType;
  pendingChatTarget: { full_name: string } | null;
  onClose: () => void;
  onLoginSuccess: (session: AuthSession) => void | Promise<void>;
}

export default function AuthModal({
  visible, initialMode, initialAccountType, pendingChatTarget, onClose, onLoginSuccess,
}: AuthModalProps) {
  const { t } = useTranslation();
  const [authMode, setAuthMode] = useState<AuthMode>(initialMode);
  const [authLoading, setAuthLoading] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authSuccess, setAuthSuccess] = useState<string | null>(null);

  const [fullName, setFullName] = useState<string>('');
  const [email, setEmail] = useState<string>('');
  const [password, setPassword] = useState<string>('');
  const [otpCode, setOtpCode] = useState<string>('');
  const [newPassword, setNewPassword] = useState<string>('');
  const [confirmPassword, setConfirmPassword] = useState<string>('');
  const [resendCooldown, setResendCooldown] = useState<number>(0);

  const [accountType, setAccountType] = useState<AccountType>(initialAccountType);
  const [objectiveCategory, setObjectiveCategory] = useState<ObjectiveCategory>('business');
  const [objectiveDescription, setObjectiveDescription] = useState<string>('');
  const [accepted, setAccepted] = useState<boolean>(false);
  const [showTerms, setShowTerms] = useState<boolean>(false);

  // À chaque ouverture, on repart du mode et du type de compte demandés par l'écran
  useEffect(() => {
    if (visible) {
      setAuthError(null);
      setAuthSuccess(null);
      setAuthMode(initialMode);
      setAccountType(initialAccountType);
      setAccepted(false);
      setShowTerms(false);
      setOtpCode('');
      setNewPassword('');
      setConfirmPassword('');
      setResendCooldown(0);
    }
  }, [visible, initialMode, initialAccountType]);

  // Compte à rebours avant de pouvoir renvoyer un code OTP
  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setInterval(() => {
      setResendCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [resendCooldown]);

  const applyAccountLanguage = (accountLanguage: unknown) => {
    if (
      typeof accountLanguage === 'string' &&
      (SUPPORTED_LANGUAGES as readonly string[]).includes(accountLanguage)
    ) {
      i18next.changeLanguage(accountLanguage);
      saveStoredLanguage(accountLanguage as AppLanguage);
    }
  };

  // Appel commun à l'API /auth
  const callAuth = async (body: Record<string, unknown>, fallback: string) => {
    const response = await fetch(`${API_BASE_URL}/auth`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const json = await response.json();
    if (!response.ok) {
      const err: any = new Error(json.error || fallback);
      err.code = json.code;
      throw err;
    }
    return json;
  };

  const failValidation = (message: string) => {
    setAuthSuccess(null);
    setAuthError(message);
  };

  const run = async (task: () => Promise<void>) => {
    setAuthError(null);
    setAuthSuccess(null);
    setAuthLoading(true);
    try {
      await task();
    } catch (err: any) {
      setAuthError(err.message);
    } finally {
      setAuthLoading(false);
    }
  };

  const handleRegister = () => {
    if (!accepted) {
      failValidation(t('auth.errors.accept_terms'));
      return;
    }
    run(async () => {
      await callAuth({
        action: 'register',
        full_name: fullName.trim(),
        email: email.trim().toLowerCase(),
        password,
        language: i18next.language,
        account_type: accountType,
        objective_category: accountType === 'public' ? objectiveCategory : undefined,
        objective_description: accountType === 'public' ? objectiveDescription.trim() : undefined,
      }, t('auth.errors.register_failed'));
      setOtpCode('');
      setResendCooldown(RESEND_COOLDOWN_SECONDS);
      setAuthMode('confirm_sent');
    });
  };

  const handleVerifyEmailOtp = () => {
    const cleanCode = otpCode.replace(/\D/g, '');
    if (cleanCode.length < 6) {
      failValidation(t('auth.errors.invalid_otp'));
      return;
    }
    run(async () => {
      const json = await callAuth(
        { action: 'verify_email_otp', email: email.trim().toLowerCase(), token: cleanCode },
        t('auth.errors.verify_failed')
      );

      if (json.access_token && json.refresh_token && json.user) {
        applyAccountLanguage(json.profile?.language);
        const newSession: AuthSession = {
          access_token: json.access_token,
          refresh_token: json.refresh_token,
          user: json.user,
          profile: json.profile ?? null,
        };
        setPassword('');
        setOtpCode('');
        await onLoginSuccess(newSession);
        return;
      }

      setOtpCode('');
      setResendCooldown(0);
      setAuthSuccess(t('auth.alerts.email_verified_body'));
      setAuthMode('login');
    });
  };

  const handleResendConfirmation = () => {
    if (resendCooldown > 0) return;
    run(async () => {
      await callAuth(
        { action: 'resend_confirmation', email: email.trim().toLowerCase() },
        t('auth.errors.resend_failed')
      );
      setResendCooldown(RESEND_COOLDOWN_SECONDS);
      setAuthSuccess(t('auth.alerts.code_sent_body'));
      Alert.alert(t('auth.alerts.code_sent_title'), t('auth.alerts.code_sent_body'));
    });
  };

  const handleLogin = () => {
    setAuthError(null);
    setAuthSuccess(null);
    setAuthLoading(true);
    (async () => {
      try {
        const json = await callAuth(
          { action: 'login', email: email.trim().toLowerCase(), password },
          t('auth.errors.login_failed')
        );
        const newSession: AuthSession = {
          access_token: json.access_token,
          refresh_token: json.refresh_token,
          user: json.user,
          profile: json.profile,
        };

        // La langue enregistrée sur le compte s'applique à la connexion
        applyAccountLanguage(json.profile?.language);

        setPassword('');
        await onLoginSuccess(newSession);
      } catch (err: any) {
        if (err?.code === 'EMAIL_NOT_CONFIRMED') {
          setOtpCode('');
          setResendCooldown(0);
          setAuthMode('confirm_sent');
        }
        setAuthError(err.message);
      } finally {
        setAuthLoading(false);
      }
    })();
  };

  const handleForgotPassword = () => run(async () => {
    await callAuth(
      { action: 'forgot_password', email: email.trim().toLowerCase() },
      t('auth.errors.forgot_failed')
    );
    setOtpCode('');
    setNewPassword('');
    setConfirmPassword('');
    setResendCooldown(RESEND_COOLDOWN_SECONDS);
    setAuthMode('forgot_sent');
  });

  const handleResendResetCode = () => {
    if (resendCooldown > 0) return;
    run(async () => {
      await callAuth(
        { action: 'forgot_password', email: email.trim().toLowerCase() },
        t('auth.errors.resend_failed')
      );
      setResendCooldown(RESEND_COOLDOWN_SECONDS);
      setAuthSuccess(t('auth.alerts.code_sent_body'));
      Alert.alert(t('auth.alerts.code_sent_title'), t('auth.alerts.code_sent_body'));
    });
  };

  const handleResetPassword = () => {
    const cleanCode = otpCode.replace(/\D/g, '');
    if (cleanCode.length < 6) {
      failValidation(t('auth.errors.invalid_otp'));
      return;
    }
    if (newPassword.length < 6) {
      failValidation(t('auth.errors.password_too_short'));
      return;
    }
    if (newPassword !== confirmPassword) {
      failValidation(t('auth.errors.passwords_mismatch'));
      return;
    }
    run(async () => {
      await callAuth(
        {
          action: 'reset_password',
          email: email.trim().toLowerCase(),
          token: cleanCode,
          new_password: newPassword,
        },
        t('auth.errors.reset_failed')
      );
      setOtpCode('');
      setNewPassword('');
      setConfirmPassword('');
      setPassword('');
      setResendCooldown(0);
      setAuthSuccess(t('auth.alerts.password_reset_body'));
      setAuthMode('login');
    });
  };

  const goTo = (mode: AuthMode) => {
    setAuthError(null);
    setAuthSuccess(null);
    if (mode !== 'confirm_sent' && mode !== 'forgot_sent') {
      setOtpCode('');
    }
    if (mode !== 'forgot_sent') {
      setNewPassword('');
      setConfirmPassword('');
    }
    setAuthMode(mode);
  };

  const field = (
    label: string,
    value: string,
    onChangeText: (v: string) => void,
    props: React.ComponentProps<typeof TextInput>
  ) => (
    <>
      <Text style={styles.inputLabel}>{label}</Text>
      <TextInput
        {...props}
        style={[styles.input, props.multiline && styles.textArea, props.style]}
        placeholderTextColor="#64748B"
        value={value}
        onChangeText={onChangeText}
      />
    </>
  );

  const emailField = field(t('auth.labels.email'), email, setEmail, {
    placeholder: t('auth.placeholders.email'), keyboardType: 'email-address', autoCapitalize: 'none',
  });

  const otpField = field(
    t('auth.labels.otp_code'),
    otpCode,
    (v) => setOtpCode(v.replace(/\D/g, '').slice(0, 10)),
    {
      placeholder: t('auth.placeholders.otp_code'),
      keyboardType: 'number-pad',
      autoComplete: 'one-time-code',
      textContentType: 'oneTimeCode',
      maxLength: 10,
      style: styles.otpInput,
    }
  );

  const submit = (label: string, onPress: () => void, blocked = false) => (
    <TouchableOpacity
      style={[styles.submitBtn, blocked && styles.submitBtnBlocked]}
      onPress={onPress}
      disabled={authLoading || blocked}
    >
      {authLoading ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.submitBtnText}>{label}</Text>}
    </TouchableOpacity>
  );

  const link = (label: string, onPress: () => void) => (
    <TouchableOpacity style={styles.switchLink} onPress={onPress} disabled={authLoading}>
      <Text style={styles.switchLinkText}>{label}</Text>
    </TouchableOpacity>
  );

  const resendLink = (onPress: () => void) => (
    <TouchableOpacity
      style={styles.switchLink}
      onPress={onPress}
      disabled={authLoading || resendCooldown > 0}
    >
      <Text style={[styles.switchLinkText, resendCooldown > 0 && styles.switchLinkDisabled]}>
        {resendCooldown > 0
          ? t('auth.links.resend_code_wait', { seconds: resendCooldown })
          : t('auth.links.resend_code')}
      </Text>
    </TouchableOpacity>
  );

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
                  ? t('auth.titles.write_to', { name: pendingChatTarget.full_name })
                  : t('auth.titles.create_account'))}
              {authMode === 'confirm_sent' && t('auth.titles.confirm_email')}
              {authMode === 'login' && t('auth.titles.login')}
              {authMode === 'forgot' && t('auth.titles.forgot_password')}
              {authMode === 'forgot_sent' && t('auth.titles.reset_password')}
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

            {authSuccess && (
              <View style={styles.modalSuccessBox}>
                <Text style={styles.modalSuccessText}>{authSuccess}</Text>
              </View>
            )}

            {authMode === 'register' && (
              <>
                <Text style={styles.inputLabel}>{t('auth.labels.account_type')}</Text>
                <View style={styles.row}>
                  {(['public', 'private'] as AccountType[]).map((type) => (
                    <TouchableOpacity
                      key={type}
                      style={[styles.typeOption, accountType === type && styles.typeOptionActive]}
                      onPress={() => setAccountType(type)}
                    >
                      <Text style={[styles.typeOptionText, accountType === type && styles.typeOptionTextActive]}>
                        {type === 'public' ? t('auth.labels.public_account') : t('auth.labels.private_account')}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>

                {field(t('auth.labels.full_name'), fullName, setFullName, {
                  placeholder: t('auth.placeholders.full_name'),
                })}
                {emailField}
                {field(t('auth.labels.password'), password, setPassword, {
                  placeholder: t('auth.placeholders.password_register'), secureTextEntry: true,
                })}

                {accountType === 'public' && (
                  <>
                    <Text style={styles.inputLabel}>{t('auth.labels.objective')}</Text>
                    <View style={styles.row}>
                      {(Object.keys(CATEGORY_CONFIG) as ObjectiveCategory[]).map((key) => {
                        const cfg = CATEGORY_CONFIG[key];
                        const selected = objectiveCategory === key;
                        return (
                          <TouchableOpacity
                            key={key}
                            style={[styles.categoryPickBtn, selected && { borderColor: cfg.color, backgroundColor: cfg.bg }]}
                            onPress={() => setObjectiveCategory(key)}
                          >
                            <Ionicons name={cfg.icon} size={16} color={selected ? cfg.color : '#94A3B8'} />
                            <Text style={[styles.categoryPickText, selected && { color: cfg.color }]}>
                              {t(cfg.label)}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                    {field(t('auth.labels.objective_description'), objectiveDescription, setObjectiveDescription, {
                      placeholder: t('auth.placeholders.objective_description'), multiline: true, numberOfLines: 3,
                    })}
                  </>
                )}

                {/* Acceptation obligatoire des conditions */}
                <View style={styles.termsRow}>
                  <TouchableOpacity
                    onPress={() => {
                      setAuthError(null);
                      setAccepted(!accepted);
                    }}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: accepted }}
                    accessibilityLabel={t('auth.terms.a11y_label')}
                    hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                  >
                    <Ionicons name={accepted ? 'checkbox' : 'square-outline'} size={26} color="#3B82F6" />
                  </TouchableOpacity>
                  <Text style={styles.termsText}>
                    {t('auth.terms.prefix')}
                    <Text style={styles.termsLink} onPress={() => setShowTerms(true)}>
                      {t('auth.terms.link')}
                    </Text>
                    {t('auth.terms.suffix')}
                  </Text>
                </View>

                {submit(t('auth.buttons.register'), handleRegister, !accepted)}
                {link(t('auth.links.already_registered'), () => goTo('login'))}
              </>
            )}

            {authMode === 'confirm_sent' && (
              <>
                <View style={styles.infoPanel}>
                  <Ionicons name="key-outline" size={44} color="#3B82F6" />
                  <Text style={styles.infoPanelTitle}>{t('auth.confirm_sent.title')}</Text>
                  <Text style={styles.helperTextCenter}>
                    {t('auth.confirm_sent.body_prefix')}
                    <Text style={styles.emailHighlight}>{email}</Text>
                    {t('auth.confirm_sent.body_suffix')}
                  </Text>
                </View>
                {otpField}
                {submit(t('auth.buttons.verify_code'), handleVerifyEmailOtp)}
                {resendLink(handleResendConfirmation)}
                {link(t('auth.links.change_email'), () => goTo('register'))}
                {link(t('auth.buttons.back_to_login'), () => goTo('login'))}
              </>
            )}

            {authMode === 'login' && (
              <>
                {emailField}
                {field(t('auth.labels.password'), password, setPassword, {
                  placeholder: t('auth.placeholders.password_login'), secureTextEntry: true,
                })}
                <TouchableOpacity style={styles.forgotLink} onPress={() => goTo('forgot')}>
                  <Text style={styles.forgotLinkText}>{t('auth.links.forgot_password')}</Text>
                </TouchableOpacity>
                {submit(t('auth.buttons.login'), handleLogin)}
                {link(t('auth.links.no_account'), () => goTo('register'))}
              </>
            )}

            {authMode === 'forgot' && (
              <>
                <Text style={styles.helperText}>{t('auth.forgot.helper')}</Text>
                {emailField}
                {submit(t('auth.buttons.send_code'), handleForgotPassword)}
                {link(t('auth.buttons.back_to_login'), () => goTo('login'))}
              </>
            )}

            {authMode === 'forgot_sent' && (
              <>
                <View style={styles.infoPanel}>
                  <Ionicons name="shield-checkmark-outline" size={44} color="#10B981" />
                  <Text style={styles.infoPanelTitle}>{t('auth.forgot_sent.title')}</Text>
                  <Text style={styles.helperTextCenter}>
                    {t('auth.forgot_sent.body_prefix')}
                    <Text style={styles.emailHighlight}>{email}</Text>
                    {t('auth.forgot_sent.body_suffix')}
                  </Text>
                </View>
                {otpField}
                {field(t('auth.labels.new_password'), newPassword, setNewPassword, {
                  placeholder: t('auth.placeholders.password_register'), secureTextEntry: true,
                })}
                {field(t('auth.labels.confirm_password'), confirmPassword, setConfirmPassword, {
                  placeholder: t('auth.placeholders.confirm_password'), secureTextEntry: true,
                })}
                {submit(t('auth.buttons.reset_password'), handleResetPassword)}
                {resendLink(handleResendResetCode)}
                {link(t('auth.links.change_email'), () => goTo('forgot'))}
                {link(t('auth.buttons.back_to_login'), () => goTo('login'))}
              </>
            )}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>

      <Modal visible={showTerms} animationType="slide" onRequestClose={() => setShowTerms(false)}>
        <TermsScreen onBack={() => setShowTerms(false)} />
      </Modal>
    </Modal>
  );
}

const styles = StyleSheet.create({
  modalOverlay: { flex: 1, backgroundColor: 'rgba(3, 7, 18, 0.82)', justifyContent: 'center', padding: 16 },
  modalCard: { backgroundColor: '#0D1B4B', borderRadius: 20, padding: 20, maxHeight: '90%', maxWidth: 480, width: '100%', alignSelf: 'center', borderWidth: 1, borderColor: 'rgba(59, 130, 246, 0.35)' },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 },
  modalTitle: { fontSize: 18, fontWeight: '800', color: '#FFFFFF', flex: 1, paddingRight: 8 },
  modalErrorBox: { backgroundColor: 'rgba(239, 68, 68, 0.15)', borderWidth: 1, borderColor: '#EF4444', padding: 10, borderRadius: 10, marginBottom: 12 },
  modalErrorText: { color: '#FCA5A5', fontSize: 13 },
  modalSuccessBox: { backgroundColor: 'rgba(16, 185, 129, 0.15)', borderWidth: 1, borderColor: '#10B981', padding: 10, borderRadius: 10, marginBottom: 12 },
  modalSuccessText: { color: '#6EE7B7', fontSize: 13 },
  infoPanel: { alignItems: 'center', paddingTop: 10 },
  infoPanelTitle: { color: '#FFFFFF', fontSize: 17, fontWeight: '800', marginTop: 12, marginBottom: 8 },
  helperText: { color: '#CBD5E1', fontSize: 13, lineHeight: 19, marginBottom: 14 },
  helperTextCenter: { color: '#CBD5E1', fontSize: 13, lineHeight: 20, textAlign: 'center', marginBottom: 6 },
  emailHighlight: { color: '#FFFFFF', fontWeight: '700' },
  inputLabel: { color: '#CBD5E1', fontSize: 12, fontWeight: '700', marginBottom: 6, marginTop: 10 },
  input: { backgroundColor: '#070E26', borderWidth: 1, borderColor: 'rgba(148, 163, 184, 0.25)', borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, color: '#FFFFFF', fontSize: 14 },
  otpInput: { textAlign: 'center', fontSize: 20, fontWeight: '800', letterSpacing: 6, paddingVertical: 14 },
  textArea: { minHeight: 84, textAlignVertical: 'top' },
  row: { flexDirection: 'row', gap: 8 },
  typeOption: { flex: 1, paddingVertical: 10, paddingHorizontal: 8, borderRadius: 10, borderWidth: 1, borderColor: 'rgba(148, 163, 184, 0.25)', alignItems: 'center', backgroundColor: '#070E26' },
  typeOptionActive: { borderColor: '#3B82F6', backgroundColor: 'rgba(59, 130, 246, 0.2)' },
  typeOptionText: { color: '#94A3B8', fontSize: 12, fontWeight: '700' },
  typeOptionTextActive: { color: '#FFFFFF' },
  categoryPickBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, paddingVertical: 10, borderRadius: 10, borderWidth: 1, borderColor: 'rgba(148, 163, 184, 0.25)', backgroundColor: '#070E26' },
  categoryPickText: { color: '#94A3B8', fontSize: 12, fontWeight: '700' },
  termsRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginTop: 16 },
  termsText: { flex: 1, color: '#CBD5E1', fontSize: 13, lineHeight: 20 },
  termsLink: { color: '#93C5FD', textDecorationLine: 'underline', fontWeight: '700' },
  forgotLink: { alignSelf: 'flex-end', marginTop: 8 },
  forgotLinkText: { color: '#F59E0B', fontSize: 12, fontWeight: '600' },
  submitBtn: { backgroundColor: '#3B82F6', borderRadius: 12, paddingVertical: 14, alignItems: 'center', marginTop: 18 },
  submitBtnBlocked: { opacity: 0.45 },
  submitBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  switchLink: { marginTop: 12, alignItems: 'center', paddingVertical: 6 },
  switchLinkText: { color: '#93C5FD', fontSize: 13, fontWeight: '600' },
  switchLinkDisabled: { color: '#64748B' },
});
