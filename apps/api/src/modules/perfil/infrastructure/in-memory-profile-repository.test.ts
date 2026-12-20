import { profileRepositoryContract } from "../application/profile-repository.contract.js";
import { InMemoryProfileRepository } from "./in-memory-profile-repository.js";

profileRepositoryContract("memoria", () => {
  const repo = new InMemoryProfileRepository();
  return Promise.resolve({
    repo,
    markDeleted: (id: string, at: Date) => {
      repo.markDeleted(id, at);
      return Promise.resolve();
    },
    cleanup: () => Promise.resolve(),
  });
});
