import { err, ok, type Result } from "@app/shared";
import { parseDocumentKey, type LegalDocument } from "../domain/legal-documents.js";
import type { AcceptanceRepository } from "./acceptance-repository.js";

/** Resuelve el id del perfil de `authId`, creándolo si falta (lo cablea `app.ts`, no se importa `perfil`). */
export type ResolveProfileId = (authId: string) => Promise<string>;

export type LegalDeps = { repo: AcceptanceRepository; now?: () => Date };

export type AcceptedDocument = { document: string; version: string; acceptedAt: Date };

/**
 * Registra la aceptación de documentos (`"<id>@<versión>"`) en su versión vigente. Si alguno es
 * desconocido o no es la vigente no se guarda nada. Idempotente: repetir no duplica.
 */
export async function acceptDocuments(
  deps: LegalDeps,
  profileId: string,
  keys: readonly string[],
): Promise<Result<void, "unknown_document">> {
  const documents = new Map<string, LegalDocument>();
  for (const key of keys) {
    const document = parseDocumentKey(key);
    if (!document) return err("unknown_document");
    documents.set(key, document);
  }
  const acceptedAt = (deps.now ?? (() => new Date()))();
  await deps.repo.insertMany(
    [...documents.values()].map((d) => ({
      profileId,
      document: d.id,
      version: d.version,
      acceptedAt,
    })),
  );
  return ok(undefined);
}

/** Lo que la persona ha aceptado, para la exportación de datos. */
export async function listAcceptances(
  deps: Pick<LegalDeps, "repo">,
  profileId: string,
): Promise<AcceptedDocument[]> {
  const rows = await deps.repo.listByProfile(profileId);
  return rows.map(({ document, version, acceptedAt }) => ({ document, version, acceptedAt }));
}
