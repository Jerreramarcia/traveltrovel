import { sql } from "drizzle-orm";
import {
  describeExpenseRepositoryContract,
  TEST_ID_PREFIX,
  TEST_RATES_DAYS,
} from "../application/expense-repository.contract.js";
import { createDb } from "../../../platform/db.js";
import { DrizzleExpenseRepository } from "./drizzle-expense-repository.js";
import {
  exchangeRates,
  expenses,
  expenseTombstones,
  receiptReads,
  reminders,
  settlements,
} from "./schema.js";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL es obligatoria para test:int");

describeExpenseRepositoryContract("postgres", () => {
  const conn = createDb(databaseUrl);
  const { db } = conn;
  return Promise.resolve({
    repo: new DrizzleExpenseRepository(db),
    cleanup: async () => {
      try {
        const like = `${TEST_ID_PREFIX}%`;
        // Las partes se van en cascada con el gasto.
        await db.delete(expenses).where(sql`${expenses.tripId}::text like ${like}`);
        await db
          .delete(expenseTombstones)
          .where(sql`${expenseTombstones.tripId}::text like ${like}`);
        await db.delete(settlements).where(sql`${settlements.tripId}::text like ${like}`);
        await db.delete(reminders).where(sql`${reminders.tripId}::text like ${like}`);
        await db.delete(receiptReads).where(sql`${receiptReads.profileId}::text like ${like}`);
        await db.delete(exchangeRates).where(
          sql`${exchangeRates.date} in (${sql.join(
            TEST_RATES_DAYS.map((d) => sql`${d}::date`),
            sql`, `,
          )})`,
        );
      } finally {
        await conn.close();
      }
    },
  });
});
