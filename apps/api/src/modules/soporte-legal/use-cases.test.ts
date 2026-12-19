import { describe, expect, it } from "vitest";
import { acceptDocuments, listAcceptances } from "./application/legal-use-cases.js";
import { InMemoryAcceptanceRepository } from "./infrastructure/in-memory-acceptance-repository.js";

const ALL = ["terminos-uso@2026-12-19", "privacidad@2026-12-19", "mayoria-edad@2026-12-19"];
const T1 = new Date("2026-12-19T10:00:00.000Z");
const T2 = new Date("2026-12-19T11:00:00.000Z");

describe("acceptDocuments", () => {
  it("records each document in its current version", async () => {
    const repo = new InMemoryAcceptanceRepository();
    const result = await acceptDocuments({ repo, now: () => T1 }, "p1", ALL);
    expect(result.ok).toBe(true);
    // A igual fecha salen ordenadas por documento.
    expect(await listAcceptances({ repo }, "p1")).toEqual([
      { document: "mayoria-edad", version: "2026-12-19", acceptedAt: T1 },
      { document: "privacidad", version: "2026-12-19", acceptedAt: T1 },
      { document: "terminos-uso", version: "2026-12-19", acceptedAt: T1 },
    ]);
  });

  it("is idempotent, also with repeated keys in one request", async () => {
    const repo = new InMemoryAcceptanceRepository();
    await acceptDocuments({ repo, now: () => T1 }, "p1", [ALL[0] ?? "", ALL[0] ?? ""]);
    await acceptDocuments({ repo, now: () => T2 }, "p1", [ALL[0] ?? ""]);
    expect(await listAcceptances({ repo }, "p1")).toEqual([
      { document: "terminos-uso", version: "2026-12-19", acceptedAt: T1 },
    ]);
  });

  it("rejects an unknown or outdated document and records nothing", async () => {
    const repo = new InMemoryAcceptanceRepository();
    for (const bad of ["cookies@2026-12-19", "privacidad@2020-01-01", "privacidad"]) {
      const result = await acceptDocuments({ repo }, "p1", [ALL[0] ?? "", bad]);
      expect(result).toEqual({ ok: false, error: "unknown_document" });
    }
    expect(await listAcceptances({ repo }, "p1")).toEqual([]);
  });
});
