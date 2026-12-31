import { DataExportSchema, SessionSchema } from "@app/contracts";
import { describe, expect, it, vi } from "vitest";
import { createApp } from "../../../app.js";
import { InMemorySettingsRepository } from "../../sistema/index.js";
import { testConfig, testIdentidad } from "../../../test-support.js";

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
    logger: {
      info: (m, f) => void logged.push(`${m} ${JSON.stringify(f)}`),
      error: (m, f) => void logged.push(`${m} ${JSON.stringify(f)}`),
    },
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
  async function signUp() {
    await call("POST", "/v1/identidad/registro", {
      body: { name: "Ana", email: EMAIL, password: PASSWORD, acceptedDocuments: DOCS },
    });
    const res = await call("POST", "/v1/identidad/verificar", {
      body: { email: EMAIL, code: identidad.auth.readCode(EMAIL) },
    });
    return SessionSchema.parse(await res.json());
  }
  return { call, signUp, logged, ...identidad };
}

/** El token se verifica con el proveedor sano; todo lo que venga después ve la caída. */
function failAfterVerification(auth: ReturnType<typeof testIdentidad>["auth"]) {
  const original = auth.verifyAccessToken.bind(auth);
  vi.spyOn(auth, "verifyAccessToken").mockImplementation(async (token) => {
    auth.outage(false);
    const verified = await original(token);
    auth.outage(true);
    return verified;
  });
}

const errorCode = async (res: Response) =>
  (await res.json<{ error: { code: string } }>()).error.code;
const DELETE_BODY = { confirmation: "ELIMINAR" };

describe("GET /v1/perfil/yo/datos", () => {
  it("exports profile, preferences, acceptances and account without tokens or passwords", async () => {
    const { call, signUp } = setup();
    const session = await signUp();
    const res = await call("GET", "/v1/perfil/yo/datos", { token: session.accessToken });
    expect(res.status).toBe(200);
    const text = await res.text();
    const data = DataExportSchema.parse(JSON.parse(text));
    expect(data.profile).toMatchObject({ username: "ana", name: "Ana", email: EMAIL });
    expect(data.preferences).toEqual(data.profile.preferences);
    expect(data.acceptances.map((a) => a.document).sort()).toEqual([
      "mayoria-edad",
      "privacidad",
      "terminos-uso",
    ]);
    expect(data.account).toEqual({ email: EMAIL, loginMethods: ["password"] });
    // "password" aparece como valor de loginMethods (lo fija el contrato): se busca como clave o hash.
    expect(text).not.toMatch(/accessToken|refreshToken|"password"\s*:|passwordHash|hash/i);
    expect(text).not.toContain(session.accessToken);
    expect(text).not.toContain(session.refreshToken);
  });

  it("answers 401 without a session", async () => {
    const { call } = setup();
    const res = await call("GET", "/v1/perfil/yo/datos");
    expect(res.status).toBe(401);
    expect(await errorCode(res)).toBe("UNAUTHENTICATED");
  });

  it("answers 503 when the provider is down and logs no email", async () => {
    const { call, signUp, auth, logged } = setup();
    const session = await signUp();
    failAfterVerification(auth);
    const res = await call("GET", "/v1/perfil/yo/datos", { token: session.accessToken });
    expect(res.status).toBe(503);
    expect(await errorCode(res)).toBe("AUTH_PROVIDER_UNAVAILABLE");
    expect(logged.join("\n")).not.toContain(EMAIL);
  });
});

describe("DELETE /v1/perfil/yo", () => {
  it("rejects a wrong confirmation with 400 and keeps everything", async () => {
    const { call, signUp, profileRepository } = setup();
    const session = await signUp();
    const res = await call("DELETE", "/v1/perfil/yo", {
      token: session.accessToken,
      body: { confirmation: "eliminar" },
    });
    expect(res.status).toBe(400);
    expect((await profileRepository.findByUsername("ana"))?.deletedAt).toBeNull();
    expect((await call("GET", "/v1/perfil/yo", { token: session.accessToken })).status).toBe(200);
  });

  it("answers 503 and leaves the profile intact when the provider is down", async () => {
    const { call, signUp, auth, profileRepository } = setup();
    const session = await signUp();
    const before = await profileRepository.findByUsername("ana");
    failAfterVerification(auth);
    const res = await call("DELETE", "/v1/perfil/yo", {
      token: session.accessToken,
      body: DELETE_BODY,
    });
    expect(res.status).toBe(503);
    expect(await errorCode(res)).toBe("AUTH_PROVIDER_UNAVAILABLE");
    auth.outage(false);
    expect(await profileRepository.findByUsername("ana")).toEqual(before);
    expect(before?.deletedAt).toBeNull();
  });

  it("anonymizes, hides the public profile, kills the login, keeps acceptances and publishes the event", async () => {
    const { call, signUp, auth, events, profileRepository, acceptanceRepository, logged } = setup();
    const session = await signUp();
    const profileId = session.user.id;
    const published: unknown[] = [];
    events.subscribe("identidad.AccountDeleted", (e) => {
      published.push(e);
      return Promise.resolve();
    });
    await call("PATCH", "/v1/perfil/yo", {
      token: session.accessToken,
      body: { preferences: { privacy: { publicProfile: true } } },
    });
    expect((await call("GET", "/v1/perfil/ana")).status).toBe(200);

    const res = await call("DELETE", "/v1/perfil/yo", {
      token: session.accessToken,
      body: DELETE_BODY,
    });
    expect(res.status).toBe(204);

    const profile = await profileRepository.findByUsername(`eliminado-${profileId}`);
    expect(profile).toMatchObject({
      id: profileId,
      name: "Usuario eliminado",
      city: null,
      bio: null,
    });
    expect(profile?.deletedAt).not.toBeNull();
    expect((await call("GET", "/v1/perfil/ana")).status).toBe(404);
    const login = await auth.signIn(EMAIL, PASSWORD);
    expect(login.ok ? null : login.error.code).toBe("INVALID_CREDENTIALS");
    expect(published).toMatchObject([{ type: "identidad.AccountDeleted", profileId }]);
    expect(await acceptanceRepository.listByProfile(profileId)).toHaveLength(3);
    expect(logged.join("\n")).not.toContain(EMAIL);
  });

  it("answers 401 when the same access token deletes twice", async () => {
    const { call, signUp, auth } = setup();
    const session = await signUp();
    // Un JWT sigue siendo válido hasta que caduca aunque la identidad ya no exista (ADR 0003).
    const verified = await auth.verifyAccessToken(session.accessToken);
    vi.spyOn(auth, "verifyAccessToken").mockResolvedValue(verified);
    expect(
      (await call("DELETE", "/v1/perfil/yo", { token: session.accessToken, body: DELETE_BODY }))
        .status,
    ).toBe(204);
    const again = await call("DELETE", "/v1/perfil/yo", {
      token: session.accessToken,
      body: DELETE_BODY,
    });
    expect(again.status).toBe(401);
    expect(await errorCode(again)).toBe("UNAUTHENTICATED");
  });
});
