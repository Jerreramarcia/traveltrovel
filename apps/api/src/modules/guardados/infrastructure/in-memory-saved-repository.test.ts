import { describeSavedRepositoryContract } from "../application/saved-repository.contract.js";
import { InMemorySavedRepository } from "./in-memory-saved-repository.js";

describeSavedRepositoryContract("memoria", () =>
  Promise.resolve({ repo: new InMemorySavedRepository(), cleanup: () => Promise.resolve() }),
);
