import { describeReportRepositoryContract } from "../application/report-repository.contract.js";
import { InMemoryReportRepository } from "./in-memory-report-repository.js";

describeReportRepositoryContract("memoria", () =>
  Promise.resolve({ repo: new InMemoryReportRepository(), cleanup: () => Promise.resolve() }),
);
