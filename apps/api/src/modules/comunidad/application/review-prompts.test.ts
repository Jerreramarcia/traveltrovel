import type { DomainEvent } from "@app/shared";
import { describe, expect, it } from "vitest";
import { createEventBus } from "../../../platform/events.js";
import type { Review, ReviewPromptDue } from "../domain/review.js";
import {
  ANA,
  HIDDEN_PLAN,
  LEO,
  PLAN,
  setupComunidad,
  TOM,
  TRIP,
  TRIP_2,
  ZOE,
} from "../testing/setup.js";
import {
  REVIEW_PROMPT_WINDOW_DAYS,
  sendReviewPrompts,
  type EndedPlanTrip,
  type EndedPlanTrips,
} from "./review-prompts.js";

/** Los viajes con plan que terminan entre `from` y `until`, como el puerto de `app.ts`. */
class FakeEndedTrips implements EndedPlanTrips {
  readonly calls: { from: string; until: string }[] = [];
  constructor(readonly trips: EndedPlanTrip[]) {}
  since(from: string, until: string): Promise<EndedPlanTrip[]> {
    this.calls.push({ from, until });
    return Promise.resolve(
      structuredClone(this.trips.filter((t) => t.endDate >= from && t.endDate <= until)),
    );
  }
}

/** Un viaje a Tokio del 14 al 17 de octubre de 2027 que usó `PLAN`, con Ana, Tom y Zoe. */
const tokyo = (overrides: Partial<EndedPlanTrip> = {}): EndedPlanTrip => ({
  tripId: TRIP,
  planId: PLAN,
  startDate: "2027-10-14",
  endDate: "2027-10-17",
  timeZone: "Asia/Tokyo",
  members: [
    { profileId: ANA, role: "organizer", leftAt: null },
    { profileId: TOM, role: "traveler", leftAt: null },
  ],
  ...overrides,
});

/** `PLAN` es de Zoe y se ve; `HIDDEN_PLAN`, no (los datos de `setupComunidad`). */
function setup(trips: EndedPlanTrip[]) {
  const { repo, plans } = setupComunidad();
  const events = createEventBus();
  const due: ReviewPromptDue[] = [];
  events.subscribe<ReviewPromptDue>("comunidad.ReviewPromptDue", (e) => {
    due.push(e);
    return Promise.resolve();
  });
  const endedTrips = new FakeEndedTrips(trips);
  const deps = { endedTrips, plans, repo, events };
  const run = (iso: string) => sendReviewPrompts(deps, new Date(iso));
  return { repo, plans, events, due, endedTrips, run };
}

const review = (authorProfileId: string): Review => ({
  id: "50000000-0000-4000-8000-000000000001",
  planId: PLAN,
  authorProfileId,
  tripId: TRIP,
  tripStartDate: "2027-10-14",
  tripEndDate: "2027-10-17",
  tripTimeZone: "Asia/Tokyo",
  planVersion: 2,
  stars: 5,
  tags: [],
  text: null,
  status: "visible",
  deletedByAuthor: false,
  createdAt: new Date("2027-10-17T10:00:00Z"),
  editedAt: null,
});

describe("sendReviewPrompts («¿Qué tal fue?»)", () => {
  it("a trip to Tokyo that ends on the 17th is asked at 00:10 of the 18th in Tokyo, not at 23:50 of the 17th", async () => {
    const { run, due } = setup([tokyo()]);
    // 23:50 del 17 en Tokio (UTC+9) = 14:50 UTC del 17.
    expect(await run("2027-10-17T14:50:00Z")).toBe(0);
    expect(due).toEqual([]);
    // 00:10 del 18 en Tokio = 15:10 UTC del 17: en Madrid aún es el 17.
    expect(await run("2027-10-17T15:10:00Z")).toBe(2);
    expect(due).toEqual([
      expect.objectContaining({
        type: "comunidad.ReviewPromptDue",
        profileId: ANA,
        planId: PLAN,
        planTitle: "Kioto en 3 días",
        tripId: TRIP,
      }),
      expect.objectContaining({ profileId: TOM, planId: PLAN, tripId: TRIP }),
    ]);
  });

  it("a second run does not repeat it", async () => {
    const { run, due, repo } = setup([tokyo()]);
    expect(await run("2027-10-18T03:00:00Z")).toBe(2);
    expect(await run("2027-10-18T04:00:00Z")).toBe(0);
    expect(await run("2027-10-20T04:00:00Z")).toBe(0);
    expect(due).toHaveLength(2);
    expect((await repo.listPrompted(TRIP, PLAN)).sort()).toEqual([ANA, TOM].sort());
  });

  it("who already reviewed the plan, also if they deleted it, is not asked", async () => {
    const { run, due, repo } = setup([tokyo()]);
    await repo.insert(review(ANA));
    // Tom la escribió y la borró: queda en el registro de creadas.
    await repo.logCreation(TOM, PLAN, new Date("2027-10-17T10:00:00Z"));
    expect(await run("2027-10-18T03:00:00Z")).toBe(0);
    expect(due).toEqual([]);
  });

  it("a trip that ended 8 days ago is not asked; one that ended 7 days ago is", async () => {
    const { run, due } = setup([
      tokyo({ tripId: TRIP, endDate: "2027-10-10", startDate: "2027-10-07" }),
      tokyo({ tripId: TRIP_2, endDate: "2027-10-11", startDate: "2027-10-08" }),
    ]);
    // 12:00 del 18 en Tokio: el 10 fue hace 8 días y el 11, hace 7.
    expect(await run("2027-10-18T03:00:00Z")).toBe(2);
    expect(due.map((e) => e.tripId)).toEqual([TRIP_2, TRIP_2]);
    expect(REVIEW_PROMPT_WINDOW_DAYS).toBe(7);
  });

  it("asks the port with a range that covers every time zone", async () => {
    const { run, endedTrips } = setup([]);
    await run("2027-10-18T03:00:00Z");
    expect(endedTrips.calls).toEqual([{ from: "2027-10-10", until: "2027-10-18" }]);
  });

  it("only who may review is asked: no viewer, no guest, no author, no one who left before it started", async () => {
    const { run, due } = setup([
      tokyo({
        members: [
          { profileId: ANA, role: "viewer", leftAt: null },
          { profileId: LEO, role: "guest", leftAt: null },
          { profileId: ZOE, role: "traveler", leftAt: null },
          // Salió el 13 en Tokio, antes del inicio.
          { profileId: TOM, role: "traveler", leftAt: "2027-10-13T05:00:00.000Z" },
        ],
      }),
    ]);
    expect(await run("2027-10-18T03:00:00Z")).toBe(0);
    expect(due).toEqual([]);
  });

  it("a plan that no longer shows publicly is not asked about", async () => {
    const { run, due } = setup([tokyo({ planId: HIDDEN_PLAN })]);
    expect(await run("2027-10-18T03:00:00Z")).toBe(0);
    expect(due).toEqual([]);
  });

  it("claims each prompt once: two runs at the same time send it once", async () => {
    const { run, due } = setup([tokyo()]);
    const [a, b] = await Promise.all([run("2027-10-18T03:00:00Z"), run("2027-10-18T03:00:00Z")]);
    expect(a + b).toBe(2);
    expect(due).toHaveLength(2);
    const seen = new Set((due as DomainEvent[]).map((e) => JSON.stringify(e)));
    expect(seen.size).toBe(2);
  });
});
