import { describe, expect, it } from "vitest";
import { buildPlan, nextTestId } from "../testing/fixtures.js";
import { setupPublic } from "../testing/public-setup.js";
import { planFacts, plansUsedInTrip } from "./community-facts.js";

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
});
