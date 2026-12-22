import { describeGroupRepositoryContract } from "../application/group-repository.contract.js";
import { InMemoryGroupRepository } from "./in-memory-group-repository.js";

describeGroupRepositoryContract("memoria", () =>
  Promise.resolve({ repo: new InMemoryGroupRepository(), cleanup: () => Promise.resolve() }),
);
