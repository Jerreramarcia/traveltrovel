import type { ErrorResponse } from "@app/contracts";
import type { Hook } from "@hono/zod-openapi";
import type { Env } from "hono";

/** Un fallo de validación responde 400 `INVALID_REQUEST` nombrando los campos, nunca sus valores. */
export const defaultHook: Hook<unknown, Env, string, unknown> = (result, c) => {
  if (result.success) return undefined;
  const fields = [
    ...new Set(result.error.issues.map((issue) => issue.path.map(String).join(".") || "(cuerpo)")),
  ];
  return c.json<ErrorResponse>(
    {
      error: {
        code: "INVALID_REQUEST",
        message: `Datos no válidos en: ${fields.join(", ")}`,
      },
    },
    400,
  );
};
