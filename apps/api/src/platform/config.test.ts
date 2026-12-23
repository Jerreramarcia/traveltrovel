import { describe, expect, it } from "vitest";
import { loadConfig } from "./config.js";

const AUTH_ENV = {
  NEON_AUTH_URL: "https://ep-x.neonauth.test/neondb/auth",
  NEON_AUTH_JWKS_URL: "https://ep-x.neonauth.test/neondb/auth/.well-known/jwks.json",
  AUTH_ORIGIN: "https://api.test",
  AUTH_ADMIN_EMAIL: "admin@example.test",
  AUTH_ADMIN_PASSWORD: "clave-admin-1",
  AUTH_STATE_SECRET: "0123456789abcdef0123456789abcdef",
};
const BASE_ENV = {
  DATABASE_URL: "postgresql://u:p@h/db",
  ENVIRONMENT: "staging",
  GEOCODER_URL: "https://nominatim.test",
  INVITE_BASE_URL: "https://web.test/",
  ...AUTH_ENV,
};

describe("loadConfig", () => {
  it("names every missing variable", () => {
    expect(() => loadConfig({})).toThrow(/DATABASE_URL.*ENVIRONMENT|ENVIRONMENT.*DATABASE_URL/);
  });

  it("rejects a non-postgres URL", () => {
    expect(() => loadConfig({ ...BASE_ENV, DATABASE_URL: "mysql://x" })).toThrow(/DATABASE_URL/);
  });

  it("treats an empty SENTRY_DSN as absent", () => {
    const config = loadConfig({ ...BASE_ENV, SENTRY_DSN: "" });
    expect(config.sentryDsn).toBeUndefined();
  });

  it("returns the config for valid values", () => {
    expect(loadConfig(BASE_ENV)).toEqual({
      environment: "staging",
      databaseUrl: "postgresql://u:p@h/db",
      sentryDsn: undefined,
      geocoderUrl: "https://nominatim.test",
      ratesUrl: "https://api.frankfurter.dev/v1",
      receiptModel: "@cf/meta/llama-4-scout-17b-16e-instruct",
      receiptReadsPerDay: 20,
      inviteBaseUrl: "https://web.test",
      corsOrigins: [],
      auth: {
        url: AUTH_ENV.NEON_AUTH_URL,
        jwksUrl: AUTH_ENV.NEON_AUTH_JWKS_URL,
        origin: "https://api.test",
        adminEmail: "admin@example.test",
        adminPassword: "clave-admin-1",
        stateSecret: "0123456789abcdef0123456789abcdef",
      },
    });
  });

  it("reads RATES_URL, strips the trailing slash and defaults to Frankfurter", () => {
    expect(loadConfig({ ...BASE_ENV, RATES_URL: "https://rates.test/v1/" }).ratesUrl).toBe(
      "https://rates.test/v1",
    );
    expect(loadConfig({ ...BASE_ENV, RATES_URL: "" }).ratesUrl).toBe(
      "https://api.frankfurter.dev/v1",
    );
    expect(() => loadConfig({ ...BASE_ENV, RATES_URL: "http://rates.test" })).toThrow(/RATES_URL/);
  });

  it("reads RECEIPT_MODEL and RECEIPT_READS_PER_DAY, with the values of the phase 4 test as default", () => {
    const config = loadConfig({
      ...BASE_ENV,
      RECEIPT_MODEL: "@cf/x/y",
      RECEIPT_READS_PER_DAY: "7",
    });
    expect(config.receiptModel).toBe("@cf/x/y");
    expect(config.receiptReadsPerDay).toBe(7);
    const defaults = loadConfig({ ...BASE_ENV, RECEIPT_MODEL: "", RECEIPT_READS_PER_DAY: "" });
    expect(defaults.receiptModel).toBe("@cf/meta/llama-4-scout-17b-16e-instruct");
    expect(defaults.receiptReadsPerDay).toBe(20);
    expect(() => loadConfig({ ...BASE_ENV, RECEIPT_READS_PER_DAY: "0" })).toThrow(
      /RECEIPT_READS_PER_DAY/,
    );
    expect(() => loadConfig({ ...BASE_ENV, RECEIPT_READS_PER_DAY: "abc" })).toThrow(
      /RECEIPT_READS_PER_DAY/,
    );
  });

  it("names every missing auth variable", () => {
    const message = (() => {
      try {
        loadConfig({ DATABASE_URL: "postgresql://u:p@h/db", ENVIRONMENT: "staging" });
      } catch (error) {
        return (error as Error).message;
      }
      return "";
    })();
    for (const name of Object.keys(AUTH_ENV)) expect(message).toContain(name);
  });

  it("requires GEOCODER_URL to be an https URL", () => {
    const withoutUrl: Record<string, string> = { ...BASE_ENV };
    delete withoutUrl.GEOCODER_URL;
    expect(() => loadConfig(withoutUrl)).toThrow(/GEOCODER_URL/);
    expect(() => loadConfig({ ...BASE_ENV, GEOCODER_URL: "http://nominatim.test" })).toThrow(
      /GEOCODER_URL/,
    );
    expect(() => loadConfig({ ...BASE_ENV, GEOCODER_URL: "no-es-url" })).toThrow(/GEOCODER_URL/);
  });

  it("reads INVITE_BASE_URL without the trailing slash; https outside local", () => {
    expect(loadConfig(BASE_ENV).inviteBaseUrl).toBe("https://web.test");
    const withoutUrl: Record<string, string> = { ...BASE_ENV };
    delete withoutUrl.INVITE_BASE_URL;
    expect(() => loadConfig(withoutUrl)).toThrow(/INVITE_BASE_URL/);
    expect(() => loadConfig({ ...BASE_ENV, INVITE_BASE_URL: "http://web.test" })).toThrow(
      /INVITE_BASE_URL/,
    );
    const local = { ...BASE_ENV, ENVIRONMENT: "local", AUTH_ORIGIN: "http://localhost" };
    expect(loadConfig({ ...local, INVITE_BASE_URL: "http://localhost:8788" }).inviteBaseUrl).toBe(
      "http://localhost:8788",
    );
  });

  it("rejects a non-https auth URL", () => {
    expect(() => loadConfig({ ...BASE_ENV, NEON_AUTH_URL: "http://ep-x.neonauth.test" })).toThrow(
      /NEON_AUTH_URL/,
    );
    expect(() => loadConfig({ ...BASE_ENV, NEON_AUTH_JWKS_URL: "no-es-url" })).toThrow(
      /NEON_AUTH_JWKS_URL/,
    );
  });

  it("requires an https AUTH_ORIGIN outside local", () => {
    const httpOrigin = { ...BASE_ENV, AUTH_ORIGIN: "http://localhost" };
    expect(() => loadConfig(httpOrigin)).toThrow(/AUTH_ORIGIN: debe ser https fuera de local/);
    expect(() => loadConfig({ ...httpOrigin, ENVIRONMENT: "production" })).toThrow(/AUTH_ORIGIN/);
    expect(loadConfig({ ...httpOrigin, ENVIRONMENT: "local" }).auth.origin).toBe(
      "http://localhost",
    );
  });

  it("requires AUTH_STATE_SECRET of at least 32 characters and never echoes it", () => {
    const withoutSecret: Record<string, string> = { ...BASE_ENV };
    delete withoutSecret.AUTH_STATE_SECRET;
    expect(() => loadConfig(withoutSecret)).toThrow(/AUTH_STATE_SECRET/);
    const short = { ...BASE_ENV, AUTH_STATE_SECRET: "corto-y-secreto" };
    expect(() => loadConfig(short)).toThrow(/AUTH_STATE_SECRET/);
    expect(() => loadConfig(short)).not.toThrow(/corto-y-secreto/);
  });

  it("never echoes the admin secrets in the error", () => {
    const bad = { ...BASE_ENV, AUTH_ADMIN_EMAIL: "no-es-correo-secreto", AUTH_ADMIN_PASSWORD: "" };
    expect(() => loadConfig(bad)).toThrow(/AUTH_ADMIN_EMAIL.*AUTH_ADMIN_PASSWORD/);
    expect(() => loadConfig(bad)).not.toThrow(/no-es-correo-secreto/);
  });

  it("reads CORS_ORIGINS as a comma-separated list, empty by default", () => {
    expect(loadConfig(BASE_ENV).corsOrigins).toEqual([]);
    expect(loadConfig({ ...BASE_ENV, CORS_ORIGINS: "" }).corsOrigins).toEqual([]);
    expect(
      loadConfig({ ...BASE_ENV, CORS_ORIGINS: "http://localhost:8081, http://a.test " })
        .corsOrigins,
    ).toEqual(["http://localhost:8081", "http://a.test"]);
  });

  it("fails to load in production when CORS_ORIGINS is not empty", () => {
    const prod = { ...BASE_ENV, ENVIRONMENT: "production" };
    expect(loadConfig({ ...prod, CORS_ORIGINS: "" }).corsOrigins).toEqual([]);
    expect(() => loadConfig({ ...prod, CORS_ORIGINS: "http://localhost:8081" })).toThrow(
      /CORS_ORIGINS/,
    );
  });
});
