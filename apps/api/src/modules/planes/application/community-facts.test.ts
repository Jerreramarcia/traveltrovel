import { describe, expect, it } from "vitest";
import { buildPlan, nextTestId } from "../testing/fixtures.js";
import { setupPublic } from "../testing/public-setup.js";
import {
  isReviewer,
  planHasMedia,
  planStopName,
  planFacts,
  plansUsedInTrip,
} from "./community-facts.js";

const ZOE = "00000000-0000-7000-8d05-00000000b001";

describe("planFacts and plansUsedInTrip", () => {
  it("gives the author, whether it is public, the published title and version", async () => {
    const { plans } = setupPublic();
    const published = buildPlan({ title: "Kioto", city: "Kioto", authorProfileId: ZOE });
    const hidden = buildPlan({ title: "Oculto", city: "Lisboa", status: "hidden" });
    const draft = buildPlan({ title: "Borrador", city: "Oporto", status: "draft" });
    for (const p of [published, hidden, draft]) await plans.insert(p.plan, p.versions);
    expect(await planFacts({ plans }, published.plan.id)).toEqual({
      authorProfileId: ZOE,
      visible: true,
      title: "Kioto",
      publishedVersion: 1,
    });
    expect(await planFacts({ plans }, hidden.plan.id)).toMatchObject({ visible: false });
    expect(await planFacts({ plans }, draft.plan.id)).toMatchObject({
      visible: false,
      title: "Borrador",
      publishedVersion: null,
    });
    expect(await planFacts({ plans }, nextTestId())).toBeNull();
  });

  it("lists the plans a trip used", async () => {
    const { plans } = setupPublic();
    const one = buildPlan({ title: "Kioto", city: "Kioto" });
    await plans.insert(one.plan, one.versions);
    const trip = nextTestId();
    await plans.recordUse(one.plan.id, trip);
    expect(await plansUsedInTrip({ plans }, trip)).toEqual([one.plan.id]);
  });

  it("names a stop of the published version by its id or its lineage; others are null", async () => {
    const { plans } = setupPublic();
    const one = buildPlan({ title: "Kioto", city: "Kioto", stopNames: ["Fushimi Inari"] });
    const draft = buildPlan({ title: "Borrador", city: "Oporto", status: "draft" });
    for (const p of [one, draft]) await plans.insert(p.plan, p.versions);
    const stop = one.versions[0]?.itinerary[0]?.stops[0];
    if (!stop) throw new Error("sin parada");
    expect(await planStopName({ plans }, one.plan.id, stop.id)).toBe("Fushimi Inari");
    const lineage = nextTestId();
    const version = one.versions[0];
    if (!version) throw new Error("sin versión");
    await plans.putVersion({
      ...version,
      itinerary: version.itinerary.map((d, i) =>
        i === 0 ? { ...d, stops: d.stops.map((s) => ({ ...s, originStopId: lineage })) } : d,
      ),
    });
    expect(await planStopName({ plans }, one.plan.id, lineage)).toBe("Fushimi Inari");
    expect(await planStopName({ plans }, one.plan.id, nextTestId())).toBeNull();
    const draftStop = draft.versions[0]?.itinerary[0]?.stops[0]?.id ?? "";
    expect(await planStopName({ plans }, draft.plan.id, draftStop)).toBeNull();
    expect(await planStopName({ plans }, nextTestId(), stop.id)).toBeNull();
  });

  it("knows whether a photo is shown in the published version", async () => {
    const { plans, media, add, select } = setupPublic();
    const plan = await add({ title: "Kioto", city: "Kioto" });
    const [shown, unselected] = [nextTestId(), nextTestId()];
    media.add(plan.id, 1, { id: shown });
    media.add(plan.id, 1, { id: unselected });
    await select(plan.id, 1, [shown]);
    expect(await planHasMedia({ plans, media }, plan.id, shown)).toBe(true);
    expect(await planHasMedia({ plans, media }, plan.id, unselected)).toBe(false);
    expect(await planHasMedia({ plans, media }, nextTestId(), shown)).toBe(false);
  });

  it("isReviewer is the same check as the review queue", async () => {
    const { plans } = setupPublic();
    expect(await isReviewer({ plans }, ZOE)).toBe(false);
    await plans.addReviewer(ZOE);
    expect(await isReviewer({ plans }, ZOE)).toBe(true);
  });
});
