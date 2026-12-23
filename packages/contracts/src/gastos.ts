import { createRoute, z } from "@hono/zod-openapi";
import { ErrorResponseSchema } from "./errors.js";
import {
  CURRENCIES,
  CurrencySchema,
  AggregateMoneySchema,
  MAX_INPUT_MINOR,
  MoneySchema,
  SignedMoneySchema,
} from "./schemas.js";

export const EXPENSE_CATEGORIES = ["food", "activities", "transport", "lodging"] as const;
export const SPLIT_MODES = ["equal", "exact"] as const;
export const RATE_SOURCES = ["provider", "manual"] as const;
export const SETTLEMENT_METHODS = ["cash", "transfer", "other"] as const;
export const RECEIPT_MIME_TYPES = ["image/jpeg", "image/png"] as const;
export const RECEIPT_MAX_BASE64_LENGTH = 2_000_000;

export const ExpenseCategorySchema = z.enum(EXPENSE_CATEGORIES).openapi("ExpenseCategory");
export type ExpenseCategory = z.infer<typeof ExpenseCategorySchema>;
export const SplitModeSchema = z.enum(SPLIT_MODES).openapi("SplitMode");
export type SplitMode = z.infer<typeof SplitModeSchema>;
export const RateSourceSchema = z.enum(RATE_SOURCES).openapi("RateSource");
export type RateSource = z.infer<typeof RateSourceSchema>;
export const SettlementMethodSchema = z.enum(SETTLEMENT_METHODS).openapi("SettlementMethod");
export type SettlementMethod = z.infer<typeof SettlementMethodSchema>;

/** Importe de un gasto o un pago: siempre mayor que 0. */
export const PositiveMoneySchema = MoneySchema.extend({
  amountMinor: z.number().int().min(1).max(MAX_INPUT_MINOR),
});
const PersonRefSchema = z.object({ participantId: z.uuid(), name: z.string() });

export const ExpenseSplitInputSchema = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("equal"), participants: z.array(z.uuid()).min(1).max(100) }),
  z.object({
    mode: z.literal("exact"),
    shares: z
      .array(
        z.object({
          participantId: z.uuid(),
          amountMinor: z.number().int().min(0).max(MAX_INPUT_MINOR),
        }),
      )
      .min(1)
      .max(100),
  }),
]);

export const ExpenseInputSchema = z
  .object({
    description: z.string().trim().min(1).max(80),
    category: ExpenseCategorySchema,
    amount: PositiveMoneySchema,
    spentAt: z.iso.datetime(),
    paidBy: z.uuid(),
    stopId: z.uuid().nullable(),
    split: ExpenseSplitInputSchema,
    // Importe cobrado en la moneda del viaje (comisión de la tarjeta): fija el tipo a mano.
    chargedMinor: z.number().int().min(1).max(MAX_INPUT_MINOR).optional(),
    // Id (UUID v7) que elige el cliente al crear: permite reintentar sin duplicar.
    id: z.uuid().optional(),
  })
  .openapi("ExpenseInput");
export type ExpenseInput = z.infer<typeof ExpenseInputSchema>;

export const ExpenseUpdateInputSchema = ExpenseInputSchema.omit({ id: true })
  .extend({ baseVersion: z.number().int().min(1).optional() })
  .openapi("ExpenseUpdateInput");
export type ExpenseUpdateInput = z.infer<typeof ExpenseUpdateInputSchema>;

export const ExpenseShareSchema = z
  .object({
    participantId: z.uuid(),
    name: z.string(),
    active: z.boolean(),
    amount: MoneySchema,
    converted: AggregateMoneySchema,
  })
  .openapi("ExpenseShare");
export type ExpenseShare = z.infer<typeof ExpenseShareSchema>;

export const ExpenseSchema = z
  .object({
    id: z.uuid(),
    tripId: z.uuid(),
    // Empieza en 1 y sube 1 en cada edición.
    version: z.number().int().min(1),
    description: z.string(),
    category: ExpenseCategorySchema,
    amount: MoneySchema,
    converted: AggregateMoneySchema,
    // Moneda del viaje por unidad mayor de la del gasto: decimal en texto, 12 decimales.
    rate: z.string().nullable(),
    rateDate: z.string().nullable(),
    rateSource: RateSourceSchema,
    spentAt: z.iso.datetime(),
    paidBy: z.object({ participantId: z.uuid(), name: z.string(), active: z.boolean() }),
    stopId: z.uuid().nullable(),
    splitMode: SplitModeSchema,
    shares: z.array(ExpenseShareSchema),
    createdBy: PersonRefSchema,
    updatedBy: z.union([PersonRefSchema, z.null()]),
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
  })
  .openapi("Expense");
