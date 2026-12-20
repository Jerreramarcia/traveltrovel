import { describe, expect, it } from "vitest";
import {
  acceptanceKey,
  CURRENT_DOCUMENTS,
  CURRENT_DOCUMENT_KEYS,
  parseDocumentKey,
} from "./legal-documents.js";

describe("legal documents", () => {
  it("lists the three current documents in their versions", () => {
    expect(CURRENT_DOCUMENT_KEYS).toEqual([
      "terminos-uso@2026-12-19",
      "privacidad@2026-12-19",
      "mayoria-edad@2026-12-19",
    ]);
    expect(CURRENT_DOCUMENTS.map(acceptanceKey)).toEqual(CURRENT_DOCUMENT_KEYS);
  });

  it("parses only current keys", () => {
    expect(parseDocumentKey("privacidad@2026-12-19")).toEqual({
      id: "privacidad",
      version: "2026-12-19",
      title: "Política de privacidad",
    });
    for (const key of ["privacidad@2020-01-01", "cookies@2026-12-19", "privacidad", "", "@"]) {
      expect(parseDocumentKey(key)).toBeNull();
    }
  });
});
