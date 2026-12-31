import { describe, expect, it } from "vitest";
import {
  ApprovePlanInputSchema,
  BadgeEvidenceSchema,
  MyPlanSchema,
  PLAN_STATUSES,
  PlanListQuerySchema,
  PlanSummarySchema,
  ReviewPlanSchema,
  approvePlanRoute,
  DraftSchema,
  DraftUpdateSchema,
  ERROR_CODES,
  DraftSelectionSchema,
  PLAN_CATEGORIES,
  PLAN_PACES,
  PlanSchema,
  PlanStopSchema,
  TravelToNextSchema,
  RejectInputSchema,
  UsePlanInputSchema,
  addStopToMyDayRoute,
  createPlanRoute,
  getPlanMediaRoute,
  getPlanRoute,
  listPlansRoute,
  submitPlanRoute,
  usePlanRoute,
} from "./index.js";

const id = "8f14e45f-ceea-4e67-a1b4-0d7b7f0c3a11";
const stop = {
  id,
  time: "09:30",
  durationMinutes: 60,
  name: "Plaza Mayor",
  kind: "barrio",
  neighborhood: "Centro",
  lat: 40.4,
  lng: -3.7,
  priceLevel: "gratis",
  isHiddenGem: false,
  whatToDo: "Pasear",
  tip: null,
  travelToNext: null,
  originStopId: id,
};

describe("planes", () => {
  it("uses the enums of plan.schema.json", () => {
    expect(PLAN_CATEGORIES).toContain("a-pie");
    expect(PLAN_PACES).toEqual(["tranquilo", "medio", "intenso"]);
  });
  it("has an error code for every plan rule the API can break", () => {
    for (const code of [
      "PLAN_DOES_NOT_FIT",
      "PLAN_MEDIA_MISSING",
      "PLAN_ALREADY_EXISTS",
      "PLAN_NOT_SUBMITTABLE",
      "PLAN_ORIGINAL_BLURRED",
      "PRECONDITION_FAILED",
    ]) {
      expect(ERROR_CODES).toContain(code);
    }
  });
  it("public stops carry the id of the stop they come from across versions", () => {
    expect(PlanStopSchema.safeParse({ ...stop, originStopId: undefined }).success).toBe(false);
    expect(PlanStopSchema.parse(stop).originStopId).toBe(id);
  });
  it("a draft says which trip photo each plan copy comes from, and saving ignores it", () => {
    expect(Object.keys(DraftSchema.shape)).toContain("tripCopies");
    expect(Object.keys(DraftUpdateSchema.shape)).not.toContain("tripCopies");
  });
  it("a selected item keeps whether its «Solo tú» was confirmed", () => {
    const item = {
      stopId: id,
      source: { kind: "trip", mediaId: id },
      position: 0,
      people: "none",
      privateConfirmed: true,
    };
    expect(DraftSelectionSchema.parse(item).privateConfirmed).toBe(true);
  });
  it("a draft carries updatedAt only in responses, and the touched flags both ways", () => {
    expect(Object.keys(DraftSchema.shape)).toContain("updatedAt");
    expect(Object.keys(DraftUpdateSchema.shape)).not.toContain("updatedAt");
    expect(Object.keys(DraftUpdateSchema.shape)).toEqual(
      expect.arrayContaining(["summaryTouched", "categoriesTouched"]),
    );
  });
  it("rejects a price level outside the four", () => {
    expect(PlanStopSchema.safeParse(stop).success).toBe(true);
    expect(PlanStopSchema.safeParse({ ...stop, priceLevel: "€€€€" }).success).toBe(false);
  });
  it("public stops and plans carry no sources", () => {
    expect(PlanStopSchema.shape).not.toHaveProperty("sources");
    expect(Object.keys(PlanSchema.shape)).not.toContain("sources");
  });
  it("UsePlanInput needs trip", () => {
    expect(UsePlanInputSchema.safeParse({ startDay: 1 }).success).toBe(false);
    expect(UsePlanInputSchema.safeParse({ trip: { tripId: id }, startDay: 1 }).success).toBe(true);
    expect(
      UsePlanInputSchema.safeParse({ trip: { arrivalDate: "2026-10-14" }, startDay: 1 }).success,
    ).toBe(true);
    expect(UsePlanInputSchema.safeParse({ trip: { tripId: id }, startDay: 0 }).success).toBe(false);
  });
  it("RejectInput needs a reason and caps the note", () => {
    expect(RejectInputSchema.safeParse({ reasons: [], note: null }).success).toBe(false);
    const reasons = [{ reason: "other" }];
    expect(RejectInputSchema.safeParse({ reasons, note: null }).success).toBe(true);
    expect(RejectInputSchema.safeParse({ reasons, note: "x".repeat(501) }).success).toBe(false);
  });
  it("DraftSelection.people takes only three values", () => {
    const base = { stopId: id, source: { kind: "trip", mediaId: id }, position: 0 };
    for (const people of ["none", "blurred", "permission"]) {
      expect(DraftSelectionSchema.safeParse({ ...base, people }).success).toBe(true);
    }
    expect(DraftSelectionSchema.safeParse({ ...base, people: "faces" }).success).toBe(false);
  });
  it("public routes declare no security; session routes do", () => {
    for (const route of [listPlansRoute, getPlanRoute, getPlanMediaRoute]) {
      expect(route).not.toHaveProperty("security");
    }
    expect(usePlanRoute.security).toEqual([{ bearerAuth: [] }]);
  });
  it("routes document their errors", () => {
    expect(Object.keys(createPlanRoute.responses)).toEqual(
      expect.arrayContaining(["201", "404", "409"]),
    );
    expect(Object.keys(submitPlanRoute.responses)).toEqual(
      expect.arrayContaining(["200", "404", "409", "422"]),
    );
    expect(Object.keys(usePlanRoute.responses)).toEqual(expect.arrayContaining(["201", "422"]));
    expect(Object.keys(getPlanRoute.responses)).toContain("404");
    expect(Object.keys(addStopToMyDayRoute.responses)).toContain("201");
  });
});

