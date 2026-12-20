import { LANGUAGES, type Language } from "@app/contracts/schemas";
import * as SecureStore from "expo-secure-store";
import { i18n } from "./i18n";

// Idioma elegido, guardado en el dispositivo (no es secreto: `expo-secure-store` es el único
// almacén que ya hay en el proyecto). El campo `language` del perfil se actualiza aparte.
const KEY = "language.v1";

function isLanguage(value: string | null): value is Language {
  return value !== null && (LANGUAGES as readonly string[]).includes(value);
}

/** Aplica el idioma y lo recuerda para el próximo arranque. */
export async function setAppLanguage(language: Language): Promise<void> {
  await i18n.changeLanguage(language);
  await SecureStore.setItemAsync(KEY, language);
}

/** Al arrancar: vuelve a poner el idioma que se eligió. Sin elección guardada no hace nada. */
export async function restoreLanguage(): Promise<void> {
  try {
    const stored = await SecureStore.getItemAsync(KEY);
    if (isLanguage(stored)) await i18n.changeLanguage(stored);
  } catch {
    // Sin lectura posible se queda el idioma por defecto.
  }
}
