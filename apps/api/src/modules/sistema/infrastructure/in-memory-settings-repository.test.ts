import { settingsRepositoryContract } from "../application/settings-repository.contract.js";
import { InMemorySettingsRepository } from "./in-memory-settings-repository.js";

settingsRepositoryContract("memoria", () => {
  const repo = new InMemorySettingsRepository();
  return Promise.resolve({
    repo,
    setMinAppVersion: (v: string | null) => {
      repo.setMinAppVersion(v);
      return Promise.resolve();
    },
    cleanup: () => Promise.resolve(),
  });
});