export type Expense = z.infer<typeof ExpenseSchema>;

export const ExpenseCreatedSchema = ExpenseSchema.extend({
  possibleDuplicateOf: z.array(z.uuid()),
}).openapi("ExpenseCreated");
export type ExpenseCreated = z.infer<typeof ExpenseCreatedSchema>;

// Mismo sobre que el resto de errores: los datos extra van en `error.details`.
export const ExpenseChangedSchema = z
  .object({
    error: z.object({
      code: z.literal("EXPENSE_CHANGED"),
      message: z.string(),
      details: z.object({ current: ExpenseSchema }),
    }),
  })
  .openapi("ExpenseChanged");
export type ExpenseChanged = z.infer<typeof ExpenseChangedSchema>;

export const ExpenseDeletedSchema = z
  .object({
    error: z.object({
      code: z.literal("EXPENSE_DELETED"),
      message: z.string(),
      details: z.object({ deletedBy: z.object({ name: z.string() }) }),
    }),
  })
  .openapi("ExpenseDeleted");
export type ExpenseDeleted = z.infer<typeof ExpenseDeletedSchema>;

export const TripRatesSchema = z
  .object({
    currency: CurrencySchema,
    date: z.iso.date(),
    // Moneda del viaje por unidad mayor de cada divisa: decimal en texto, 12 decimales.
    rates: z.partialRecord(z.enum(CURRENCIES), z.string()),
  })
  .openapi("TripRates");
export type TripRates = z.infer<typeof TripRatesSchema>;

export const ExpenseListSchema = z
  .object({ expenses: z.array(ExpenseSchema) })
  .openapi("ExpenseList");
export type ExpenseList = z.infer<typeof ExpenseListSchema>;

export const ExpensesSummarySchema = z
  .object({
    currency: MoneySchema.shape.currency,
    total: AggregateMoneySchema,
    today: AggregateMoneySchema,
    byCategory: z.array(z.object({ category: ExpenseCategorySchema, total: AggregateMoneySchema })),
    myBalance: SignedMoneySchema,
    // Los últimos 5.
    recent: z.array(ExpenseSchema).max(5),
  })
  .openapi("ExpensesSummary");
export type ExpensesSummary = z.infer<typeof ExpensesSummarySchema>;

export const SettlementSchema = z
  .object({
    id: z.uuid(),
    from: z.uuid(),
    to: z.uuid(),
    amount: MoneySchema,
    method: SettlementMethodSchema,
    recordedAt: z.iso.datetime(),
    createdBy: PersonRefSchema,
    createdAt: z.iso.datetime(),
  })
  .openapi("Settlement");
export type Settlement = z.infer<typeof SettlementSchema>;

export const SettlementInputSchema = z
  .object({
    from: z.uuid(),
    to: z.uuid(),
    amountMinor: z.number().int().min(1).max(MAX_INPUT_MINOR),
    method: SettlementMethodSchema,
    id: z.uuid().optional(),
    // Como mucho 1 día por delante de la hora del servidor (si no, 400): lo comprueba la API.
    recordedAt: z.iso
      .datetime()
      .optional()
      .openapi({ description: "Como mucho 1 día por delante de la hora del servidor" }),
  })
  .openapi("SettlementInput");
export type SettlementInput = z.infer<typeof SettlementInputSchema>;

export const SettlementCreatedSchema = SettlementSchema.extend({
  possibleDuplicateOf: z.array(z.uuid()),
}).openapi("SettlementCreated");
export type SettlementCreated = z.infer<typeof SettlementCreatedSchema>;

export const BalancesSchema = z
  .object({
    currency: MoneySchema.shape.currency,
    total: AggregateMoneySchema,
    myShare: AggregateMoneySchema,
    people: z.array(
      z.object({
        participantId: z.uuid(),
        name: z.string(),
        kind: z.enum(["member", "guest"]),
        active: z.boolean(),
        balance: SignedMoneySchema,
      }),
    ),
    transfers: z.array(z.object({ from: z.uuid(), to: z.uuid(), amount: AggregateMoneySchema })),
    settlements: z.array(SettlementSchema),
  })
  .openapi("Balances");
export type Balances = z.infer<typeof BalancesSchema>;

export const ReminderInputSchema = z
  .object({ from: z.uuid(), to: z.uuid() })
  .openapi("ReminderInput");
export type ReminderInput = z.infer<typeof ReminderInputSchema>;

export const ExpenseTextSchema = z.object({ text: z.string() }).openapi("ExpenseText");
export type ExpenseText = z.infer<typeof ExpenseTextSchema>;

