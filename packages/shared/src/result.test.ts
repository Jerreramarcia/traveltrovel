import { expect, it } from "vitest";
import { err, ok } from "./result.js";

it("ok envuelve el valor", () => {
  expect(ok(1)).toEqual({ ok: true, value: 1 });
});

it("err envuelve el error", () => {
  expect(err("x")).toEqual({ ok: false, error: "x" });
});
