import { parseAppConfig } from "./config";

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