export const ReceiptInputSchema = z
  .object({
    imageBase64: z.string().min(1).max(RECEIPT_MAX_BASE64_LENGTH),
    mimeType: z.enum(RECEIPT_MIME_TYPES),
  })
  .openapi("ReceiptInput");
export type ReceiptInput = z.infer<typeof ReceiptInputSchema>;

export const ReceiptReadingSchema = z
  .object({
    amount: z.union([MoneySchema, z.null()]),
    merchant: z.string().nullable(),
    date: z.string().nullable(),
  })
  .openapi("ReceiptReading");
export type ReceiptReading = z.infer<typeof ReceiptReadingSchema>;

/** Zona IANA del dispositivo: la API la valida y responde 400 VALIDATION si no existe. */
export const ExpensesSummaryQuerySchema = z.object({ tz: z.string().min(1).max(64) });

export const ExpenseDeleteQuerySchema = z.object({
  baseVersion: z.coerce.number().int().min(1).optional(),
});

const TripParamsSchema = z.object({ tripId: z.uuid() });
const ExpenseParamsSchema = z.object({ tripId: z.uuid(), expenseId: z.uuid() });
const SettlementParamsSchema = z.object({ tripId: z.uuid(), settlementId: z.uuid() });

const bearer = [{ bearerAuth: [] }];
const errorContent = { "application/json": { schema: ErrorResponseSchema } };
const unauthenticated = { content: errorContent, description: "Sin sesión válida" };
const invalid = { content: errorContent, description: "Petición inválida" };
const forbidden = { content: errorContent, description: "Miembro sin permiso" };
const notFound = { content: errorContent, description: "No existe o no eres miembro" };
const json = <T extends z.ZodType>(schema: T) => ({ "application/json": { schema } });
const body = <T extends z.ZodType>(schema: T) => ({ content: json(schema), required: true });
const idConflict = {
  content: errorContent,
  description: "ID_CONFLICT: el id ya existe con otro contenido, otro autor u otro viaje",
};
const saveErrors = {
  422: {
    content: errorContent,
    description: "SPLIT_MISMATCH o PARTICIPANT_NOT_ACTIVE",
  },
  503: { content: errorContent, description: "RATES_UNAVAILABLE" },
};

export const getExpensesSummaryRoute = createRoute({
  method: "get",
  path: "/v1/viajes/{tripId}/gastos",
  security: bearer,
  request: { params: TripParamsSchema, query: ExpensesSummaryQuerySchema },
  responses: {
    200: { content: json(ExpensesSummarySchema), description: "Resumen de gastos del viaje" },
    400: invalid,
    401: unauthenticated,
    404: notFound,
  },
});

export const listExpensesRoute = createRoute({
  method: "get",
  path: "/v1/viajes/{tripId}/gastos/lista",
  security: bearer,
  request: { params: TripParamsSchema },
  responses: {
    200: { content: json(ExpenseListSchema), description: "Todos los gastos, del más reciente" },
    400: invalid,
    401: unauthenticated,
    404: notFound,
  },
});

export const getExpensesTextRoute = createRoute({
  method: "get",
  path: "/v1/viajes/{tripId}/gastos/resumen-texto",
  security: bearer,
  request: { params: TripParamsSchema },
  responses: {
    200: { content: json(ExpenseTextSchema), description: "Resumen en texto para compartir" },
    400: invalid,
    401: unauthenticated,
    403: forbidden,
    404: notFound,
  },
});

export const createExpenseRoute = createRoute({
  method: "post",
  path: "/v1/viajes/{tripId}/gastos",
  security: bearer,
  request: { params: TripParamsSchema, body: body(ExpenseInputSchema) },
  responses: {
    201: {
      content: json(ExpenseCreatedSchema),
      description: "Gasto creado (o ya creado con ese id)",
    },
    400: invalid,
    401: unauthenticated,
    403: forbidden,
    404: notFound,
    409: idConflict,
    ...saveErrors,
  },
});

export const getExpenseRoute = createRoute({
  method: "get",
  path: "/v1/viajes/{tripId}/gastos/{expenseId}",
  security: bearer,
  request: { params: ExpenseParamsSchema },
  responses: {
    200: { content: json(ExpenseSchema), description: "Gasto" },
    400: invalid,
    401: unauthenticated,
    404: notFound,
  },
});

