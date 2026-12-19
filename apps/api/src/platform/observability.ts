import { redact } from "./redact.js";

export interface ErrorReporter {
  capture(error: unknown, context?: Record<string, unknown>): void;
}

export interface Logger {
  info(msg: string, fields?: Record<string, unknown>): void;
  error(msg: string, fields?: Record<string, unknown>): void;
}

export const noopErrorReporter: ErrorReporter = { capture() {} };

/**
 * Reporter que deja el error en los logs (visibles con `observability` de Cloudflare).
 * Registra nombre y mensaje, nunca la traza; los logs son privados a la cuenta de Cloudflare.
 */
export function createLoggingErrorReporter(logger: Logger): ErrorReporter {
  return {
    capture(error, context) {
      const safe = redact(error instanceof Error ? error : String(error));
      const { name, message } =
        typeof safe === "object" && safe !== null
          ? (safe as { name: string; message: string })
          : { name: typeof error, message: String(safe) };
      logger.error("captured error", {
        ...(redact(context) as Record<string, unknown> | undefined),
        name,
        message,
      });
    },
  };
}

/** Envía cada error a todos los reporters; que uno falle no impide que los demás lo reciban. */
export function composeErrorReporters(...reporters: ErrorReporter[]): ErrorReporter {
  return {
    capture(error, context) {
      for (const reporter of reporters) {
        try {
          reporter.capture(error, context);
        } catch {
          // Un reporter roto no debe afectar a los demás ni a la respuesta.
        }
      }
    },
  };
}

/** Una línea JSON por entrada; pino no funciona bien en Workers. */
export function createConsoleLogger(): Logger {
  const write = (level: "info" | "error", msg: string, fields?: Record<string, unknown>) => {
    const line = JSON.stringify({ ...fields, level, msg, time: new Date().toISOString() });
    if (level === "error") console.error(line);
    else console.log(line);
  };
  return {
    info: (msg, fields) => {
      write("info", msg, fields);
    },
    error: (msg, fields) => {
      write("error", msg, fields);
    },
  };
}
