import { describeSearchIndexContract } from "../application/search-index.contract.js";
import { InMemorySearchIndex } from "./in-memory-search-index.js";

describeSearchIndexContract("memoria", () =>
  Promise.resolve({ index: new InMemorySearchIndex(), cleanup: () => Promise.resolve() }),
);
