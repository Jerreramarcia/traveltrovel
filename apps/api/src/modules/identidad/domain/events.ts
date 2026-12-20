import type { DomainEvent } from "@app/shared";

/** Se publica cuando nace una cuenta nueva (correo o Google). `perfil` y `soporte-legal` reaccionan. */
export type AccountRegistered = DomainEvent & {
  type: "identidad.AccountRegistered";
  authId: string;
  name: string;
  email: string;
  /** Documentos aceptados, como `"<id>@<versión>"`; vacío si la aceptación se pide después (Google). */
  acceptedDocuments: string[];
};

/** Se publica cuando se borra la cuenta, para que cada módulo limpie lo suyo. */
export type AccountDeleted = DomainEvent & {
  type: "identidad.AccountDeleted";
  authId: string;
  profileId: string;
};
