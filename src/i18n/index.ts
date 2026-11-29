import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import enUS from './en-us.json'

// English only for now. To add a language: a JSON file with the same keys as en-us.json,
// an entry here and in LANGUAGES, and a language switch on the start screen.
export const LANGUAGE_EN = 'en-us'
export const LANGUAGES = [LANGUAGE_EN] as const
export type Language = (typeof LANGUAGES)[number]

void i18n.use(initReactI18next).init({
  resources: {
    'en-us': { translation: enUS },
  },
  lng: LANGUAGE_EN,
  fallbackLng: LANGUAGE_EN,
  supportedLngs: LANGUAGES,
  lowerCaseLng: true,
  interpolation: { escapeValue: false }, // React already escapes
})

export default i18n
