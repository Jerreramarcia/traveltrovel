import { err, ok, type Result } from "@app/shared";
import type { DataExportRegistry } from "../../../platform/data-export.js";
import type { AuthError, LoginMethod } from "../../identidad/index.js";
import type { Currency, Language, Preferences } from "../domain/profile.js";
import type { ProfileRepository } from "./profile-repository.js";

export type AccountInfo = { email: string; loginMethods: LoginMethod[] };

/** Cómo exporta `perfil` su sección: sin correo, que sale del proveedor de auth. */
export type ProfileSection = {
  profile: {
    id: string;
    username: string;
    name: string;
    bio: string | null;
    city: string | null;
    language: Language;
    currency: Currency;
    onboardingCompleted: boolean;
    preferences: Preferences;
    createdAt: string;
  };
  preferences: Preferences;
};

export type AcceptancesSection = {
  acceptances: { document: string; version: string; acceptedAt: string }[];
};

export type DataExportResult = {
  generatedAt: string;
  profile: ProfileSection["profile"] & { email: string };
  preferences: Preferences;
  acceptances: AcceptancesSection["acceptances"];
  account: AccountInfo;
  /** Sección de `viajes`, si el módulo está montado. */
  viajes?: { trips: Record<string, unknown>[] };
  /** Sección de `grupo`, si el módulo está montado. */
  grupo?: { participations: Record<string, unknown>[]; invitations: Record<string, unknown>[] };
  /** Sección de `notificaciones`, si el módulo está montado. */
  notificaciones?: Record<string, unknown>[];
  /** Sección de `gastos`, si el módulo está montado. */
  gastos?: { expenses: Record<string, unknown>[]; settlements: Record<string, unknown>[] };
  /** Sección de `cartera`, si el módulo está montado. */
  cartera?: { bookings: Record<string, unknown>[] };
  /** Sección de `medios`, si el módulo está montado. */
  medios?: { photos: Record<string, unknown>[] };
  /** Sección de `planes`, si el módulo está montado. */
  planes?: { plans: Record<string, unknown>[] };
  /** Sección de `guardados` (planes, lugares y listas), si el módulo está montado. */
  guardados?: {
    plans: string[];
    places: Record<string, unknown>[];
    lists: Record<string, unknown>[];
  };
  /**
   * Sección de `comunidad` (reseñas, denuncias, creadores ocultos y avisos de cambio), si el módulo
   * está montado.
   */
  comunidad?: {
    reviews: Record<string, unknown>[];
    reports: Record<string, unknown>[];
    hiddenCreators: Record<string, unknown>[];
    stopNotices: Record<string, unknown>[];
  };
};

export type ExportDataDeps = {
  registry: DataExportRegistry;
  /** Correo y métodos de acceso de la identidad; los cablea `http/` con `AuthProvider`. */
  getAccount(authId: string): Promise<Result<AccountInfo, AuthError>>;
  now?: () => Date;
};

/** Registra la sección `perfil`. Nada del proveedor de auth: ni ids ni tokens. */
export function registerProfileExport(
  registry: DataExportRegistry,
  deps: { repo: ProfileRepository },
): void {
  registry.register("perfil", async ({ authId }): Promise<ProfileSection> => {
    const profile = await deps.repo.findByAuthId(authId);
    if (!profile) throw new Error("data export: profile not found");
    return {
      profile: {
        id: profile.id,
        username: profile.username,
        name: profile.name,
        bio: profile.bio,
        city: profile.city,
        language: profile.language,
        currency: profile.currency,
        onboardingCompleted: profile.onboardingCompletedAt !== null,
        preferences: profile.preferences,
        createdAt: profile.createdAt.toISOString(),
      },
      preferences: profile.preferences,
    };
  });
}

/** Junta las secciones de cada módulo y la cuenta, con la forma exacta del contrato `DataExport`. */
export async function exportData(
  deps: ExportDataDeps,
  ctx: { profileId: string; authId: string },
): Promise<Result<DataExportResult, AuthError>> {
  const account = await deps.getAccount(ctx.authId);
  if (!account.ok) return err(account.error);
  const sections = await deps.registry.collect(ctx);
  const perfil = sections["perfil"] as ProfileSection | undefined;
  const legal = sections["legal"] as AcceptancesSection | undefined;
  const viajes = sections["viajes"] as DataExportResult["viajes"];
  const grupo = sections["grupo"] as DataExportResult["grupo"];
  const notificaciones = sections["notificaciones"] as DataExportResult["notificaciones"];
  const gastos = sections["gastos"] as DataExportResult["gastos"];
  const cartera = sections["cartera"] as DataExportResult["cartera"];
  const medios = sections["medios"] as DataExportResult["medios"];
  const planes = sections["planes"] as DataExportResult["planes"];
  const guardados = sections["guardados"] as DataExportResult["guardados"];
  const comunidad = sections["comunidad"] as DataExportResult["comunidad"];
  if (!perfil || !legal) throw new Error("data export: missing section");
  return ok({
    generatedAt: (deps.now ?? (() => new Date()))().toISOString(),
    profile: { ...perfil.profile, email: account.value.email },
    preferences: perfil.preferences,
    acceptances: legal.acceptances,
    account: account.value,
    ...(viajes && { viajes }),
    ...(grupo && { grupo }),
    ...(notificaciones && { notificaciones }),
    ...(gastos && { gastos }),
    ...(cartera && { cartera }),
    ...(medios && { medios }),
    ...(planes && { planes }),
    ...(guardados && { guardados }),
    ...(comunidad && { comunidad }),
  });
}
