export interface ErrorReporter {
  capture(error: unknown, context?: Record<string, unknown>): void;
}

export interface Logger {
  info(msg: string, fields?: Record<string, unknown>): void;
  error(msg: string, fields?: Record<string, unknown>): void;
}

export const noopErrorReporter: ErrorReporter = { capture() {} };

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
