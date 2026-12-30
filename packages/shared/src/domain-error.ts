export type DomainErrorStatus =
  400 | 401 | 403 | 404 | 409 | 410 | 412 | 413 | 415 | 422 | 429 | 503;

export class DomainError extends Error {
  constructor(
    readonly code: string,
    message: string,
    /** Estado HTTP con el que la API responde a este error; 400 por defecto. */
    readonly status: DomainErrorStatus = 400,
    /** Datos extra para el cliente, que salen en `error.details` de la respuesta. */
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "DomainError";
  }
}

/** Hecho ocurrido en un módulo, que otros módulos pueden escuchar. */
export type DomainEvent = { type: string; occurredAt: Date };
