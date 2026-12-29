import { describePlanMediaRepositoryContract } from "../application/plan-media-repository.contract.js";
import { InMemoryPlanMediaRepository } from "./in-memory-plan-media-repository.js";

describePlanMediaRepositoryContract("memoria", () =>
  Promise.resolve({ repo: new InMemoryPlanMediaRepository(), cleanup: () => Promise.resolve() }),
);
