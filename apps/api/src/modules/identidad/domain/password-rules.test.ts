import { expect, it } from "vitest";
import { isValidPassword } from "./password-rules.js";

it.each([
  ["abcdefg1", true],
  ["a".repeat(127) + "1", true],
  ["abcdef1", false], // 7 caracteres
  ["abcdefgh", false], // sin número
  ["12345678", false], // sin letra
  ["a".repeat(128) + "1", false], // 129 caracteres
])("isValidPassword(%j) = %s", (password, expected) => {
  expect(isValidPassword(password)).toBe(expected);
});
