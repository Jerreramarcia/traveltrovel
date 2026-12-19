import { describe, expect, it } from "vitest";
import { isAllowedReturnTo, signState, verifyState } from "./google-state.js";

const SECRET = "s".repeat(32);

describe("state firmado", () => {
  it("devuelve el returnTo firmado mientras no caduque", async () => {
    const state = await signState(SECRET, "traveltrovel://auth/google", 1_000);
    expect(await verifyState(SECRET, state, 2_000)).toBe("traveltrovel://auth/google");
  });

  it("rechaza un state caducado", async () => {
    const state = await signState(SECRET, "traveltrovel://a", 0);
    expect(await verifyState(SECRET, state, 10 * 60 * 1000 + 1)).toBeNull();
  });

  it("rechaza un state manipulado, con otra clave o malformado", async () => {
    const state = await signState(SECRET, "traveltrovel://a", 0);
    const [payload = "", signature = ""] = state.split(".");
    const forged = btoa(JSON.stringify({ r: "https://evil.example", e: 9e12 }))
      .replace(/=+$/, "")
      .replace(/\+/g, "-")
      .replace(/\//g, "_");
    expect(await verifyState(SECRET, `${forged}.${signature}`, 1)).toBeNull();
    expect(await verifyState(SECRET, `${payload}.${signature}x`, 1)).toBeNull();
    expect(await verifyState("t".repeat(32), state, 1)).toBeNull();
    expect(await verifyState(SECRET, "sin-punto", 1)).toBeNull();
    expect(await verifyState(SECRET, "", 1)).toBeNull();
  });
});

describe("isAllowedReturnTo", () => {
  it("admite traveltrovel:// siempre", () => {
    expect(isAllowedReturnTo("traveltrovel://auth/google", "production")).toBe(true);
    expect(isAllowedReturnTo("traveltrovel://auth/google", "local")).toBe(true);
  });

  it("admite exp:// y exps:// solo fuera de producción", () => {
    for (const url of ["exp://192.168.1.2:8081/--/auth/google", "exps://x.on.expo.app/--/auth"]) {
      expect(isAllowedReturnTo(url, "staging")).toBe(true);
      expect(isAllowedReturnTo(url, "local")).toBe(true);
      expect(isAllowedReturnTo(url, "production")).toBe(false);
    }
  });

  it("rechaza cualquier otro valor", () => {
    for (const url of [
      "https://evil.example",
      "http://localhost",
      "javascript:alert(1)",
      "traveltrovel:",
      "traveltrovel://a b",
      "traveltrovel://a\nb",
      "TRAVELTROVEL.evil://x",
      "",
    ]) {
      expect(isAllowedReturnTo(url, "staging")).toBe(false);
    }
  });
});
