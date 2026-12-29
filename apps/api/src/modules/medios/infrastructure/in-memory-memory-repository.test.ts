import { describeMemoryRepositoryContract } from "../application/memory-repository.contract.js";
import { InMemoryMemoryRepository } from "./in-memory-memory-repository.js";

describeMemoryRepositoryContract("memoria", () =>
  Promise.resolve({ repo: new InMemoryMemoryRepository(), cleanup: () => Promise.resolve() }),
);
