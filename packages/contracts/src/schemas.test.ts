import { describe, expect, it } from "vitest";
import {
  CurrencySchema,
  EmailSchema,
  LEGAL_DOCUMENTS,
  LanguageSchema,
  OtpCodeSchema,
  PasswordSchema,
  PreferencesSchema,
  UsernameSchema,
} from "./schemas.js";
import { RegisterRequestSchema } from "./identidad.js";

describe("PasswordSchema", () => {
  it("accepts letters and numbers", () => {
    expect(PasswordSchema.safeParse("viaje2026").success).toBe(true);
  });
  it.each(["corta1", "solosletras", "12345678", "a1".repeat(65)])("rejects %s", (value) => {
    expect(PasswordSchema.safeParse(value).success).toBe(false);
  });
});

describe("UsernameSchema", () => {
  it("accepts a valid username", () => {
    expect(UsernameSchema.safeParse("jose.nunez_2").success).toBe(true);
  });
  it.each(["yo", "ju", "juan ma", "juán", "Juanma", "a".repeat(31)])("rejects %s", (value) => {
    expect(UsernameSchema.safeParse(value).success).toBe(false);
  });
});

describe("OtpCodeSchema", () => {
  it("accepts six digits", () => {
    expect(OtpCodeSchema.safeParse("123456").success).toBe(true);
  });
  it.each(["12345", "12a456", "1234567"])("rejects %s", (value) => {
    expect(OtpCodeSchema.safeParse(value).success).toBe(false);
  });
});

describe("EmailSchema, LanguageSchema, CurrencySchema", () => {
  it("validate their values", () => {
    expect(EmailSchema.safeParse("a@b.co").success).toBe(true);
    expect(EmailSchema.safeParse("nope").success).toBe(false);
    expect(LanguageSchema.safeParse("it").success).toBe(true);
    expect(LanguageSchema.safeParse("ja").success).toBe(false);
    expect(CurrencySchema.safeParse("JPY").success).toBe(true);
    expect(CurrencySchema.safeParse("CHF").success).toBe(true);
    expect(CurrencySchema.safeParse("BGN").success).toBe(false);
  });
});

describe("PreferencesSchema", () => {
  it("returns full defaults from an empty object", () => {
    expect(PreferencesSchema.parse({})).toEqual({
      interests: [],
      budgetPerTrip: null,
      intent: [],
      notifications: {
        tripExpenses: true,
        bookings: true,
        salesAndReviews: true,
        newsByEmail: false,
        weeklySummary: false,
      },
      privacy: {
        publicProfile: false,
        showPersonalTrips: false,
        findableByEmail: false,
        stripPhotoLocation: true,
      },
    });
  });
});

describe("RegisterRequestSchema", () => {
  const base = { name: "Juanma", email: "a@b.co", password: "viaje2026" };
  const all = LEGAL_DOCUMENTS.map((d) => `${d.id}@${d.version}`);
  it("requires the three legal documents", () => {
    expect(RegisterRequestSchema.safeParse({ ...base, acceptedDocuments: all }).success).toBe(true);
    expect(
      RegisterRequestSchema.safeParse({ ...base, acceptedDocuments: all.slice(1) }).success,
    ).toBe(false);
  });
});
