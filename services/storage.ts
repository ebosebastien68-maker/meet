import AsyncStorage from '@react-native-async-storage/async-storage';

const LANGUAGE_STORAGE_KEY = '@new_relation_user_language';

export const SUPPORTED_LANGUAGES = ['fr', 'en', 'es', 'pt'] as const;
export type AppLanguage = (typeof SUPPORTED_LANGUAGES)[number];

export async function getStoredLanguage(): Promise<AppLanguage | null> {
  try {
    const lang = await AsyncStorage.getItem(LANGUAGE_STORAGE_KEY);
    if (lang && SUPPORTED_LANGUAGES.includes(lang as AppLanguage)) {
      return lang as AppLanguage;
    }
    return null;
  } catch {
    return null;
  }
}

export async function saveStoredLanguage(lang: AppLanguage): Promise<void> {
  try {
    await AsyncStorage.setItem(LANGUAGE_STORAGE_KEY, lang);
  } catch {
    // Ignorer
  }
}

export async function removeStoredLanguage(): Promise<void> {
  try {
    await AsyncStorage.removeItem(LANGUAGE_STORAGE_KEY);
  } catch {
    // Ignorer
  }
}
