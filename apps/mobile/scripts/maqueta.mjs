// Arranca la maqueta: `expo start --web` con el servidor falso y datos de ejemplo (solo desarrollo).
// Puerto 8081, o el de `MAQUETA_PORT` (para varias maquetas a la vez, una por worktree).
// Sin `cross-env` en el monorepo: se lanza `expo` con las variables en `env`.
import { spawn } from "node:child_process";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const expoCli = require.resolve("expo/bin/cli");

const child = spawn(
  process.execPath,
  [expoCli, "start", "--web", "--port", process.env.MAQUETA_PORT ?? "8081"],
  {
    stdio: "inherit",
    env: {
      ...process.env,
      EXPO_PUBLIC_MAQUETA: "1",
      EXPO_PUBLIC_API_URL: "http://maqueta.invalid",
      EXPO_PUBLIC_SENTRY_DSN: "",
      EXPO_PUBLIC_APP_ENV: "local",
    },
  },
);

child.on("exit", (code) => {
  process.exit(code ?? 0);
});
