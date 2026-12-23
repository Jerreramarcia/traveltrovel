import { describeExpenseRepositoryContract } from "../application/expense-repository.contract.js";
import { InMemoryExpenseRepository } from "./in-memory-expense-repository.js";

describeExpenseRepositoryContract("memoria", () =>
  Promise.resolve({ repo: new InMemoryExpenseRepository(), cleanup: () => Promise.resolve() }),
);
