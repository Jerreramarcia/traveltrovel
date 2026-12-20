import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import en from "../locales/en.json";
import es from "../locales/es.json";

declare module "i18next" {
  interface CustomTypeOptions {
    resources: { translation: typeof es };
  }
}

// La interfaz solo está traducida al español (`en` está casi vacío a propósito): lo que falta
// en otro idioma se ve en español, nunca como clave (`fallbackLng`). `pt`, `fr`, `de` e `it`
// se pueden elegir y caen siempre a `es`. `initAsync: false` deja i18n listo de forma
// síncrona, así que el primer render ya tiene los textos.
void i18n.use(initReactI18next).init({
  lng: "es",
  fallbackLng: "es",
  resources: { es: { translation: es }, en: { translation: en } },
  interpolation: { escapeValue: false },
  initAsync: false,
});

export { i18n };
