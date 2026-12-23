import { describePhotoRepositoryContract } from "../application/photo-repository.contract.js";
import { InMemoryPhotoRepository } from "./in-memory-photo-repository.js";

describePhotoRepositoryContract("memoria", () =>
  Promise.resolve({ repo: new InMemoryPhotoRepository(), cleanup: () => Promise.resolve() }),
);
