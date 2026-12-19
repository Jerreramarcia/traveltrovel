import { expect, it } from "vitest";
import { isVersionBelow, parseVersion } from "./version.js";

it.each([
  ["0.9.9", "1.0.0", true],
  ["1.0.0", "1.0.0", false],
  ["1.2.0", "1.10.0", true], // numérico, no alfabético
  ["1.10.0", "1.9.0", false],
  ["2.0.0", "1.99.99", false],
])("isVersionBelow(%s, %s) = %s", (a, b, expected) => {
  expect(isVersionBelow(a, b)).toBe(expected);
});

it.each(["1.0", "abc", "", "1.0.0-beta", " 1.0.0"])("versión inválida %j nunca bloquea", (bad) => {
  expect(isVersionBelow(bad, "1.0.0")).toBe(false);
  expect(isVersionBelow("1.0.0", bad)).toBe(false);
  expect(parseVersion(bad)).toBeNull();
});
