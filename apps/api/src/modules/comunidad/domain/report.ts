import { DomainError, type DomainEvent } from "@app/shared";

// Copias de los contratos (`REPORT_TARGETS`, `REPORT_REASONS`, `COMMUNITY_RULES`,
// `STOP_NOTICE_KINDS`): `domain/` no importa `@app/contracts`. Un test de la aplicación comprueba
// que coinciden.

/** Qué se denuncia: un plan, una foto o un vídeo de un plan, una reseña y una lista pública. */
export const REPORT_TARGET_VALUES = ["plan", "plan_media", "review", "list"] as const;
export type ReportTargetType = (typeof REPORT_TARGET_VALUES)[number];

/** Los motivos de cada tipo (spec §2.5.3). */
export const REPORT_REASON_VALUES = {
  plan: ["false_info", "not_own_photos", "offensive", "spam", "other"],
  plan_media: ["unwanted_person", "not_own_photo", "offensive", "other"],
  review: ["not_traveled", "offensive", "spam", "other"],
  list: ["offensive", "spam", "other"],
} as const satisfies Record<ReportTargetType, readonly string[]>;

/** Las normas de la comunidad (boceto 63): el motivo de «Ocultar». */
export const COMMUNITY_RULE_VALUES = ["own", "photos", "prices", "personal", "affiliate"] as const;
export type CommunityRule = (typeof COMMUNITY_RULE_VALUES)[number];

export const STOP_NOTICE_KIND_VALUES = ["closed", "hours", "price", "other"] as const;
export type StopNoticeKind = (typeof STOP_NOTICE_KIND_VALUES)[number];

/** Tope de «Cuéntanos más» y del texto de un aviso de cambio. */
export const MAX_REPORT_TEXT = 500;
export const MAX_STOP_NOTICE_TEXT = 500;

export type ReportStatus = "open" | "actioned" | "dismissed";
export type ModerationAction = "hide" | "dismiss" | "revoke_badge";

/**
 * Una denuncia. Una por persona y cosa (índice único). `planId` es el plan de la cosa: el propio
 * plan, el de la foto o el de la reseña; `null` en una lista. Quién denunció no sale nunca de
 * `comunidad`: la bandeja solo agrupa y cuenta.
 */
export type Report = {
  id: string;
  reporterProfileId: string;
  targetType: ReportTargetType;
  targetId: string;
  planId: string | null;
  reason: string;
  text: string | null;
  status: ReportStatus;
  decidedBy: string | null;
  action: ModerationAction | null;
  decisionReason: string | null;
  decidedAt: Date | null;
  createdAt: Date;
};

/** Un aviso de cambio en una parada de un plan, de quien viajó con él. */
export type StopNotice = {
  id: string;
  planId: string;
  stopId: string;
  profileId: string;
  kind: StopNoticeKind;
  text: string | null;
  createdAt: Date;
};

const invalid = (message: string) => new DomainError("INVALID_REQUEST", message, 400);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const isTarget = (value: string): value is ReportTargetType =>
  (REPORT_TARGET_VALUES as readonly string[]).includes(value);

/** Texto plano opcional: sin espacios a los lados, vacío es `null`, y con tope. */
function cleanText(text: string | null | undefined, max: number): string | null {
  const trimmed = text?.trim() ?? "";
  if (trimmed.length > max) throw invalid("El texto es demasiado largo");
  return trimmed === "" ? null : trimmed;
}

/**
 * Comprueba y deja limpia una denuncia: un motivo de su tipo, texto de hasta 500 caracteres y, con
 * una foto, su plan. El `planId` de una reseña lo pone después la API (de la propia reseña); el de
 * un plan es el plan; una lista no tiene.
 */
export function normalizeReport(input: {
  targetType: string;
  targetId: string;
  planId?: string | undefined;
  reason: string;
  text?: string | null | undefined;
}): {
  targetType: ReportTargetType;
  targetId: string;
  planId: string | null;
  reason: string;
  text: string | null;
} {
  if (!isTarget(input.targetType)) throw invalid("Tipo desconocido");
  const targetType = input.targetType;
  const reasons: readonly string[] = REPORT_REASON_VALUES[targetType];
  if (!reasons.includes(input.reason)) throw invalid("Motivo que no es de este tipo");
  let planId: string | null = null;
  if (targetType === "plan") planId = input.targetId;
  if (targetType === "plan_media") {
    if (!input.planId) throw invalid("Una foto necesita su plan");
    planId = input.planId;
  }
  return {
    targetType,
    targetId: input.targetId,
    planId,
    reason: input.reason,
    text: cleanText(input.text, MAX_REPORT_TEXT),
  };
}

