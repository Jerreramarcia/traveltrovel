import { describeTripRepositoryContract } from "../application/trip-repository.contract.js";
import { InMemoryTripRepository } from "./in-memory-trip-repository.js";

describeTripRepositoryContract("memoria", () =>
  Promise.resolve({ repo: new InMemoryTripRepository(), cleanup: () => Promise.resolve() }),
);
