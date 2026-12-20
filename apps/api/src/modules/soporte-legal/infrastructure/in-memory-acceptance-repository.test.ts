import { acceptanceRepositoryContract } from "../application/acceptance-repository.contract.js";
import { InMemoryAcceptanceRepository } from "./in-memory-acceptance-repository.js";

acceptanceRepositoryContract("memoria", () =>
  Promise.resolve({ repo: new InMemoryAcceptanceRepository(), cleanup: () => Promise.resolve() }),
);
