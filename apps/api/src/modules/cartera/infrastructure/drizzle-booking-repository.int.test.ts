import { sql } from "drizzle-orm";
import {
  describeBookingRepositoryContract,
  TEST_ID_PREFIX,
} from "../application/booking-repository.contract.js";
import { createDb } from "../../../platform/db.js";
import { DrizzleBookingRepository } from "./drizzle-booking-repository.js";
import { bookings } from "./schema.js";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL es obligatoria para test:int");

describeBookingRepositoryContract("postgres", () => {
  const conn = createDb(databaseUrl);
  const { db } = conn;
  return Promise.resolve({
    repo: new DrizzleBookingRepository(db),
    cleanup: async () => {
      try {
        // Los ficheros se van en cascada con la reserva.
        await db.delete(bookings).where(sql`${bookings.tripId}::text like ${`${TEST_ID_PREFIX}%`}`);
      } finally {
        await conn.close();
      }
    },
  });
});
