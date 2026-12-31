import { PreferencesSchema, ProfileSchema, CreatorPageSchema, SessionSchema } from "@app/contracts";
import { describe, expect, it } from "vitest";
import { createApp } from "../../../app.js";
import { InMemorySettingsRepository } from "../../sistema/index.js";
import { defaultPreferences } from "../domain/profile.js";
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
  const repo = identidad.profileRepository;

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

  /** Registro y verificación por la API: publica AccountRegistered. */
  async function signUp(email = EMAIL, name = "Ana") {
    await call("POST", "/v1/identidad/registro", {
      body: { name, email, password: PASSWORD, acceptedDocuments: DOCS },
    });
    const res = await call("POST", "/v1/identidad/verificar", {
      body: { email, code: identidad.auth.readCode(email) },
    });
    return SessionSchema.parse(await res.json());
  }

  /** Cuenta que existe en el proveedor pero sin pasar por el registro: no hay evento ni perfil. */
  async function identityWithoutProfile(email = "sinperfil@example.test") {
    await identidad.auth.register({ name: "Sin Perfil", email, password: PASSWORD });
    identidad.auth.markVerified(email);
    const session = await identidad.auth.signIn(email, PASSWORD);
    if (!session.ok) throw new Error("signIn falló");
    return session.value;
  }

  return { app, call, signUp, identityWithoutProfile, repo, logged, ...identidad };
}

const errorBody = async (res: Response) => await res.json<{ error: { code: string } }>();

describe("alta del perfil al registrarse", () => {
  it("crea el perfil con el nombre y un usuario generado", async () => {
    const { signUp, call } = setup();
    const session = await signUp(EMAIL, "José Ñúñez");
    const res = await call("GET", "/v1/perfil/yo", { token: session.accessToken });
    expect(res.status).toBe(200);
    const profile = ProfileSchema.parse(await res.json());
    expect(profile).toMatchObject({
      id: session.user.id,
      name: "José Ñúñez",
      username: "jose.nunez",
      email: EMAIL,
      language: "es",
      currency: "EUR",
      onboardingCompleted: false,
      bio: null,
      city: null,
    });
  });

  it("da jose.nunez2 al segundo José Ñúñez", async () => {
    const { signUp, call } = setup();
    await signUp("a@example.test", "José Ñúñez");
    const second = await signUp("b@example.test", "José Ñúñez");
    const res = await call("GET", "/v1/perfil/yo", { token: second.accessToken });
    expect(ProfileSchema.parse(await res.json()).username).toBe("jose.nunez2");
  });

  it("no rompe el registro si falla el alta del perfil", async () => {
    const { call, repo, logged } = setup();
    repo.insertIfAbsent = () => Promise.reject(new Error("db caída"));
    const res = await call("POST", "/v1/identidad/registro", {
      body: { name: "Ana", email: EMAIL, password: PASSWORD, acceptedDocuments: DOCS },
    });
    expect(res.status).toBe(202);
    expect(logged.join("\n")).toContain("ensureProfile failed");
    expect(logged.join("\n")).not.toContain(EMAIL);
  });
});

