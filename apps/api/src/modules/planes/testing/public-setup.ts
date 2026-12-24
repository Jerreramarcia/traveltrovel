import { InMemoryPlanRepository } from "../infrastructure/in-memory-plan-repository.js";
import { InMemorySearchIndex } from "../infrastructure/in-memory-search-index.js";
import { reindexPlan } from "../application/reindex.js";
import { FakeAuthorNames, FakePlanMediaReader, FakeSavedPlans } from "./fakes.js";
import { buildPlan, nextVersion, type PlanSpec } from "./fixtures.js";

export const ANA = "00000000-0000-7000-8d05-00000000a001";
export const BEA = "00000000-0000-7000-8d05-00000000a002";
export const STRANGER = "00000000-0000-7000-8d05-00000000a003";

export function setupPublic() {
  const plans = new InMemoryPlanRepository();
  const search = new InMemorySearchIndex();
  const media = new FakePlanMediaReader();
  const saved = new FakeSavedPlans();
  const authors = new FakeAuthorNames({ [ANA]: "Ana Pérez" });
  const deps = { plans, search, media, saved, authors };
  /** Guarda el plan (y su versión siguiente si se pide) y lo indexa como lo haría la aprobación. */
  async function add(spec: PlanSpec, opts: { nextVersionTitle?: string } = {}) {
    const built = buildPlan(spec);
    const versions = [...built.versions];
    if (opts.nextVersionTitle) {
      versions.push(
        nextVersion(built.versions[0] as (typeof versions)[0], { title: opts.nextVersionTitle }),
      );
    }
    await plans.insert(
      { ...built.plan, currentVersion: versions.length > 1 ? 2 : built.plan.currentVersion },
      versions,
    );
    await reindexPlan(deps, built.plan.id);
    return built.plan;
  }
  return { deps, plans, search, media, saved, add };
}
