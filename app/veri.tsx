import React, { useState } from 'react';
import {
  Modal,
  Pressable,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';

type Language = 'fr' | 'en' | 'es' | 'pt';

interface TranslationContent {
  badge: string;
  title: string;
  message: string;
  button: string;
  menuTitle: string;
  closeLabel: string;
  languageLabel: string;
}

interface LanguageOption {
  code: Language;
  label: string;
  short: string;
  flag: string;
}

interface UnavailableScreenProps {
  onClose?: () => void;
  initialLanguage?: Language;
}

const LANGUAGES: LanguageOption[] = [
  { code: 'fr', label: 'Français', short: 'FR', flag: '🇫🇷' },
  { code: 'en', label: 'English', short: 'EN', flag: '🇬🇧' },
  { code: 'es', label: 'Español', short: 'ES', flag: '🇪🇸' },
  { code: 'pt', label: 'Português', short: 'PT', flag: '🇵🇹' },
];

const TRANSLATIONS: Record<Language, TranslationContent> = {
  fr: {
    badge: 'INDISPONIBLE',
    title: 'Indisponible pour le moment',
    message:
      'Ce service est temporairement indisponible. Merci de réessayer un peu plus tard.',
    button: 'Fermer',
    menuTitle: 'Choisir la langue',
    closeLabel: 'Fermer la page',
    languageLabel: 'Changer la langue',
  },
  en: {
    badge: 'UNAVAILABLE',
    title: 'Unavailable at the moment',
    message:
      'This service is temporarily unavailable. Please try again a little later.',
    button: 'Close',
    menuTitle: 'Select language',
    closeLabel: 'Close page',
    languageLabel: 'Change language',
  },
  es: {
    badge: 'NO DISPONIBLE',
    title: 'No disponible por el momento',
    message:
      'Este servicio no está disponible temporalmente. Por favor, inténtelo de nuevo más tarde.',
    button: 'Cerrar',
    menuTitle: 'Seleccionar idioma',
    closeLabel: 'Cerrar página',
    languageLabel: 'Cambiar idioma',
  },
  pt: {
    badge: 'INDISPONÍVEL',
    title: 'Indisponível no momento',
    message:
      'Este serviço está temporariamente indisponível. Por favor, tente novamente mais tarde.',
    button: 'Fechar',
    menuTitle: 'Selecionar idioma',
    closeLabel: 'Fechar página',
    languageLabel: 'Mudar idioma',
  },
};

export default function UnavailableScreen({
  onClose,
  initialLanguage = 'fr',
}: UnavailableScreenProps = {}) {
  const router = useRouter();
  const [language, setLanguage] = useState<Language>(initialLanguage);
  const [menuVisible, setMenuVisible] = useState<boolean>(false);

  const t = TRANSLATIONS[language];
  const currentLang =
    LANGUAGES.find((item) => item.code === language) ?? LANGUAGES[0];

  const handleClose = () => {
    if (onClose) {
      onClose();
      return;
    }
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/');
    }
  };

  const handleSelectLanguage = (code: Language) => {
    setLanguage(code);
    setMenuVisible(false);
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="light-content" backgroundColor="#0D1B4B" />

      <View style={styles.container}>
        <View style={styles.header}>
          <TouchableOpacity
            style={styles.langButton}
            onPress={() => setMenuVisible(true)}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel={t.languageLabel}
          >
            <Ionicons name="globe-outline" size={18} color="#FFFFFF" />
            <Text style={styles.langButtonText}>
              {currentLang.flag} {currentLang.short}
            </Text>
            <Ionicons name="chevron-down" size={16} color="#93C5FD" />
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.closeButton}
            onPress={handleClose}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel={t.closeLabel}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Ionicons name="close" size={24} color="#FFFFFF" />
          </TouchableOpacity>
        </View>

        <View style={styles.content}>
          <View style={styles.card}>
            <View style={styles.iconContainer}>
              <Ionicons name="time-outline" size={44} color="#F59E0B" />
            </View>

            <View style={styles.badge}>
              <Text style={styles.badgeText}>{t.badge}</Text>
            </View>

            <Text style={styles.title}>{t.title}</Text>
            <Text style={styles.message}>{t.message}</Text>

            <TouchableOpacity
              style={styles.primaryButton}
              onPress={handleClose}
              activeOpacity={0.85}
              accessibilityRole="button"
              accessibilityLabel={t.button}
            >
              <Text style={styles.primaryButtonText}>{t.button}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>

      <Modal
        visible={menuVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setMenuVisible(false)}
      >
        <Pressable
          style={styles.modalBackdrop}
          onPress={() => setMenuVisible(false)}
        >
          <Pressable style={styles.menuCard} onPress={() => {}}>
            <View style={styles.menuHeader}>
              <Text style={styles.menuTitle}>{t.menuTitle}</Text>
              <TouchableOpacity
                onPress={() => setMenuVisible(false)}
                accessibilityRole="button"
                accessibilityLabel={t.closeLabel}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Ionicons name="close" size={22} color="#CBD5E1" />
              </TouchableOpacity>
            </View>

            {LANGUAGES.map((item) => {
              const isSelected = item.code === language;
              return (
                <TouchableOpacity
                  key={item.code}
                  style={[
                    styles.menuItem,
                    isSelected && styles.menuItemSelected,
                  ]}
                  onPress={() => handleSelectLanguage(item.code)}
                  activeOpacity={0.8}
                >
                  <View style={styles.menuItemLeft}>
                    <Text style={styles.menuFlag}>{item.flag}</Text>
                    <View>
                      <Text
                        style={[
                          styles.menuItemLabel,
                          isSelected && styles.menuItemLabelSelected,
                        ]}
                      >
                        {item.label}
                      </Text>
                      <Text style={styles.menuItemCode}>{item.short}</Text>
                    </View>
                  </View>

                  {isSelected && (
                    <Ionicons
                      name="checkmark-circle"
                      size={22}
                      color="#3B82F6"
                    />
                  )}
                </TouchableOpacity>
              );
            })}
          </Pressable>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#0D1B4B',
  },
  container: {
    flex: 1,
    paddingHorizontal: 20,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 12,
    paddingBottom: 16,
  },
  langButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 999,
    backgroundColor: 'rgba(59, 130, 246, 0.22)',
    borderWidth: 1,
    borderColor: 'rgba(147, 197, 253, 0.45)',
  },
  langButtonText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
  closeButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.22)',
  },
  content: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingBottom: 32,
  },
  card: {
    width: '100%',
    maxWidth: 420,
    alignItems: 'center',
    paddingVertical: 36,
    paddingHorizontal: 24,
    borderRadius: 24,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.16)',
  },
  iconContainer: {
    width: 88,
    height: 88,
    borderRadius: 44,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(245, 158, 11, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.4)',
    marginBottom: 20,
  },
  badge: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(245, 158, 11, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.45)',
    marginBottom: 14,
  },
  badgeText: {
    color: '#FBBF24',
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 1,
  },
  title: {
    color: '#FFFFFF',
    fontSize: 24,
    fontWeight: '800',
    textAlign: 'center',
    marginBottom: 12,
  },
  message: {
    color: '#CBD5E1',
    fontSize: 15,
    lineHeight: 23,
    textAlign: 'center',
    marginBottom: 28,
  },
  primaryButton: {
    width: '100%',
    paddingVertical: 14,
    borderRadius: 14,
    backgroundColor: '#3B82F6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryButtonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(5, 11, 32, 0.72)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  menuCard: {
    width: '100%',
    maxWidth: 340,
    borderRadius: 20,
    padding: 18,
    backgroundColor: '#13255E',
    borderWidth: 1,
    borderColor: 'rgba(147, 197, 253, 0.25)',
  },
  menuHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
    paddingHorizontal: 4,
  },
  menuTitle: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '700',
  },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 14,
    marginBottom: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderWidth: 1,
    borderColor: 'transparent',
  },
  menuItemSelected: {
    backgroundColor: 'rgba(59, 130, 246, 0.2)',
    borderColor: '#3B82F6',
  },
  menuItemLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  menuFlag: {
    fontSize: 22,
  },
  menuItemLabel: {
    color: '#E2E8F0',
    fontSize: 15,
    fontWeight: '600',
  },
  menuItemLabelSelected: {
    color: '#FFFFFF',
  },
  menuItemCode: {
    color: '#94A3B8',
    fontSize: 12,
    marginTop: 1,
  },
});
