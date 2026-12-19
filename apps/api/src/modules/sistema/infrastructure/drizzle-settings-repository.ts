import { eq } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import type { SettingsRepository } from "../application/settings-repository.js";
import { settings } from "./schema.js";

export const MIN_APP_VERSION_KEY = "min_app_version";

export class DrizzleSettingsRepository implements SettingsRepository {
  constructor(private readonly db: PostgresJsDatabase) {}

  async getMinAppVersion(): Promise<string | null> {
    const rows = await this.db
      .select({ value: settings.value })
      .from(settings)
      .where(eq(settings.key, MIN_APP_VERSION_KEY))
      .limit(1);
    return rows[0]?.value ?? null;
  }
}
