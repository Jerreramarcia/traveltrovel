// Genera un AUTH_STATE_SECRET aleatorio (32 bytes) y lo carga en el Worker con
// `wrangler secret put`, sin mostrarlo. Uso: node scripts/set-auth-state-secret.mjs <staging|production>
// Lo ejecuta la persona dueña de la cuenta de Cloudflare; no se usa en CI.
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";

const env = process.argv[2];
if (env !== "staging" && env !== "production") {
  console.error("Uso: node scripts/set-auth-state-secret.mjs <staging|production>");
  process.exit(1);
}

const secret = randomBytes(32).toString("base64url");
const result = spawnSync(
  "pnpm",
  ["--filter", "@app/api", "exec", "wrangler", "secret", "put", "AUTH_STATE_SECRET", "--env", env],
  { input: secret, stdio: ["pipe", "inherit", "inherit"], shell: process.platform === "win32" },
);
process.exit(result.status ?? 1);
