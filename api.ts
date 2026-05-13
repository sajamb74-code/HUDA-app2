import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import * as Localization from 'expo-localization';
import AsyncStorage from '@react-native-async-storage/async-storage';
import ar from './ar';
import en from './en';

const LANG_KEY = 'huda_lang';

export async function initI18n() {
  const saved = await AsyncStorage.getItem(LANG_KEY);
  const deviceLang = Localization.getLocales()[0]?.languageCode ?? 'ar';
  const lng = saved ?? (deviceLang === 'ar' ? 'ar' : 'en');

  await i18n.use(initReactI18next).init({
    resources: { ar: { translation: ar }, en: { translation: en } },
    lng,
    fallbackLng: 'ar',
    interpolation: { escapeValue: false },
  });
}

export async function changeLanguage(lang: 'ar' | 'en') {
  await AsyncStorage.setItem(LANG_KEY, lang);
  await i18n.changeLanguage(lang);
}

export function getI18n() {
  return i18n;
}

export default i18n;
