import {
  AcceptedInvitationSchema,
  InvitationListSchema,
  InvitationPreviewSchema,
  InvitationSchema,
  TravelerSchema,
  TravelersSchema,
  TripSchema,
} from "@app/contracts";
import { describe, expect, it } from "vitest";
import { createApp } from "../../../app.js";
import { testConfig, testIdentidad } from "../../../test-support.js";
import type { AccountDeleted } from "../../identidad/index.js";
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
  const logged: Array<{ msg: string; fields?: Record<string, unknown> }> = [];
  const app = createApp({
    config: testConfig({ inviteBaseUrl: BASE_URL }),
    settings: new InMemorySettingsRepository("0.1.0"),
    errorReporter: { capture() {} },
    logger: {
      info() {},
      error(msg, fields) {
        logged.push({ msg, ...(fields ? { fields } : {}) });
      },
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
  return { ...identidad, app, call, person, logged, ana, tom, trip, base: `/v1/viajes/${trip.id}` };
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

describe("travelers routes", () => {
  /** Tomás entra con el enlace general como `traveler`. */
  async function withTom() {
    const ctx = await setup();
    const put = await ctx.call("PUT", `${ctx.base}/invitaciones/enlace`, ctx.ana.token, {
      role: "traveler",
    });
    const link = InvitationSchema.parse(await put.json());
    // Entra después que Ana: el orden de la lista es el de llegada.
    ctx.clock.now += 1000;
    await ctx.call("POST", `/v1/invitaciones/${tokenOf(link.url)}/aceptar`, ctx.tom.token);
    return { ...ctx, link };
  }

  it("lists the travelers; only the organizer sees the contact", async () => {
    const ctx = await withTom();
    ctx.clock.now += 1000;
    const added = await ctx.call("POST", `${ctx.base}/viajeros/sin-cuenta`, ctx.ana.token, {
      name: "Pepa",
      contact: "pepa@example.com",
    });
    expect(added.status).toBe(201);
    expect(TravelerSchema.parse(await added.json())).toMatchObject({
      name: "Pepa",
      role: "guest",
      isMe: false,
      contact: "pepa@example.com",
    });

    const mine = TravelersSchema.parse(
      await (await ctx.call("GET", `${ctx.base}/viajeros`, ctx.ana.token)).json(),
    );
    expect(mine.members.map((m) => [m.name, m.role, m.isMe, m.contact])).toEqual([
      ["Ana María", "organizer", true, null],
      ["Tomás", "traveler", false, null],
      ["Pepa", "guest", false, "pepa@example.com"],
    ]);
    const toms = TravelersSchema.parse(
      await (await ctx.call("GET", `${ctx.base}/viajeros`, ctx.tom.token)).json(),
    );
    expect(toms.members.map((m) => m.contact)).toEqual([null, null, null]);
    expect(toms.members.find((m) => m.isMe)?.name).toBe("Tomás");
  });

  it("lists the pending personal invitations", async () => {
    const ctx = await setup();
    await ctx.call("POST", `${ctx.base}/invitaciones`, ctx.ana.token, {
      inviteeName: "Eva",
      role: "viewer",
    });
    const list = TravelersSchema.parse(
      await (await ctx.call("GET", `${ctx.base}/viajeros`, ctx.ana.token)).json(),
    );
    expect(list.pending).toMatchObject([{ inviteeName: "Eva", role: "viewer" }]);
  });

  it("removes a guest, refuses removing a member with account and changes a role", async () => {
    const ctx = await withTom();
    const pepa = TravelerSchema.parse(
      await (
        await ctx.call("POST", `${ctx.base}/viajeros/sin-cuenta`, ctx.ana.token, { name: "Pepa" })
      ).json(),
    );
    const list = TravelersSchema.parse(
      await (await ctx.call("GET", `${ctx.base}/viajeros`, ctx.ana.token)).json(),
    );
    const tom = list.members.find((m) => m.name === "Tomás");
    const tomPath = `${ctx.base}/viajeros/${tom?.participantId ?? ""}`;

    const refused = await ctx.call("DELETE", tomPath, ctx.ana.token);
    expect(refused.status).toBe(403);
    expect(await errorCode(refused)).toBe("FORBIDDEN");
    const removed = await ctx.call(
      "DELETE",
      `${ctx.base}/viajeros/${pepa.participantId}`,
      ctx.ana.token,
    );
    expect(removed.status).toBe(204);

    const changed = await ctx.call("PATCH", tomPath, ctx.ana.token, { role: "viewer" });
    expect(changed.status).toBe(200);
    expect(TravelerSchema.parse(await changed.json())).toMatchObject({ role: "viewer" });
    const seen = TripSchema.parse(await (await ctx.call("GET", ctx.base, ctx.tom.token)).json());
    expect(seen.myRole).toBe("viewer");
    expect((await ctx.call("GET", `${ctx.base}/viajeros`)).status).toBe(401);
  });

  it("a traveler leaves and then gets 404 for the trip", async () => {
    const ctx = await withTom();
    const left = await ctx.call("POST", `${ctx.base}/salir`, ctx.tom.token, {});
    expect(left.status).toBe(204);
    expect((await ctx.call("GET", ctx.base, ctx.tom.token)).status).toBe(404);
  });

  it("the organizer must hand over the role first; then leaves", async () => {
    const ctx = await withTom();
    const refused = await ctx.call("POST", `${ctx.base}/salir`, ctx.ana.token, {});
    expect(refused.status).toBe(409);
    expect(await errorCode(refused)).toBe("ORGANIZER_MUST_TRANSFER");
    const list = TravelersSchema.parse(
      await (await ctx.call("GET", `${ctx.base}/viajeros`, ctx.ana.token)).json(),
    );
    const tom = list.members.find((m) => m.name === "Tomás");
    const left = await ctx.call("POST", `${ctx.base}/salir`, ctx.ana.token, {
      newOrganizerParticipantId: tom?.participantId,
    });
    expect(left.status).toBe(204);
    expect((await ctx.call("GET", ctx.base, ctx.ana.token)).status).toBe(404);
    const seen = TripSchema.parse(await (await ctx.call("GET", ctx.base, ctx.tom.token)).json());
    expect(seen.myRole).toBe("organizer");
  });

  it("a double tap on Salir answers without error and publishes MemberLeft once", async () => {
    const ctx = await withTom();
    const left: unknown[] = [];
    ctx.events.subscribe("grupo.MemberLeft", (e) => {
      left.push(e);
      return Promise.resolve();
    });
    const results = await Promise.all([
      ctx.call("POST", `${ctx.base}/salir`, ctx.tom.token, {}),
      ctx.call("POST", `${ctx.base}/salir`, ctx.tom.token, {}),
    ]);
    for (const res of results) expect([204, 404]).toContain(res.status);
    expect(left).toHaveLength(1);
  });

  it("the only account member cannot leave: 409 LAST_ACCOUNT_MEMBER", async () => {
    const ctx = await setup();
    await ctx.call("POST", `${ctx.base}/viajeros/sin-cuenta`, ctx.ana.token, { name: "Pepa" });
    const refused = await ctx.call("POST", `${ctx.base}/salir`, ctx.ana.token, {});
    expect(refused.status).toBe(409);
    expect(await errorCode(refused)).toBe("LAST_ACCOUNT_MEMBER");
  });
});

describe("grupo subscribers and export", () => {
  it("AccountDeleted hands over the trips it organized", async () => {
    const ctx = await setup();
    const put = await ctx.call("PUT", `${ctx.base}/invitaciones/enlace`, ctx.ana.token, {
      role: "viewer",
    });
    const link = InvitationSchema.parse(await put.json());
    await ctx.call("POST", `/v1/invitaciones/${tokenOf(link.url)}/aceptar`, ctx.tom.token);
    const event: AccountDeleted = {
      type: "identidad.AccountDeleted",
      occurredAt: new Date(ctx.clock.now),
      authId: "auth-ana",
      profileId: ctx.ana.profileId,
    };
    await ctx.events.publish(event);
    const seen = TripSchema.parse(await (await ctx.call("GET", ctx.base, ctx.tom.token)).json());
    expect(seen.myRole).toBe("organizer");
    // El enlace que creó Ana deja de valer.
    expect((await ctx.call("GET", `/v1/invitaciones/${tokenOf(link.url)}`)).status).toBe(410);
  });

  it("a failing AccountDeleted handler is logged without personal data and never rethrown", async () => {
    const ctx = await setup();
    ctx.groupRepository.listParticipationsOf = () => Promise.reject(new Error("caída"));
    const event: AccountDeleted = {
      type: "identidad.AccountDeleted",
      occurredAt: new Date(ctx.clock.now),
      authId: "auth-ana",
      profileId: ctx.ana.profileId,
    };
    await expect(ctx.events.publish(event)).resolves.toBeUndefined();
    expect(ctx.logged).toHaveLength(1);
    expect(JSON.stringify(ctx.logged)).not.toContain(ctx.ana.profileId);
    expect(JSON.stringify(ctx.logged)).not.toContain("Ana");
  });

  it("logs the error name of each trip that failed, without personal data", async () => {
    const ctx = await setup();
    ctx.groupRepository.deleteTripData = () => Promise.reject(new TypeError("caída"));
    const event: AccountDeleted = {
      type: "identidad.AccountDeleted",
      occurredAt: new Date(ctx.clock.now),
      authId: "auth-ana",
      profileId: ctx.ana.profileId,
    };
    await ctx.events.publish(event);
    expect(ctx.logged).toEqual([
      {
        msg: "grupo: AccountDeleted handler failed",
        fields: { name: "AccountDeletionFailed", failures: ["TypeError"] },
      },
    ]);
  });

  it("deleting a trip deletes its participants and invitations", async () => {
    const ctx = await setup();
    await ctx.call("PUT", `${ctx.base}/invitaciones/enlace`, ctx.ana.token, { role: "viewer" });
    await ctx.call("POST", `${ctx.base}/viajeros/sin-cuenta`, ctx.ana.token, { name: "Pepa" });
    expect((await ctx.call("DELETE", ctx.base, ctx.ana.token)).status).toBe(204);
    expect(await ctx.groupRepository.listActiveParticipants(ctx.trip.id)).toEqual([]);
    expect(
      await ctx.groupRepository.findParticipantByProfile(ctx.trip.id, ctx.ana.profileId),
    ).toBeNull();
    expect(await ctx.groupRepository.findCurrentLink(ctx.trip.id)).toBeNull();
  });

  it("a failing TripDeleted handler still answers 204 and is logged", async () => {
    const ctx = await setup();
    ctx.groupRepository.deleteTripData = () => Promise.reject(new Error("caída"));
    expect((await ctx.call("DELETE", ctx.base, ctx.ana.token)).status).toBe(204);
    expect(ctx.logged).toHaveLength(1);
    expect(JSON.stringify(ctx.logged)).not.toContain(ctx.ana.profileId);
  });

  it("GET /v1/perfil/yo/datos has a grupo section without any token", async () => {
    const ctx = await setup();
    const put = await ctx.call("PUT", `${ctx.base}/invitaciones/enlace`, ctx.ana.token, {
      role: "viewer",
    });
    const link = InvitationSchema.parse(await put.json());
    await ctx.call("POST", `${ctx.base}/invitaciones`, ctx.ana.token, {
      inviteeName: "Eva",
      role: "traveler",
    });
    const data = await (
      await ctx.call("GET", "/v1/perfil/yo/datos", ctx.ana.token)
    ).json<{ grupo: { participations: unknown[]; invitations: unknown[] } }>();
    expect(data.grupo.participations).toEqual([
      {
        tripId: ctx.trip.id,
        role: "organizer",
        displayName: "Ana María",
        joinedAt: new Date(ctx.clock.now).toISOString(),
        leftAt: null,
      },
    ]);
    expect(data.grupo.invitations).toHaveLength(2);
    expect(data.grupo.invitations).toContainEqual({
      tripId: ctx.trip.id,
      kind: "personal",
      role: "traveler",
      inviteeName: "Eva",
      createdAt: new Date(ctx.clock.now).toISOString(),
      expiresAt: new Date(ctx.clock.now + 7 * DAY).toISOString(),
    });
    const raw = JSON.stringify(data.grupo);
    expect(raw).not.toContain("token");
    expect(raw).not.toContain(tokenOf(link.url));
  });
});

describe("claim a guest routes", () => {
  async function withGuest() {
    const ctx = await setup();
    const added = await ctx.call("POST", `${ctx.base}/viajeros/sin-cuenta`, ctx.ana.token, {
      name: "Pepa",
    });
    const guest = TravelerSchema.parse(await added.json());
    const put = await ctx.call("PUT", `${ctx.base}/invitaciones/enlace`, ctx.ana.token, {
      role: "spender",
    });
    const token = tokenOf(InvitationSchema.parse(await put.json()).url);
    return { ...ctx, guest, token };
  }

  it("accepting with no body and no Content-Type still answers 200 (old clients)", async () => {
    const ctx = await withGuest();
    const res = await ctx.app.request(`/v1/invitaciones/${ctx.token}/aceptar`, {
      method: "POST",
      headers: { authorization: `Bearer ${ctx.tom.token}` },
    });
    expect(res.status).toBe(200);
    expect(AcceptedInvitationSchema.parse(await res.json())).toEqual({ tripId: ctx.trip.id });
    const list = TravelersSchema.parse(
      await (await ctx.call("GET", `${ctx.base}/viajeros`, ctx.ana.token)).json(),
    );
    expect(list.members.find((m) => m.participantId === ctx.guest.participantId)?.role).toBe(
      "guest",
    );
  });

  it("lists the claimable guests, claims one with a body and the organizer undoes it", async () => {
    const ctx = await withGuest();
    const claimable = await ctx.call(
      "GET",
      `/v1/invitaciones/${ctx.token}/sin-cuenta`,
      ctx.tom.token,
    );
    expect(claimable.status).toBe(200);
    expect(await claimable.json()).toEqual({
      guests: [{ id: ctx.guest.participantId, displayName: "Pepa" }],
    });
    expect((await ctx.call("GET", `/v1/invitaciones/${ctx.token}/sin-cuenta`)).status).toBe(401);

    const accepted = await ctx.call(
      "POST",
      `/v1/invitaciones/${ctx.token}/aceptar`,
      ctx.tom.token,
      {
        claimGuestId: ctx.guest.participantId,
      },
    );
    expect(accepted.status).toBe(200);
    const list = TravelersSchema.parse(
      await (await ctx.call("GET", `${ctx.base}/viajeros`, ctx.ana.token)).json(),
    );
    expect(list.members.find((m) => m.participantId === ctx.guest.participantId)).toMatchObject({
      name: "Tomás",
      role: "spender",
      claimedFromName: "Pepa",
    });
    const seen = await ctx.call("GET", ctx.base, ctx.tom.token);
    expect(TripSchema.parse(await seen.json()).myRole).toBe("spender");

    const undone = await ctx.call(
      "POST",
      `${ctx.base}/viajeros/${ctx.guest.participantId}/deshacer-union`,
      ctx.ana.token,
    );
    expect(undone.status).toBe(200);
    expect(TravelerSchema.parse(await undone.json())).toMatchObject({
      participantId: ctx.guest.participantId,
      name: "Pepa",
      role: "guest",
      claimedFromName: null,
    });
    const again = await ctx.call(
      "POST",
      `${ctx.base}/viajeros/${ctx.guest.participantId}/deshacer-union`,
      ctx.ana.token,
    );
    expect(again.status).toBe(404);
  });

  it("a claimGuestId that is not a uuid is a 400 and a taken sheet is a 404", async () => {
    const ctx = await withGuest();
    const bad = await ctx.call("POST", `/v1/invitaciones/${ctx.token}/aceptar`, ctx.tom.token, {
      claimGuestId: "nope",
    });
    expect(bad.status).toBe(400);
    const missing = await ctx.call("POST", `/v1/invitaciones/${ctx.token}/aceptar`, ctx.tom.token, {
      claimGuestId: "00000000-0000-7000-8000-0000000000ff",
    });
    expect(missing.status).toBe(404);
  });

  it("undo is organizer-only: a traveler gets 403", async () => {
    const ctx = await withGuest();
    await ctx.call("POST", `/v1/invitaciones/${ctx.token}/aceptar`, ctx.tom.token, {
      claimGuestId: ctx.guest.participantId,
    });
    const res = await ctx.call(
      "POST",
      `${ctx.base}/viajeros/${ctx.guest.participantId}/deshacer-union`,
      ctx.tom.token,
    );
    expect(res.status).toBe(403);
    expect(await errorCode(res)).toBe("FORBIDDEN");
  });
});
