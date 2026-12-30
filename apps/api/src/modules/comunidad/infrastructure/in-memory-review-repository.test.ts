import { describeReviewRepositoryContract } from "../application/review-repository.contract.js";
import { InMemoryReviewRepository } from "./in-memory-review-repository.js";

describeReviewRepositoryContract("memoria", () =>
  Promise.resolve({ repo: new InMemoryReviewRepository(), cleanup: () => Promise.resolve() }),
);
