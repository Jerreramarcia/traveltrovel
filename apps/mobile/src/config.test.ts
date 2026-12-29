import { APP_NAME as SHARED_APP_NAME } from "@app/shared";
import { APP_NAME, parseAppConfig } from "./config";

// `app.config.ts` carga `config.ts` fuera del empaquetador y no puede importar `@app/shared`:
// el nombre vive en los dos sitios y este test los mantiene iguales.
describe("APP_NAME", () => {
  it("coincide con el de @app/shared que usa la API", () => {
    expect(APP_NAME).toBe(SHARED_APP_NAME);
  });
});

describe("parseAppConfig", () => {
  it("reads a valid environment", () => {
    expect(
      parseAppConfig({
        EXPO_PUBLIC_APP_ENV: "staging",
        EXPO_PUBLIC_API_URL: "https://api.example.com",
        EXPO_PUBLIC_SENTRY_DSN: "",
      }),
    ).toEqual({
      ok: true,
      value: { environment: "staging", apiUrl: "https://api.example.com", sentryDsn: undefined },
    });
  });

  it("trims the Sentry DSN and treats a whitespace-only one as absent", () => {
    const env = { EXPO_PUBLIC_API_URL: "https://api.example.com" };
    expect(parseAppConfig({ ...env, EXPO_PUBLIC_SENTRY_DSN: "   " })).toMatchObject({
      ok: true,
      value: { sentryDsn: undefined },
    });
    expect(
      parseAppConfig({ ...env, EXPO_PUBLIC_SENTRY_DSN: " https://k@o.ingest/1 " }),
    ).toMatchObject({
      ok: true,
      value: { sentryDsn: "https://k@o.ingest/1" },
    });
  });

  it("names the missing API URL instead of throwing", () => {
    expect(parseAppConfig({ EXPO_PUBLIC_API_URL: "" })).toEqual({
      ok: false,
      error: ["EXPO_PUBLIC_API_URL"],
    });
  });

  it("names every invalid variable", () => {
    expect(
      parseAppConfig({ EXPO_PUBLIC_APP_ENV: "prod", EXPO_PUBLIC_API_URL: "not a url" }),
    ).toEqual({ ok: false, error: ["EXPO_PUBLIC_APP_ENV", "EXPO_PUBLIC_API_URL"] });
  });
});
