/**
 * Documentos legales y sus versiones vigentes. Copia de `LEGAL_DOCUMENTS` de `@app/contracts`
 * (el dominio no lo importa): `http/legal-documents.test.ts` comprueba que no se separan.
 */
export type LegalDocument = { id: string; version: string; title: string };

export const CURRENT_DOCUMENTS: readonly LegalDocument[] = [
  { id: "terminos-uso", version: "2026-12-19", title: "Términos de uso" },
  { id: "privacidad", version: "2026-12-19", title: "Política de privacidad" },
  { id: "mayoria-edad", version: "2026-12-19", title: "Soy mayor de 18 años" },
];

/** Formato de una aceptación: `<id>@<versión>`. */
export const acceptanceKey = (d: LegalDocument): string => `${d.id}@${d.version}`;

export const CURRENT_DOCUMENT_KEYS: readonly string[] = CURRENT_DOCUMENTS.map(acceptanceKey);

/** El documento vigente que nombra la clave, o `null` si es desconocido o no es la versión vigente. */
export function parseDocumentKey(key: string): LegalDocument | null {
  return CURRENT_DOCUMENTS.find((d) => acceptanceKey(d) === key) ?? null;
}