describe("fase 6c: nota del tramo", () => {
  it("sin `note` queda en null, se recorta y admite como mucho 200 caracteres", () => {
    const travel = { mode: "a pie", minutes: 5 };
    expect(TravelToNextSchema.parse(travel)).toEqual({ ...travel, note: null });
    expect(TravelToNextSchema.parse({ ...travel, note: "  Bus 205 " }).note).toBe("Bus 205");
    expect(TravelToNextSchema.safeParse({ ...travel, note: "x".repeat(200) }).success).toBe(true);
    expect(TravelToNextSchema.safeParse({ ...travel, note: "x".repeat(201) }).success).toBe(false);
  });
  it("una nota vacía se guarda como null", () => {
    const travel = { mode: "a pie", minutes: 5 };
    expect(TravelToNextSchema.parse({ ...travel, note: "" }).note).toBeNull();
    expect(TravelToNextSchema.parse({ ...travel, note: "   " }).note).toBeNull();
  });
});

describe("fase 6b: insignia, retirada, nota y búsqueda", () => {
  const card = {
    id,
    title: "Lisboa",
    city: "Lisboa",
    country: "PT",
    days: 1,
    stops: 1,
    categories: ["cultura"],
    author: {
      kind: "profile",
      name: "Ana",
      profileLink: { username: null, profileId: id },
    },
    uses: 0,
    cover: null,
    featured: false,
    verified: true,
    rating: { average: 4.75, count: 4 },
  };

  it("la tarjeta lleva la insignia, la nota y el enlace al autor", () => {
    expect(PlanSummarySchema.parse(card)).toMatchObject({ verified: true, rating: { count: 4 } });
    for (const missing of ["verified", "rating"]) {
      expect(PlanSummarySchema.safeParse({ ...card, [missing]: undefined }).success).toBe(false);
    }
    const appCard = { ...card, author: { kind: "app", name: "TravelTrovel", profileLink: null } };
    expect(PlanSummarySchema.parse(appCard).author.profileLink).toBeNull();
    expect(
      PlanSummarySchema.safeParse({ ...card, rating: { average: null, count: 0 } }).success,
    ).toBe(true);
  });

  it("un plan puede estar retirado, y Mis planes dice por qué", () => {
    expect(PLAN_STATUSES).toContain("removed");
    expect(MyPlanSchema.shape.removal.parse(null)).toBeNull();
    expect(
      MyPlanSchema.shape.removal.parse({ reason: "offensive", at: "2026-12-30T10:00:00.000Z" }),
    ).toEqual({ reason: "offensive", at: "2026-12-30T10:00:00.000Z" });
  });

  it("el borrador dice si pide la insignia, en la respuesta y al guardar", () => {
    expect(DraftSchema.shape).toHaveProperty("badgeRequested");
    expect(DraftUpdateSchema.shape).toHaveProperty("badgeRequested");
  });

  it("la revisión lleva la insignia con sus pruebas", () => {
    const badge = {
      requested: true,
      current: false,
      evidence: {
        stops: [{ stopId: id, name: "Plaza", tripPhotos: 3, datedInTrip: 2, placedByGps: 1 }],
        days: [{ dayNumber: 1, plannedMinutes: 300, availableMinutes: 960 }],
        summary: { stopsWithEvidence: 1, totalStops: 1 },
      },
    };
    expect(ReviewPlanSchema.shape.badge.parse(badge)).toEqual(badge);
    expect(BadgeEvidenceSchema.safeParse({ ...badge.evidence, summary: {} }).success).toBe(false);
  });

  it("aprobar acepta la decisión de la insignia, y el cuerpo es opcional", () => {
    expect(ApprovePlanInputSchema.parse({})).toEqual({});
    expect(
      ApprovePlanInputSchema.parse({ badge: { grant: false, reason: "Faltan fotos con fecha" } }),
    ).toEqual({ badge: { grant: false, reason: "Faltan fotos con fecha" } });
    expect(ApprovePlanInputSchema.safeParse({ badge: { grant: "sí" } }).success).toBe(false);
    expect(approvePlanRoute.request.body.required).toBe(false);
  });

  it("la lista acepta el orden «Mejor valorados» y los filtros de insignia y nota", () => {
    expect(
      PlanListQuerySchema.parse({ order: "best_rated", verified: "true", minRating: "4.5" }),
    ).toMatchObject({ order: "best_rated", verified: true, minRating: 4.5 });
    expect(PlanListQuerySchema.parse({}).order).toBeUndefined();
    expect(PlanListQuerySchema.safeParse({ order: "price" }).success).toBe(false);
    expect(PlanListQuerySchema.safeParse({ minRating: "6" }).success).toBe(false);
  });

  it("una foto bloqueada por moderación tiene su código", () => {
    expect(ERROR_CODES).toContain("PLAN_MEDIA_BLOCKED");
  });
});
