import { describeVideoRepositoryContract } from "../application/video-repository.contract.js";
import { InMemoryVideoRepository } from "./in-memory-video-repository.js";

describeVideoRepositoryContract("memoria", () =>
  Promise.resolve({ repo: new InMemoryVideoRepository(), cleanup: () => Promise.resolve() }),
);
