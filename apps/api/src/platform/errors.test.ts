import { ErrorResponseSchema } from "@app/contracts";
import { DomainError } from "@app/shared";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { describe, expect, it } from "vitest";
import { onError } from "./errors.js";

function setup() {
  const logs: Record<string, unknown>[] = [];
  const app = new Hono();
  app.onError(
    onError({
      errorReporter: { capture() {} },
      logger: { info() {}, error: (_m, f) => void logs.push(f ?? {}) },
    }),
  );
  return { app, logs };
}

describe("onError", () => {
  it("maps HTTPException 401 to UNAUTHENTICATED", async () => {
    const { app } = setup();
    app.get("/x", () => {
      throw new HTTPException(401);
    });
    const res = await app.request("/x");
    expect(res.status).toBe(401);
    expect(ErrorResponseSchema.parse(await res.json()).error.code).toBe("UNAUTHENTICATED");
  });

  it("uses the DomainError status", async () => {
    const { app } = setup();
    app.get("/x", () => {
      throw new DomainError("USERNAME_TAKEN", "ocupado", 409);
    });
    const res = await app.request("/x");
    expect(res.status).toBe(409);
    expect(ErrorResponseSchema.parse(await res.json()).error.code).toBe("USERNAME_TAKEN");
  });

  it("defaults DomainError to 400", async () => {
    const { app } = setup();
    app.get("/x", () => {
      throw new DomainError("INVALID_CODE", "mal");
    });
    expect((await app.request("/x")).status).toBe(400);
  });

  it("redacts emails in logged unhandled errors", async () => {
    const { app, logs } = setup();
    app.get("/x", () => {
      throw new Error("fallo para a@b.co");
    });
    const res = await app.request("/x");
    expect(res.status).toBe(500);
    expect(JSON.stringify(logs)).not.toContain("a@b.co");
  });
});