describe("requireProfile", () => {
  it("crea el perfil en la primera petición autenticada si no existe", async () => {
    const { call, identityWithoutProfile, repo } = setup();
    const session = await identityWithoutProfile();
    expect(await repo.findByAuthId(session.authId)).toBeNull();
    const res = await call("GET", "/v1/perfil/yo", { token: session.accessToken });
    expect(res.status).toBe(200);
    const profile = ProfileSchema.parse(await res.json());
    // Nada del correo llega al nombre ni al usuario, que son públicos.
    expect(profile.name).toBe("Viajero");
    expect(profile.username).toBe("viajero");
    expect(JSON.stringify([profile.name, profile.username])).not.toContain("sinperfil");
    expect((await repo.findByAuthId(session.authId))?.id).toBe(profile.id);
  });

  it("deja un único perfil con peticiones concurrentes", async () => {
    const { call, identityWithoutProfile } = setup();
    const session = await identityWithoutProfile();
    const responses = await Promise.all(
      Array.from({ length: 5 }, () => call("GET", "/v1/perfil/yo", { token: session.accessToken })),
    );
    const ids = await Promise.all(
      responses.map(async (r) => ProfileSchema.parse(await r.json()).id),
    );
    expect(new Set(ids).size).toBe(1);
  });

  it("responde 401 UNAUTHENTICATED sin token o con un token inválido", async () => {
    const { call } = setup();
    for (const token of [undefined, "no-es-un-token"]) {
      const res = await call("GET", "/v1/perfil/yo", token ? { token } : {});
      expect(res.status).toBe(401);
      expect((await errorBody(res)).error.code).toBe("UNAUTHENTICATED");
    }
  });

  it("responde 401 con el mismo cuerpo si el perfil está borrado, y no crea otro", async () => {
    const { call, signUp, repo } = setup();
    const session = await signUp();
    const anonymous = await call("GET", "/v1/perfil/yo");
    const profile = await repo.findByUsername("ana");
    if (!profile) throw new Error("falta el perfil");
    repo.markDeleted(profile.id, new Date());

    const res = await call("GET", "/v1/perfil/yo", { token: session.accessToken });
    expect(res.status).toBe(401);
    expect(await res.text()).toBe(await anonymous.text());
    const patch = await call("PATCH", "/v1/perfil/yo", {
      token: session.accessToken,
      body: { name: "Otra" },
    });
    expect(patch.status).toBe(401);
    // Sigue habiendo un solo perfil para esa persona: el borrado.
    expect((await repo.findByAuthId(profile.authId))?.id).toBe(profile.id);
    expect(await repo.findByUsername("ana2")).toBeNull();
  });
});

describe("preferencias por defecto", () => {
  it("el dominio y el contrato dan las mismas, con el perfil privado", () => {
    expect(defaultPreferences()).toEqual(PreferencesSchema.parse({}));
    expect(defaultPreferences().privacy.publicProfile).toBe(false);
  });
});

describe("PATCH /v1/perfil/yo", () => {
  it("actualiza los campos y marca el onboarding una sola vez", async () => {
    const { call, signUp, clock } = setup();
    const { accessToken: token } = await signUp();
    const res = await call("PATCH", "/v1/perfil/yo", {
      token,
      body: {
        name: "Ana María",
        bio: "Viajera",
        city: "Sevilla",
        language: "en",
        currency: "USD",
        onboardingCompleted: true,
        username: "ana.maria",
      },
    });
    expect(res.status).toBe(200);
    const profile = ProfileSchema.parse(await res.json());
    expect(profile).toMatchObject({
      name: "Ana María",
      bio: "Viajera",
      city: "Sevilla",
      language: "en",
      currency: "USD",
      onboardingCompleted: true,
      username: "ana.maria",
    });
    clock.now += 60_000;
    const again = await call("PATCH", "/v1/perfil/yo", {
      token,
      body: { onboardingCompleted: true },
    });
    expect(again.status).toBe(200);
  });

  it("mezcla las preferencias parciales sin tocar lo que no se envía", async () => {
    const { call, signUp } = setup();
    const { accessToken: token } = await signUp();
    await call("PATCH", "/v1/perfil/yo", {
      token,
      body: { preferences: { privacy: { publicProfile: false } } },
    });
    const res = await call("PATCH", "/v1/perfil/yo", {
      token,
      body: { preferences: { interests: ["playa"] } },
    });
    const { preferences } = ProfileSchema.parse(await res.json());
    expect(preferences.interests).toEqual(["playa"]);
    expect(preferences.privacy.publicProfile).toBe(false);
    expect(preferences.privacy.findableByEmail).toBe(false);
    expect(preferences.privacy.stripPhotoLocation).toBe(true);
  });

  it("cambia solo la clave de privacidad enviada y sustituye las listas", async () => {
    const { call, signUp } = setup();
    const { accessToken: token } = await signUp();
    await call("PATCH", "/v1/perfil/yo", {
      token,
      body: { preferences: { interests: ["a", "b"] } },
    });
    const res = await call("PATCH", "/v1/perfil/yo", {
      token,
      body: { preferences: { privacy: { findableByEmail: true }, interests: ["c"] } },
    });
    const { preferences } = ProfileSchema.parse(await res.json());
    expect(preferences.privacy).toEqual({
      publicProfile: false,
      showPersonalTrips: false,
      findableByEmail: true,
      stripPhotoLocation: true,
    });
    expect(preferences.interests).toEqual(["c"]);
  });

  it("responde 409 USERNAME_TAKEN con 'Juanma' si existe 'juanma'", async () => {
    const { call, signUp } = setup();
    const a = await signUp("a@example.test", "Juanma");
    const b = await signUp("b@example.test", "Otra");
    expect(
      ProfileSchema.parse(
        await (await call("GET", "/v1/perfil/yo", { token: a.accessToken })).json(),
      ).username,
    ).toBe("juanma");
    const res = await call("PATCH", "/v1/perfil/yo", {
      token: b.accessToken,
      body: { username: "Juanma" },
    });
    expect(res.status).toBe(409);
    expect((await errorBody(res)).error.code).toBe("USERNAME_TAKEN");
  });

  it("deja que la persona cambie la capitalización de su propio usuario", async () => {
    const { call, signUp } = setup();
    const { accessToken: token } = await signUp("a@example.test", "Juanma");
    const res = await call("PATCH", "/v1/perfil/yo", { token, body: { username: "JUANMA" } });
    expect(res.status).toBe(200);
    expect(ProfileSchema.parse(await res.json()).username).toBe("juanma");
  });

  it.each(["ju", "yo", "juan ma", "juán"])(
    "responde 400 INVALID_REQUEST con %s",
    async (username) => {
      const { call, signUp } = setup();
      const { accessToken: token } = await signUp();
      const res = await call("PATCH", "/v1/perfil/yo", { token, body: { username } });
      expect(res.status).toBe(400);
      expect((await errorBody(res)).error.code).toBe("INVALID_REQUEST");
    },
  );

  it("rechaza desmarcar el onboarding", async () => {
    const { call, signUp } = setup();
    const { accessToken: token } = await signUp();
    const res = await call("PATCH", "/v1/perfil/yo", {
      token,
      body: { onboardingCompleted: false },
    });
    expect(res.status).toBe(400);
  });
});

