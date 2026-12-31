import { sql } from "drizzle-orm";
import {
  describeReportRepositoryContract,
  REPORT_TEST_ID_PREFIX,
} from "../application/report-repository.contract.js";
import { createDb } from "../../../platform/db.js";
import { DrizzleReportRepository } from "./drizzle-report-repository.js";
import { reports, stopNotices } from "./schema.js";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL es obligatoria para test:int");

describeReportRepositoryContract("postgres", () => {
  const conn = createDb(databaseUrl);
  const { db } = conn;
  const like = (column: unknown) => sql`${column}::text like ${`${REPORT_TEST_ID_PREFIX}%`}`;
  return Promise.resolve({
    repo: new DrizzleReportRepository(db),
    cleanup: async () => {
      try {
        await db.delete(reports).where(like(reports.reporterProfileId));
        await db.delete(stopNotices).where(like(stopNotices.profileId));
      } finally {
        await conn.close();
      }
    },
  });
});
