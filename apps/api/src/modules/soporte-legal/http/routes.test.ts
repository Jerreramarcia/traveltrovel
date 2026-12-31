import { LegalDocumentsResponseSchema, SessionSchema } from "@app/contracts";
import { describe, expect, it } from "vitest";
import { createApp } from "../../../app.js";
import { InMemorySettingsRepository } from "../../sistema/index.js";
import { testConfig, testIdentidad } from "../../../test-support.js";
import type { AccountRegistered } from "../../identidad/index.js";
import { listAcceptances } from "../index.js";

const EMAIL = "ana@example.test";
const PASSWORD = "clave-segura-1";
const DOCS = ["terminos-uso@2026-12-19", "privacidad@2026-12-19", "mayoria-edad@2026-12-19"];

function setup() {
  const identidad = testIdentidad();
  const logged: string[] = [];
  const app = createApp({
    config: testConfig(),
    settings: new InMemorySettingsRepository("0.1.0"),
    errorReporter: { capture() {} },
    logger: { info() {}, error: (m, f) => void logged.push(`${m} ${JSON.stringify(f)}`) },
    auth: identidad.auth,
    events: identidad.events,
    rateLimiter: identidad.rateLimiter,
    profiles: identidad.profiles,
    profileRepository: identidad.profileRepository,
    acceptanceRepository: identidad.acceptanceRepository,
    geocoding: identidad.geocoding,
    mapLinks: identidad.mapLinks,
    travelEstimator: identidad.travelEstimator,
    tripRepository: identidad.tripRepository,
    groupRepository: identidad.groupRepository,
    notificationRepository: identidad.notificationRepository,
    expenseRepository: identidad.expenseRepository,
    exchangeRates: identidad.exchangeRates,
    receiptOcr: identidad.receiptOcr,
    timeZones: identidad.timeZones,
    bookingRepository: identidad.bookingRepository,
    photoRepository: identidad.photoRepository,
    videoRepository: identidad.videoRepository,
    memoryRepository: identidad.memoryRepository,
    planMediaRepository: identidad.planMediaRepository,
    planRepository: identidad.planRepository,
    searchIndex: identidad.searchIndex,
    savedRepository: identidad.savedRepository,
    reviewRepository: identidad.reviewRepository,
    reportRepository: identidad.reportRepository,
    fileStorage: identidad.fileStorage,
    now: () => identidad.clock.now,
  });
  const call = async (
    method: string,
    path: string,
    { body, token }: { body?: unknown; token?: string } = {},
  ) =>
    await app.request(path, {
      method,
      headers: {
        "cf-connecting-ip": "203.0.113.7",
        ...(body === undefined ? {} : { "content-type": "application/json" }),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });

  async function signUp(acceptedDocuments: string[], email = EMAIL, name = "Ana") {
    await call("POST", "/v1/identidad/registro", {
      body: { name, email, password: PASSWORD, acceptedDocuments },
    });
    const res = await call("POST", "/v1/identidad/verificar", {
      body: { email, code: identidad.auth.readCode(email) },
    });
    return SessionSchema.parse(await res.json());
  }
  const accepted = async (profileId: string) => {
    const list = await listAcceptances({ repo: identidad.acceptanceRepository }, profileId);
    // A igual fecha el orden es el del documento: aquí se compara sin depender de él.
    return list.sort(
      (a, b) =>
        DOCS.indexOf(`${a.document}@${a.version}`) - DOCS.indexOf(`${b.document}@${b.version}`),
    );
  };

  /** Cuenta del proveedor sin pasar por el registro (como Google): sin evento ni documentos. */
  async function signInWithoutDocuments(email = "google@example.test") {
    await identidad.auth.register({ name: "Gala", email, password: PASSWORD });
    identidad.auth.markVerified(email);
    const session = await identidad.auth.signIn(email, PASSWORD);
    if (!session.ok) throw new Error("signIn falló");
    return {
      accessToken: session.value.accessToken,
      profileId: await identidad.profiles(session.value.authId, { name: "Gala" }),
    };
  }

  return { app, call, signUp, signInWithoutDocuments, accepted, logged, ...identidad };
}

const errorBody = async (res: Response) => await res.json<{ error: { code: string } }>();

describe("GET /v1/legal/documentos", () => {
  it("is public and lists the current documents", async () => {
    const { call } = setup();
    const res = await call("GET", "/v1/legal/documentos");
    expect(res.status).toBe(200);
    const body = LegalDocumentsResponseSchema.parse(await res.json());
    expect(body.documents.map((d) => `${d.id}@${d.version}`)).toEqual(DOCS);
  });
});

describe("aceptaciones al registrarse", () => {
  it("records the 3 documents with the current versions", async () => {
    const { signUp, accepted } = setup();
    const session = await signUp(DOCS);
    const list = await accepted(session.user.id);
    expect(list.map((a) => `${a.document}@${a.version}`)).toEqual(DOCS);
    expect(list[0]?.acceptedAt).toEqual(new Date("2026-12-19T10:00:00Z"));
  });

  it("keeps the real name in the profile: the acceptance handler runs after perfil's", async () => {
    const { signUp, call } = setup();
    const session = await signUp(DOCS, EMAIL, "José Ñúñez");
    const res = await call("GET", "/v1/perfil/yo", { token: session.accessToken });
    expect((await res.json<{ name: string }>()).name).toBe("José Ñúñez");
  });

  it("does nothing when the event carries no documents (Google flow)", async () => {
    const { events, profileRepository, acceptanceRepository } = setup();
    const registered: AccountRegistered = {
      type: "identidad.AccountRegistered",
      authId: "auth-google",
      name: "Gala",
      email: "gala@example.test",
      acceptedDocuments: [],
      occurredAt: new Date(),
    };
    await events.publish(registered);
    const profile = await profileRepository.findByAuthId("auth-google");
    expect(profile).not.toBeNull();
    expect(await acceptanceRepository.listByProfile(profile?.id ?? "")).toEqual([]);
  });

  it("does not propagate a failure, and logs only the error name", async () => {
    const { signUp, logged, acceptanceRepository } = setup();
    acceptanceRepository.insertMany = () => Promise.reject(new TypeError(`boom ${EMAIL}`));
    const session = await signUp(DOCS);
    expect(session.accessToken).toBeTruthy();
    const line = logged.find((l) => l.includes("acceptances"));
    expect(line).toContain("TypeError");
    expect(logged.join("\n")).not.toContain(EMAIL);
    expect(logged.join("\n")).not.toContain("boom");
  });
});

describe("POST /v1/legal/aceptar", () => {
  it("requires a session", async () => {
    const { call } = setup();
    const res = await call("POST", "/v1/legal/aceptar", { body: { documents: DOCS } });
    expect(res.status).toBe(401);
    expect((await errorBody(res)).error.code).toBe("UNAUTHENTICATED");
  });

  it("records the documents of a person who signed up without them", async () => {
    const { call, signInWithoutDocuments, accepted } = setup();
    const session = await signInWithoutDocuments();
    const res = await call("POST", "/v1/legal/aceptar", {
      token: session.accessToken,
      body: { documents: DOCS },
    });
    expect(res.status).toBe(204);
    expect((await accepted(session.profileId)).map((a) => `${a.document}@${a.version}`)).toEqual(
      DOCS,
    );
  });

  it("is idempotent: accepting twice does not duplicate", async () => {
    const { call, signUp, accepted, clock } = setup();
    const session = await signUp(DOCS);
    clock.now += 60_000;
    const res = await call("POST", "/v1/legal/aceptar", {
      token: session.accessToken,
      body: { documents: DOCS },
    });
    expect(res.status).toBe(204);
    const list = await accepted(session.user.id);
    expect(list).toHaveLength(3);
    expect(list[0]?.acceptedAt).toEqual(new Date("2026-12-19T10:00:00Z"));
  });

  it("rejects unknown or outdated documents with 400 INVALID_REQUEST and records nothing", async () => {
    const { call, signInWithoutDocuments, accepted } = setup();
    const session = await signInWithoutDocuments();
    for (const documents of [
      ["cookies@2026-12-19"],
      ["privacidad@2020-01-01"],
      ["privacidad"],
      [DOCS[0], "cookies@2026-12-19"],
      [],
      "privacidad@2026-12-19",
    ]) {
      const res = await call("POST", "/v1/legal/aceptar", {
        token: session.accessToken,
        body: { documents },
      });
      expect(res.status).toBe(400);
      expect((await errorBody(res)).error.code).toBe("INVALID_REQUEST");
    }
    expect(await accepted(session.profileId)).toEqual([]);
  });
});