describe("GET /v1/perfil/{username}", () => {
  it("devuelve la página del creador, sin planes y sin datos privados", async () => {
    const { call, signUp } = setup();
    const { accessToken: token } = await signUp("a@example.test", "Juanma");
    await call("PATCH", "/v1/perfil/yo", {
      token,
      body: { bio: "Hola", city: "Sevilla", preferences: { privacy: { publicProfile: true } } },
    });
    const res = await call("GET", "/v1/perfil/Juanma");
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(CreatorPageSchema.parse(body)).toMatchObject({
      username: "juanma",
      name: "Juanma",
      initial: "J",
      bio: "Hola",
      city: "Sevilla",
      counters: { plans: 0, travelers: 0 },
      rating: { average: null, count: 0 },
      verifiedTrips: null,
      places: { countries: 0, cities: 0 },
      plans: [],
      lists: [],
      hiddenByMe: false,
    });
    expect(JSON.stringify(body)).not.toContain("example.test");
  });

  it("responde 404 si el usuario no existe", async () => {
    const { call } = setup();
    const res = await call("GET", "/v1/perfil/nadie");
    expect(res.status).toBe(404);
    expect((await errorBody(res)).error.code).toBe("NOT_FOUND");
  });

  it("un perfil recién creado es privado por defecto (404) hasta que lo hace público", async () => {
    const { call, signUp } = setup();
    const { accessToken: token } = await signUp("a@example.test", "Juanma");
    expect((await call("GET", "/v1/perfil/juanma")).status).toBe(404);
    await call("PATCH", "/v1/perfil/yo", {
      token,
      body: { preferences: { privacy: { publicProfile: true } } },
    });
    expect((await call("GET", "/v1/perfil/juanma")).status).toBe(200);
  });

  it("responde 404 si el perfil es privado", async () => {
    const { call, signUp } = setup();
    const { accessToken: token } = await signUp("a@example.test", "Juanma");
    await call("PATCH", "/v1/perfil/yo", {
      token,
      body: { preferences: { privacy: { publicProfile: false } } },
    });
    expect((await call("GET", "/v1/perfil/juanma")).status).toBe(404);
  });

  it("responde 404 si el perfil está borrado", async () => {
    const { call, signUp, repo } = setup();
    await signUp("a@example.test", "Juanma");
    const profile = await repo.findByUsername("juanma");
    if (!profile) throw new Error("falta el perfil");
    repo.markDeleted(profile.id, new Date());
    expect((await call("GET", "/v1/perfil/juanma")).status).toBe(404);
  });

  it("no hace falta sesión y /yo no se confunde con un usuario", async () => {
    const { call } = setup();
    expect((await call("GET", "/v1/perfil/yo")).status).toBe(401);
  });
});
