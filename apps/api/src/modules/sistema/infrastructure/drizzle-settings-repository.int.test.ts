import { eq } from "drizzle-orm";
import { settingsRepositoryContract } from "../application/settings-repository.contract.js";
import { createDb } from "../../../platform/db.js";
import { DrizzleSettingsRepository, MIN_APP_VERSION_KEY } from "./drizzle-settings-repository.js";
import { settings } from "./schema.js";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL es obligatoria para test:int");

settingsRepositoryContract("postgres", async () => {
  const conn = createDb(databaseUrl);
  const { db } = conn;
  // La migración siembra min_app_version: cada sujeto parte sin valor.
  await db.delete(settings).where(eq(settings.key, MIN_APP_VERSION_KEY));
  return {
    repo: new DrizzleSettingsRepository(db),
    setMinAppVersion: async (v: string | null) => {
      if (v === null) {
        await db.delete(settings).where(eq(settings.key, MIN_APP_VERSION_KEY));
        return;
      }
      await db
        .insert(settings)
        .values({ key: MIN_APP_VERSION_KEY, value: v })
        .onConflictDoUpdate({ target: settings.key, set: { value: v } });
    },
    cleanup: () => conn.close(),
  };
});
