import { describePendingDeletionsContract } from "../application/pending-deletions.contract.js";
import { InMemoryPendingDeletions } from "./in-memory-pending-deletions.js";

describePendingDeletionsContract("memoria", () =>
  Promise.resolve({ pending: new InMemoryPendingDeletions(), cleanup: () => Promise.resolve() }),
);
