import type { Language } from "@app/contracts/schemas";

/** Cada idioma con su propio nombre: no se traduce. */
export const LANGUAGE_NAMES: Record<Language, string> = {
  es: "Español",
  en: "English",
  pt: "Português",
  fr: "Français",
  de: "Deutsch",
  it: "Italiano",
};