export const updateExpenseRoute = createRoute({
  method: "put",
  path: "/v1/viajes/{tripId}/gastos/{expenseId}",
  security: bearer,
  request: { params: ExpenseParamsSchema, body: body(ExpenseUpdateInputSchema) },
  responses: {
    200: { content: json(ExpenseSchema), description: "Gasto actualizado" },
    400: invalid,
    401: unauthenticated,
    403: forbidden,
    404: notFound,
    409: {
      content: json(ExpenseChangedSchema),
      description: "EXPENSE_CHANGED: baseVersion distinta de la actual",
    },
    410: {
      content: json(ExpenseDeletedSchema),
      description: "EXPENSE_DELETED: el gasto ya se borró",
    },
    ...saveErrors,
  },
});

export const deleteExpenseRoute = createRoute({
  method: "delete",
  path: "/v1/viajes/{tripId}/gastos/{expenseId}",
  security: bearer,
  request: { params: ExpenseParamsSchema, query: ExpenseDeleteQuerySchema },
  responses: {
    204: { description: "Gasto eliminado" },
    400: invalid,
    401: unauthenticated,
    403: forbidden,
    404: notFound,
    409: {
      content: json(ExpenseChangedSchema),
      description: "EXPENSE_CHANGED: baseVersion distinta de la actual",
    },
    410: {
      content: json(ExpenseDeletedSchema),
      description: "EXPENSE_DELETED: el gasto ya se borró",
    },
  },
});

export const getBalancesRoute = createRoute({
  method: "get",
  path: "/v1/viajes/{tripId}/saldos",
  security: bearer,
  request: { params: TripParamsSchema },
  responses: {
    200: { content: json(BalancesSchema), description: "Saldos, transferencias y pagos" },
    400: invalid,
    401: unauthenticated,
    404: notFound,
  },
});

export const createSettlementRoute = createRoute({
  method: "post",
  path: "/v1/viajes/{tripId}/pagos",
  security: bearer,
  request: { params: TripParamsSchema, body: body(SettlementInputSchema) },
  responses: {
    201: {
      content: json(SettlementCreatedSchema),
      description: "Pago registrado (o ya registrado con ese id)",
    },
    400: invalid,
    401: unauthenticated,
    403: forbidden,
    404: notFound,
    409: idConflict,
    422: { content: errorContent, description: "PARTICIPANT_NOT_ACTIVE" },
  },
});

export const deleteSettlementRoute = createRoute({
  method: "delete",
  path: "/v1/viajes/{tripId}/pagos/{settlementId}",
  security: bearer,
  request: { params: SettlementParamsSchema },
  responses: {
    // Idempotente: también 204 si el pago ya no existe. 404 solo para quien no es miembro.
    204: { description: "Pago deshecho (o ya no existía)" },
    400: invalid,
    401: unauthenticated,
    403: forbidden,
    404: notFound,
  },
});

export const getTripRatesRoute = createRoute({
  method: "get",
  path: "/v1/viajes/{tripId}/tipos",
  security: bearer,
  request: { params: TripParamsSchema },
  responses: {
    200: {
      content: json(TripRatesSchema),
      description: "Tipos de cambio al viaje, para calcular sin red",
    },
    400: invalid,
    401: unauthenticated,
    404: notFound,
    503: { content: errorContent, description: "RATES_UNAVAILABLE" },
  },
});

export const remindDebtRoute = createRoute({
  method: "post",
  path: "/v1/viajes/{tripId}/saldos/recordar",
  security: bearer,
  request: { params: TripParamsSchema, body: body(ReminderInputSchema) },
  responses: {
    204: { description: "Recordatorio enviado" },
    400: invalid,
    401: unauthenticated,
    403: forbidden,
    404: notFound,
    409: {
      content: errorContent,
      description: "NO_PENDING_DEBT: quien debe no tiene cuenta o no debe a esa persona",
    },
    422: { content: errorContent, description: "PARTICIPANT_NOT_ACTIVE" },
    429: { content: errorContent, description: "REMINDER_TOO_SOON" },
  },
});

export const readReceiptRoute = createRoute({
  method: "post",
  path: "/v1/viajes/{tripId}/tickets",
  security: bearer,
  request: { params: TripParamsSchema, body: body(ReceiptInputSchema) },
  responses: {
    200: { content: json(ReceiptReadingSchema), description: "Lo leído del ticket" },
    400: invalid,
    401: unauthenticated,
    403: forbidden,
    404: notFound,
    422: { content: errorContent, description: "RECEIPT_UNREADABLE" },
    429: { content: errorContent, description: "RECEIPT_LIMIT" },
    503: {
      content: errorContent,
      description:
        "RECEIPT_UNAVAILABLE: el proveedor de lectura no responde; no gasta la lectura del día",
    },
  },
});