export function normalizeStopNotice(input: { kind: string; text?: string | null | undefined }): {
  kind: StopNoticeKind;
  text: string | null;
} {
  if (!(STOP_NOTICE_KIND_VALUES as readonly string[]).includes(input.kind)) {
    throw invalid("Tipo de aviso desconocido");
  }
  return { kind: input.kind as StopNoticeKind, text: cleanText(input.text, MAX_STOP_NOTICE_TEXT) };
}

/** `<tipo>:<id>`: cómo agrupa la bandeja lo denunciado. */
export const targetKeyOf = (targetType: ReportTargetType, targetId: string): string =>
  `${targetType}:${targetId}`;

export function parseTargetKey(key: string): {
  targetType: ReportTargetType;
  targetId: string;
} {
  const at = key.indexOf(":");
  const type = key.slice(0, at);
  const id = key.slice(at + 1);
  if (at < 0 || !isTarget(type) || !UUID.test(id)) throw invalid("Cosa desconocida");
  return { targetType: type, targetId: id };
}

/**
 * Comprueba una decisión de la bandeja: «Ocultar» y «Quitar la insignia» piden una norma (va en el
 * aviso al creador); «Quitar la insignia» solo vale para un plan. «Descartar» siempre.
 */
export function checkModeration(
  action: ModerationAction,
  reason: string | undefined,
  targetType: ReportTargetType,
): void {
  if (action !== "dismiss") {
    if (reason === undefined) throw invalid("Ocultar y quitar la insignia necesitan una norma");
    if (!(COMMUNITY_RULE_VALUES as readonly string[]).includes(reason)) {
      throw invalid("Norma desconocida");
    }
  }
  if (action === "revoke_badge" && targetType !== "plan") {
    throw invalid("Solo un plan tiene insignia");
  }
}

/** Cuánto de una reseña sale en la bandeja. */
export const PREVIEW_REVIEW_CHARS = 140;

/**
 * El texto corto de la cosa en la bandeja. Sale solo de la cosa (nunca de quien denunció): el
 * título del plan, el inicio de la reseña, el nombre de la lista o «Foto de <plan>».
 */
export function previewOf(
  targetType: ReportTargetType,
  facts: { title: string; text?: string | null },
): string {
  switch (targetType) {
    case "plan":
    case "list":
      return facts.title;
    case "plan_media":
      return `Foto de ${facts.title}`;
    case "review":
      return facts.text ? facts.text.slice(0, PREVIEW_REVIEW_CHARS) : `Reseña de ${facts.title}`;
  }
}

/** La última cosa de una página de la bandeja (por `count` desc, `firstAt` y `targetKey`). */
export type GroupCursor = { count: number; firstAt: Date; targetKey: string };

export function encodeGroupCursor(cursor: GroupCursor): string {
  return btoa(`${String(cursor.count)}|${cursor.firstAt.toISOString()}|${cursor.targetKey}`)
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}

export function decodeGroupCursor(value: string): GroupCursor {
  try {
    const [count, at, key] = atob(value.replaceAll("-", "+").replaceAll("_", "/")).split("|");
    const firstAt = new Date(at ?? "");
    const n = Number(count);
    if (!Number.isInteger(n) || n < 1 || Number.isNaN(firstAt.getTime())) throw new Error();
    parseTargetKey(key ?? "");
    return { count: n, firstAt, targetKey: key as string };
  } catch {
    throw invalid("Cursor no válido");
  }
}

/**
 * Se publica al ocultar algo o quitar «Plan probado» desde la bandeja: `notificaciones` avisa a su
 * autor («Hemos retirado <cosa> por <motivo>»; con `badge`, «Hemos quitado la insignia…»).
 * `title`: el plan (también de una foto o una reseña) o el nombre de la lista; `planId`, el plan
 * (`null` en una lista). `reason`: la norma. Nunca lleva quién denunció.
 */
export type ContentModerated = DomainEvent & {
  type: "comunidad.ContentModerated";
  authorProfileId: string;
  targetType: ReportTargetType | "badge";
  planId: string | null;
  title: string;
  reason: CommunityRule;
};

/** Se publica una vez por cosa decidida, con todas las personas que la denunciaron. */
export type ReportResolved = DomainEvent & {
  type: "comunidad.ReportResolved";
  reporterProfileIds: string[];
};

/**
 * Se publica tras «Avisar de un cambio»: `notificaciones` avisa al creador del plan. `text`: lo
 * que escribió quien avisó (o null), para que el creador sepa qué arreglar. Nunca lleva quién avisó.
 */
export type StopNoticeCreated = DomainEvent & {
  type: "comunidad.StopNoticeCreated";
  planId: string;
  stopId: string;
  planAuthorProfileId: string;
  planTitle: string;
  stopName: string;
  kind: StopNoticeKind;
  text: string | null;
};
