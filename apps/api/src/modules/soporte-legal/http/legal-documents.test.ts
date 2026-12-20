import { LEGAL_DOCUMENTS, LEGAL_DOCUMENT_KEYS } from "@app/contracts";
import { describe, expect, it } from "vitest";
import { CURRENT_DOCUMENTS, CURRENT_DOCUMENT_KEYS } from "../domain/legal-documents.js";

// La constante de dominio es una copia (el dominio no importa @app/contracts): este test la ata
// a la del contrato para que no se separen.
describe("legal documents vs the contract", () => {
  it("has the same ids, versions and titles", () => {
    expect(CURRENT_DOCUMENTS).toEqual(LEGAL_DOCUMENTS);
  });

  it("has the same acceptance keys", () => {
    expect(CURRENT_DOCUMENT_KEYS).toEqual(LEGAL_DOCUMENT_KEYS);
  });
});
