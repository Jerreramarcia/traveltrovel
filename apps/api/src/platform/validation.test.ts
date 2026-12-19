import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";
import { describe, expect, it } from "vitest";
import { defaultHook } from "./validation.js";

describe("defaultHook", () => {
  it("answers 400 INVALID_REQUEST naming fields but not values", async () => {
    const app = new OpenAPIHono({ defaultHook });
    app.openapi(
      createRoute({
        method: "post",
        path: "/x",
        request: {
          body: {
            content: { "application/json": { schema: z.object({ email: z.email() }) } },
          },
        },
        responses: { 200: { description: "ok" } },
      }),
      (c) => c.json({ ok: true }, 200),
    );
    const res = await app.request("/x", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: "secreto-no-correo" }),
    });
    expect(res.status).toBe(400);
    const body = await res.json<{ error: { code: string; message: string } }>();
    expect(body.error.code).toBe("INVALID_REQUEST");
    expect(body.error.message).toContain("email");
    expect(JSON.stringify(body)).not.toContain("secreto-no-correo");
  });
});
