// Reglas de campo en zod puro (sin @hono/zod-openapi): la app móvil las importa
// desde "@app/contracts/schemas" para validar formularios con las mismas reglas.
import { CURRENCIES } from "@app/shared";
import { z } from "zod";

export const EmailSchema = z.string().trim().toLowerCase().pipe(z.email().max(254));

export const NameSchema = z.string().trim().min(1).max(80);

// De 8 a 128 caracteres, con al menos una letra y un número.
export const PasswordSchema = z
  .string()
  .min(8)
  .max(128)
  .regex(/[A-Za-z]/, "Usa letras y números")
  .regex(/\d/, "Usa letras y números");

// "yo" queda reservado para /v1/perfil/yo: ya lo rechaza el mínimo de 3 caracteres.
// La API normaliza a minúsculas; el esquema exige que ya llegue así.
export const UsernameSchema = z
  .string()
  .min(3)
  .max(30)
  .regex(/^[a-z0-9._]+$/);

export const OtpCodeSchema = z.string().regex(/^\d{6}$/);

export const LANGUAGES = ["es", "en", "pt", "fr", "de", "it"] as const;
export const LanguageSchema = z.enum(LANGUAGES);
export type Language = z.infer<typeof LanguageSchema>;

export { CURRENCIES };
export const CurrencySchema = z.enum(CURRENCIES);
export type Currency = z.infer<typeof CurrencySchema>;

/** Importe en unidades menores de la divisa (céntimos, o yenes enteros). Tope: 100 000 000. */
export const MoneySchema = z.object({
  amountMinor: z.number().int().min(0).max(100_000_000),
  currency: CurrencySchema,
});
export type Money = z.infer<typeof MoneySchema>;

/** Importe con signo (un saldo: negativo si se debe). Mismo tope en valor absoluto. */
export const SignedMoneySchema = z.object({
  amountMinor: z.number().int().min(-100_000_000).max(100_000_000),
  currency: CurrencySchema,
});
export type SignedMoney = z.infer<typeof SignedMoneySchema>;

// Campos editables de una parada, en zod puro: la app los usa para validar su formulario con las
// mismas reglas que la API (la parte con `place` y los esquemas OpenAPI viven en viajes.ts).
export const StopTimeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
export const StopDurationSchema = z.number().int().min(1).max(1440);
export const StopNotesSchema = z.string().max(1000);
export const StopFieldsSchema = z.object({
  startTime: StopTimeSchema.nullable(),
  durationMinutes: StopDurationSchema.nullable(),
  estimatedCost: MoneySchema.nullable(),
  notes: StopNotesSchema.nullable(),
});

export const INTENTS = ["plan", "publish"] as const;

export const NotificationsSchema = z.object({
  tripExpenses: z.boolean().default(true),
  bookings: z.boolean().default(true),
  salesAndReviews: z.boolean().default(true),
  newsByEmail: z.boolean().default(false),
  weeklySummary: z.boolean().default(false),
});

export const PrivacySchema = z.object({
  publicProfile: z.boolean().default(false),
  showPersonalTrips: z.boolean().default(false),
  findableByEmail: z.boolean().default(false),
  stripPhotoLocation: z.boolean().default(true),
});

export const PreferencesSchema = z.object({
  interests: z.array(z.string().min(1).max(40)).max(30).default([]),
  budgetPerTrip: z.number().nonnegative().nullable().default(null),
  intent: z.array(z.enum(INTENTS)).default([]),
  notifications: NotificationsSchema.default(() => NotificationsSchema.parse({})),
  privacy: PrivacySchema.default(() => PrivacySchema.parse({})),
});
export type Preferences = z.infer<typeof PreferencesSchema>;

/** Documentos legales y sus versiones vigentes. `mayoria-edad` es la casilla de 18 años. */
export const LEGAL_DOCUMENTS = [
  { id: "terminos-uso", version: "2026-12-19", title: "Términos de uso" },
  { id: "privacidad", version: "2026-12-19", title: "Política de privacidad" },
  { id: "mayoria-edad", version: "2026-12-19", title: "Soy mayor de 18 años" },
] as const;

/** Formato de una aceptación: `<id>@<version>`. */
export const LEGAL_DOCUMENT_KEYS: readonly string[] = LEGAL_DOCUMENTS.map(
  (d) => `${d.id}@${d.version}`,
);

/**
 * Preferencias en un PATCH: cada clave es opcional, también dentro de `notifications` y
 * `privacy`, y sin valores por defecto, para que lo que no se envía no se toque.
 */
export const PreferencesPatchSchema = z
  .object({
    interests: z.array(z.string().min(1).max(40)).max(30),
    budgetPerTrip: z.number().nonnegative().nullable(),
    intent: z.array(z.enum(INTENTS)),
    notifications: z
      .object({
        tripExpenses: z.boolean(),
        bookings: z.boolean(),
        salesAndReviews: z.boolean(),
        newsByEmail: z.boolean(),
        weeklySummary: z.boolean(),
      })
      .partial(),
    privacy: z
      .object({
        publicProfile: z.boolean(),
        showPersonalTrips: z.boolean(),
        findableByEmail: z.boolean(),
        stripPhotoLocation: z.boolean(),
      })
      .partial(),
  })
  .partial();
export type PreferencesPatch = z.infer<typeof PreferencesPatchSchema>;
