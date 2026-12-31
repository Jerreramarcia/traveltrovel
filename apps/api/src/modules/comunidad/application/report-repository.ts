import type {
  GroupCursor,
  ModerationAction,
  Report,
  ReportStatus,
  ReportTargetType,
  StopNotice,
} from "../domain/report.js";

/** Una cosa denunciada y abierta: sus denuncias abiertas juntas. */
export type OpenGroup = {
  targetType: ReportTargetType;
  targetId: string;
  planId: string | null;
  count: number;
  /** La denuncia abierta más antigua. */
  firstAt: Date;
};

export type ReportTargetRef = { targetType: ReportTargetType; targetId: string };

export type ReportDecision = {
  status: Exclude<ReportStatus, "open">;
  decidedBy: string;
  action: ModerationAction;
  decisionReason: string | null;
  decidedAt: Date;
};

/**
 * Denuncias y avisos de cambio. No necesita transacciones: crear confía en el índice único
 * `(reporter_profile_id, target_type, target_id)` y cerrar es un solo `UPDATE … WHERE status = 'open'`.
 */
export interface ReportRepository {
  /**
   * Crea la denuncia. `false` (sin crear nada) si esa persona ya denunció esa cosa, también si otra
   * petición suya llegó a la vez.
   */
  insert(report: Report): Promise<boolean>;
  /** La denuncia de esa persona sobre esa cosa (abierta o cerrada), si la hay. */
  findByReporter(
    reporterProfileId: string,
    targetType: ReportTargetType,
    targetId: string,
  ): Promise<Report | null>;
  /** Cuántas denuncias ha hecho esa persona desde `since`. */
  countSince(reporterProfileId: string, since: Date): Promise<number>;
  /**
   * Las cosas con denuncias abiertas, por número de denuncias (de más a menos), luego por la más
   * antigua y luego por `<tipo>:<id>`; después de `after`, si se da.
   */
  listOpenGroups(query: { limit: number; after: GroupCursor | null }): Promise<OpenGroup[]>;
  /** Las denuncias abiertas de esas cosas, de la más antigua a la más reciente. */
  listOpenFor(targets: ReportTargetRef[]): Promise<Report[]>;
  /**
   * Cierra las denuncias abiertas de esa cosa con la decisión. Devuelve quiénes las hicieron (solo
   * las que cerró esta llamada: si otra revisora decidió a la vez, una de las dos recibe `[]`).
   */
  close(target: ReportTargetRef, decision: ReportDecision): Promise<string[]>;

  insertStopNotice(notice: StopNotice): Promise<void>;
  /** Cuántos avisos de cambio ha mandado esa persona desde `since`. */
  countStopNoticesSince(profileId: string, since: Date): Promise<number>;
}
