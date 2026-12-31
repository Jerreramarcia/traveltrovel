import { describe, expect, it } from "vitest";
import {
  ANA,
  HIDDEN_PLAN,
  LEO,
  PLAN,
  STOP,
  TOM,
  TRIP,
  ZOE,
  setupModeracion,
  tokyoTrip,
} from "../testing/setup.js";
import { createReview } from "./review-use-cases.js";
import { STOP_NOTICES_PER_DAY, createStopNotice } from "./stop-notice-use-cases.js";

const code = (p: Promise<unknown>) =>
  p.then(
    () => "ok",
    (e: unknown) => {
      const { code, status } = e as { code?: string; status?: number };
      return `${code ?? "?"}:${String(status)}`;
    },
  );
const UNKNOWN = "80000000-0000-4000-8000-0000000000ff";

describe("avisar de un cambio", () => {
  it("someone who did not use the plan, its author or a trip that has not started gets a 403", async () => {
    const { deps, eligibility } = setupModeracion();
    const input = { kind: "hours" } as const;
    expect(await code(createStopNotice(deps, LEO, PLAN, STOP, input))).toBe("FORBIDDEN:403");
    expect(await code(createStopNotice(deps, ZOE, PLAN, STOP, input))).toBe("FORBIDDEN:403");
    eligibility.set(LEO, PLAN, [tokyoTrip({ startDate: "2027-11-01", endDate: "2027-11-03" })]);
    expect(await code(createStopNotice(deps, LEO, PLAN, STOP, input))).toBe("FORBIDDEN:403");
    eligibility.set(LEO, PLAN, [tokyoTrip({ role: "viewer" })]);
    expect(await code(createStopNotice(deps, LEO, PLAN, STOP, input))).toBe("FORBIDDEN:403");
  });

  it("someone who used it sends it, also after reviewing, and the creator is told", async () => {
    const { deps, reviewDeps, events } = setupModeracion();
    await createReview(reviewDeps, ANA, PLAN, {
      tripId: TRIP,
      stars: 4,
      tags: [],
      text: null,
      media: [],
    });
    events.length = 0;
    const notice = await createStopNotice(deps, ANA, PLAN, STOP, {
      kind: "hours",
      text: "  Ahora cierra a las 17  ",
    });
    expect(notice).toEqual({
      id: expect.any(String) as string,
      planId: PLAN,
      stopId: STOP,
      kind: "hours",
      text: "Ahora cierra a las 17",
      createdAt: new Date(deps.now()).toISOString(),
    });
    expect(events).toEqual([
      expect.objectContaining({
        type: "comunidad.StopNoticeCreated",
        planId: PLAN,
        stopId: STOP,
        planAuthorProfileId: ZOE,
        planTitle: "Kioto en 3 días",
        stopName: "Fushimi Inari",
        kind: "hours",
        text: "Ahora cierra a las 17",
      }),
    ]);
    expect(JSON.stringify(events)).not.toContain(ANA);
  });

  it("an unknown stop or a plan that is not public is a 404", async () => {
    const { deps, eligibility } = setupModeracion();
    expect(await code(createStopNotice(deps, TOM, PLAN, UNKNOWN, { kind: "closed" }))).toBe(
      "NOT_FOUND:404",
    );
    eligibility.set(TOM, HIDDEN_PLAN, [tokyoTrip()]);
    expect(await code(createStopNotice(deps, TOM, HIDDEN_PLAN, STOP, { kind: "closed" }))).toBe(
      "NOT_FOUND:404",
    );
  });

  it("the 31st notice of the day is a 429", async () => {
    const { deps } = setupModeracion();
    expect(STOP_NOTICES_PER_DAY).toBe(30);
    for (let i = 0; i < STOP_NOTICES_PER_DAY; i++) {
      await createStopNotice(deps, TOM, PLAN, STOP, { kind: "other" });
    }
    expect(await code(createStopNotice(deps, TOM, PLAN, STOP, { kind: "other" }))).toBe(
      "RATE_LIMITED:429",
    );
  });
});
