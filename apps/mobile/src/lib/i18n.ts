import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import es from "../locales/es.json";

declare module "i18next" {
  interface CustomTypeOptions {
    resources: { translation: typeof es };
  }
}

// Solo español en esta fase. `initAsync: false` deja i18n listo de forma
// síncrona, así que el primer render ya tiene los textos.
void i18n.use(initReactI18next).init({
  lng: "es",
  fallbackLng: "es",
  resources: { es: { translation: es } },
  interpolation: { escapeValue: false },
  initAsync: false,
});

export { i18n };
