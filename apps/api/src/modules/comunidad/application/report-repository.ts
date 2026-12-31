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

/** Una denuncia que una decisión acaba de cerrar (reclamar). */
export type ClaimedReport = Pick<Report, "id" | "reporterProfileId" | "planId">;

/**
 * Denuncias y avisos de cambio. No necesita transacciones: crear confía en el índice único parcial
 * `(reporter_profile_id, target_type, target_id) WHERE status = 'open'` y cerrar es un solo
 * `UPDATE … WHERE status = 'open'`.
 */
export interface ReportRepository {
  /**
   * Crea la denuncia. `false` (sin crear nada) si esa persona ya tiene una abierta sobre esa cosa,
   * también si otra petición suya llegó a la vez. Una ya decidida no cuenta: algo que vuelve tras una
   * retirada se puede denunciar otra vez.
   */
  insert(report: Report): Promise<boolean>;
  /** La denuncia abierta de esa persona sobre esa cosa, si la hay. */
  findOpenByReporter(
    reporterProfileId: string,
    targetType: ReportTargetType,
    targetId: string,
  ): Promise<Report | null>;
  /** Todas las denuncias de esa persona (también las decididas), la más reciente primero. */
  listByReporter(reporterProfileId: string): Promise<Report[]>;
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
   * Cierra (reclama) las denuncias abiertas de esa cosa con la decisión. Devuelve las que cerró esta
   * llamada: si otra revisora decidió a la vez, una de las dos recibe `[]`.
   */
  close(target: ReportTargetRef, decision: ReportDecision): Promise<ClaimedReport[]>;
  /**
   * Deshace un cierre cuya acción falló: esas denuncias vuelven a estar abiertas y sin decisión. Si
   * entre medias su autora denunció otra vez la misma cosa, se queda la nueva y la vieja se borra.
   */
  reopen(ids: string[]): Promise<void>;

  insertStopNotice(notice: StopNotice): Promise<void>;
  /** Cuántos avisos de cambio ha mandado esa persona desde `since`. */
  countStopNoticesSince(profileId: string, since: Date): Promise<number>;
  /** Los avisos de cambio de esa persona, el más reciente primero (para su descarga de datos). */
  listStopNoticesBy(profileId: string): Promise<StopNotice[]>;
  /** Olvida una cuenta borrada: sus denuncias y sus avisos de cambio. */
  forgetProfile(profileId: string): Promise<void>;
}
