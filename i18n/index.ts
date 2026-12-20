// i18n/index.ts
import i18next from 'i18next';
import { initReactI18next } from 'react-i18next';
import * as Localization from 'expo-localization';

import { getStoredLanguage } from '../services/storage';
import fr from './locales/fr.json';
import en from './locales/en.json';
import es from './locales/es.json';
import pt from './locales/pt.json';

const FALLBACK_LANGUAGE = 'fr';

const resources = {
  fr: { translation: fr },
  en: { translation: en },
  es: { translation: es },
  pt: { translation: pt },
};

const supportedLanguages = Object.keys(resources);

function getDeviceLanguage(): string {
  const deviceLocale = Localization.getLocales()[0]?.languageCode;
  if (deviceLocale && supportedLanguages.includes(deviceLocale)) {
    return deviceLocale;
  }
  return FALLBACK_LANGUAGE;
}

i18next
  .use(initReactI18next)
  .init({
    resources,
    lng: getDeviceLanguage(),
    fallbackLng: FALLBACK_LANGUAGE,
    compatibilityJSON: 'v4',
    interpolation: {
      escapeValue: false,
    },
  })
  .then(async () => {
    // Applique la langue choisie auparavant par l'utilisateur (sinon : langue de l'appareil)
    const storedLanguage = await getStoredLanguage();
    if (storedLanguage && storedLanguage !== i18next.language) {
      await i18next.changeLanguage(storedLanguage);
    }
  });

export default i18next;
