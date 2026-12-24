import { describePlanRepositoryContract } from "../application/plan-repository.contract.js";
import { InMemoryPlanRepository } from "./in-memory-plan-repository.js";

describePlanRepositoryContract("memoria", () =>
  Promise.resolve({ repo: new InMemoryPlanRepository(), cleanup: () => Promise.resolve() }),
);
