import {
  AcceptedInvitationSchema,
  InvitationListSchema,
  InvitationPreviewSchema,
  InvitationSchema,
  TripSchema,
} from "@app/contracts";
import { describe, expect, it } from "vitest";
import { createApp } from "../../../app.js";
import { testConfig, testIdentidad } from "../../../test-support.js";
import { InMemorySettingsRepository } from "../../sistema/index.js";
import { GRUPO_RATE_POLICIES } from "./routes.js";

const PASSWORD = "clave-segura-1";
const DOCS = ["terminos-uso@2026-12-19", "privacidad@2026-12-19", "mayoria-edad@2026-12-19"];
const BASE_URL = "https://web.example.test";
const DAY = 24 * 60 * 60 * 1000;
const TRIP = {
  name: "Japón <script>",
  destination: {
    name: "Kioto",
    address: "Japón",
    lat: 35.0116,
    lng: 135.7681,
    source: "search",
    ref: null,
  },
  startDate: "2026-10-14",
  endDate: "2026-10-17",
};

async function setup() {
  const identidad = testIdentidad();
  identidad.clock.now = Date.parse("2026-09-01T10:00:00Z");
  const app = createApp({
    config: testConfig({ inviteBaseUrl: BASE_URL }),
    settings: new InMemorySettingsRepository("0.1.0"),
    errorReporter: { capture() {} },
    logger: { info() {}, error() {} },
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
    timeZones: identidad.timeZones,
    now: () => identidad.clock.now,
  });

  const call = async (
    method: string,
    path: string,
    token?: string,
    body?: unknown,
    ip = "203.0.113.7",
  ) =>
    await app.request(path, {
      method,
      headers: {
        "cf-connecting-ip": ip,
        ...(body === undefined ? {} : { "content-type": "application/json" }),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });

  /** Una persona con perfil: devuelve su token y su id de perfil. */
  async function person(email: string, name: string) {
    await call("POST", "/v1/identidad/registro", undefined, {
      name,
      email,
      password: PASSWORD,
      acceptedDocuments: DOCS,
    });
    await call("POST", "/v1/identidad/verificar", undefined, {
      email,
      code: identidad.auth.readCode(email),
    });
    const session = await identidad.auth.signIn(email, PASSWORD);
    if (!session.ok) throw new Error("signIn falló");
    const me = await call("GET", "/v1/perfil/yo", session.value.accessToken);
    const profile = await me.json<{ id: string }>();
    return { token: session.value.accessToken, profileId: profile.id };
  }

  const ana = await person("ana@example.test", "Ana María");
  const tom = await person("tom@example.test", "Tomás");
  const created = await call("POST", "/v1/viajes", ana.token, TRIP);
  const trip = TripSchema.parse(await created.json());
  return { ...identidad, app, call, person, ana, tom, trip, base: `/v1/viajes/${trip.id}` };
}

const errorCode = async (res: Response) =>
  (await res.json<{ error: { code: string } }>()).error.code;
const tokenOf = (url: string) => url.slice(url.lastIndexOf("/") + 1);

describe("grupo routes", () => {
  it("the organizer creates the link, with its public URL, and a person joins with it", async () => {
    const ctx = await setup();
    const put = await ctx.call("PUT", `${ctx.base}/invitaciones/enlace`, ctx.ana.token, {
      role: "traveler",
    });
    expect(put.status).toBe(200);
    const link = InvitationSchema.parse(await put.json());
    expect(link.url).toMatch(new RegExp(`^${BASE_URL}/i/[A-Za-z0-9_-]{22}$`));
    expect(link).toMatchObject({ kind: "link", role: "traveler", inviteeName: null });

    const token = tokenOf(link.url);
    const preview = await ctx.call("GET", `/v1/invitaciones/${token}`);
    expect(preview.status).toBe(200);
    expect(InvitationPreviewSchema.parse(await preview.json())).toEqual({
      kind: "link",
      role: "traveler",
      trip: { name: "Japón <script>", startDate: "2026-10-14", endDate: "2026-10-17" },
      inviterFirstName: "Ana",
      memberCount: 1,
    });

    const accepted = await ctx.call("POST", `/v1/invitaciones/${token}/aceptar`, ctx.tom.token);
    expect(accepted.status).toBe(200);
    expect(AcceptedInvitationSchema.parse(await accepted.json())).toEqual({ tripId: ctx.trip.id });
    const seen = await ctx.call("GET", ctx.base, ctx.tom.token);
    expect(seen.status).toBe(200);
    expect(TripSchema.parse(await seen.json()).myRole).toBe("traveler");
  });

  it("GET /v1/invitaciones/{token} answers without Authorization; 404, 410 and 400 too", async () => {
    const ctx = await setup();
    const res = await ctx.call("POST", `${ctx.base}/invitaciones`, ctx.ana.token, {
      inviteeName: "Luis",
      role: "viewer",
    });
    expect(res.status).toBe(201);
    const inv = InvitationSchema.parse(await res.json());
    expect(inv).toMatchObject({ kind: "personal", inviteeName: "Luis" });
    expect((await ctx.call("GET", `/v1/invitaciones/${tokenOf(inv.url)}`)).status).toBe(200);

    const invented = await ctx.call("GET", `/v1/invitaciones/${"A".repeat(22)}`);
    expect(invented.status).toBe(404);
    expect(await errorCode(invented)).toBe("NOT_FOUND");

    expect((await ctx.call("GET", "/v1/invitaciones/corto")).status).toBe(400);

    ctx.clock.now += 7 * DAY;
    const gone = await ctx.call("GET", `/v1/invitaciones/${tokenOf(inv.url)}`);
    expect(gone.status).toBe(410);
    const text = await gone.text();
    expect(text).toContain("INVITATION_EXPIRED");
    expect(text).not.toContain("Japón");
  });

  it("over invitationPreviewPerIp the preview gets 429; other IPs are not affected", async () => {
    const ctx = await setup();
    const { limit } = GRUPO_RATE_POLICIES.invitationPreviewPerIp;
    const path = `/v1/invitaciones/${"A".repeat(22)}`;
    for (let i = 0; i < limit; i++) {
      expect((await ctx.call("GET", path, undefined, undefined, "198.51.100.1")).status).toBe(404);
    }
    const limited = await ctx.call("GET", path, undefined, undefined, "198.51.100.1");
    expect(limited.status).toBe(429);
    expect(await errorCode(limited)).toBe("RATE_LIMITED");
    expect((await ctx.call("GET", path, undefined, undefined, "198.51.100.2")).status).toBe(404);
  });

  it("accepting needs a session; declining does not", async () => {
    const ctx = await setup();
    const res = await ctx.call("POST", `${ctx.base}/invitaciones`, ctx.ana.token, {
      inviteeName: "Luis",
      role: "viewer",
    });
    const token = tokenOf(InvitationSchema.parse(await res.json()).url);
    expect((await ctx.call("POST", `/v1/invitaciones/${token}/aceptar`)).status).toBe(401);
    expect((await ctx.call("POST", `/v1/invitaciones/${token}/rechazar`)).status).toBe(204);
    const again = await ctx.call("POST", `/v1/invitaciones/${token}/aceptar`, ctx.tom.token);
    expect(again.status).toBe(410);
  });

  it("over invitationAcceptPerProfile accepting gets 429", async () => {
    const ctx = await setup();
    const { limit } = GRUPO_RATE_POLICIES.invitationAcceptPerProfile;
    const path = `/v1/invitaciones/${"A".repeat(22)}/aceptar`;
    for (let i = 0; i < limit; i++) {
      expect((await ctx.call("POST", path, ctx.tom.token)).status).toBe(404);
    }
    expect((await ctx.call("POST", path, ctx.tom.token)).status).toBe(429);
  });

  it("lists, regenerates and cancels; only the organizer manages invitations", async () => {
    const ctx = await setup();
    const link = InvitationSchema.parse(
      await (
        await ctx.call("PUT", `${ctx.base}/invitaciones/enlace`, ctx.ana.token, { role: "viewer" })
      ).json(),
    );
    const personal = InvitationSchema.parse(
      await (
        await ctx.call("POST", `${ctx.base}/invitaciones`, ctx.ana.token, {
          inviteeName: "Luis",
          role: "traveler",
        })
      ).json(),
    );
    const list = InvitationListSchema.parse(
      await (await ctx.call("GET", `${ctx.base}/invitaciones`, ctx.ana.token)).json(),
    );
    expect(list.link?.id).toBe(link.id);
    expect(list.pending.map((i) => i.id)).toEqual([personal.id]);

    const regenerated = await ctx.call(
      "POST",
      `${ctx.base}/invitaciones/enlace/regenerar`,
      ctx.ana.token,
    );
    expect(regenerated.status).toBe(200);
    const fresh = InvitationSchema.parse(await regenerated.json());
    expect(fresh.url).not.toBe(link.url);
    expect((await ctx.call("GET", `/v1/invitaciones/${tokenOf(link.url)}`)).status).toBe(410);

    const cancelled = await ctx.call(
      "DELETE",
      `${ctx.base}/invitaciones/${personal.id}`,
      ctx.ana.token,
    );
    expect(cancelled.status).toBe(204);
    expect((await ctx.call("GET", `/v1/invitaciones/${tokenOf(personal.url)}`)).status).toBe(410);

    // Tomás entra como viajero: puede leer el viaje, pero no invitar.
    await ctx.call("POST", `/v1/invitaciones/${tokenOf(fresh.url)}/aceptar`, ctx.tom.token);
    const denied = await ctx.call("PUT", `${ctx.base}/invitaciones/enlace`, ctx.tom.token, {
      role: "traveler",
    });
    expect(denied.status).toBe(403);
    expect((await ctx.call("GET", `${ctx.base}/invitaciones`, ctx.tom.token)).status).toBe(403);
    const stranger = await ctx.person("eva@example.test", "Eva");
    expect((await ctx.call("GET", `${ctx.base}/invitaciones`, stranger.token)).status).toBe(404);
    expect((await ctx.call("GET", `${ctx.base}/invitaciones`)).status).toBe(401);
  });

  it("over invitationCreatePerProfile creating gets 429", async () => {
    const ctx = await setup();
    const { limit } = GRUPO_RATE_POLICIES.invitationCreatePerProfile;
    for (let i = 0; i < limit; i++) {
      const res = await ctx.call("POST", `${ctx.base}/invitaciones`, ctx.ana.token, {
        inviteeName: `Persona ${String(i)}`,
        role: "viewer",
      });
      expect(res.status).toBe(201);
    }
    const limited = await ctx.call("PUT", `${ctx.base}/invitaciones/enlace`, ctx.ana.token, {
      role: "viewer",
    });
    expect(limited.status).toBe(429);
  });
});
