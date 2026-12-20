// Prepara los secretos de autenticación sin mostrar ningún valor (ADR 0003).
//
//   node scripts/setup-auth-secrets.mjs <staging|production> <correo-de-servicio>
//     Da de alta en Neon Auth la cuenta de servicio con una contraseña aleatoria, le da el rol
//     `admin` y carga en el Worker AUTH_ADMIN_EMAIL, AUTH_ADMIN_PASSWORD y AUTH_STATE_SECRET.
//   node scripts/setup-auth-secrets.mjs ci
//     Carga en GitHub NEON_AUTH_URL_CI, NEON_AUTH_JWKS_URL_CI y DATABASE_URL_CI_AUTH (rama ci-auth).
//
// Lo ejecuta la persona dueña de las cuentas, con `neon`, `wrangler` y `gh` ya autenticados.
// La contraseña solo vive en memoria: si el alta falla después de crear la cuenta, se borra la
// cuenta en la consola de Neon y se vuelve a ejecutar.
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";

const PROJECT_ID = "ancient-darkness-69454865";
const REPO = "Jerreramarcia/traveltrovel";

const ENVS = {
  staging: {
    branch: "br-snowy-meadow-bglqp4rz",
    authUrl: "https://ep-round-math-bgztw49p.neonauth.c-9.eu-central-1.aws.neon.tech/neondb/auth",
    origin: "https://app-api-staging.jerreramarcia.workers.dev",
  },
  production: {
    branch: "br-divine-dew-bg6rlv5o",
    authUrl: "https://ep-late-dawn-bgie257w.neonauth.c-9.eu-central-1.aws.neon.tech/neondb/auth",
    origin: "https://app-api-production.jerreramarcia.workers.dev",
  },
};

const CI = {
  branch: "br-old-fog-bgpl38rm",
  authUrl: "https://ep-tiny-brook-bg9amils.neonauth.c-9.eu-central-1.aws.neon.tech/neondb/auth",
};

const isWindows = process.platform === "win32";

function fail(message) {
  console.error(`✗ ${message}`);
  process.exit(1);
}

/** Ejecuta un comando pasándole `input` por stdin; nunca lo muestra. Devuelve stdout. */
function run(cmd, args, { input, capture = false } = {}) {
  const result = spawnSync(cmd, args, {
    input,
    stdio: [input === undefined ? "ignore" : "pipe", capture ? "pipe" : "inherit", "inherit"],
    shell: isWindows,
    encoding: "utf8",
  });
  if (result.status !== 0) fail(`falló: ${cmd} ${args.slice(0, 4).join(" ")}…`);
  return capture ? result.stdout.trim() : "";
}

function putWorkerSecret(env, name, value) {
  run("pnpm", ["--filter", "@app/api", "exec", "wrangler", "secret", "put", name, "--env", env], {
    input: value,
  });
  console.log(`✓ ${name} cargado en el Worker de ${env}`);
}

function putGithubSecret(name, value) {
  run("gh", ["secret", "set", name, "-R", REPO], { input: value });
  console.log(`✓ ${name} cargado en GitHub`);
}

async function setupEnvironment(env, email) {
  const { branch, authUrl, origin } = ENVS[env];
  const password = randomBytes(24).toString("base64url");

  const res = await fetch(`${authUrl}/sign-up/email`, {
    method: "POST",
    headers: { "content-type": "application/json", origin },
    body: JSON.stringify({ name: "Cuenta de servicio", email, password }),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    fail(`el alta en Neon Auth (${env}) respondió ${res.status} ${body.code ?? ""}`.trim());
  }
  const { user } = await res.json();
  console.log(`✓ cuenta de servicio creada en ${env}`);

  run("neon", [
    "neon-auth",
    "user",
    "set-role",
    user.id,
    "--roles",
    "admin",
    "--project-id",
    PROJECT_ID,
    "--branch",
    branch,
  ]);
  console.log(`✓ rol admin asignado en ${env}`);

  putWorkerSecret(env, "AUTH_ADMIN_EMAIL", email);
  putWorkerSecret(env, "AUTH_ADMIN_PASSWORD", password);
  putWorkerSecret(env, "AUTH_STATE_SECRET", randomBytes(32).toString("base64url"));
}

function setupCi() {
  putGithubSecret("NEON_AUTH_URL_CI", CI.authUrl);
  putGithubSecret("NEON_AUTH_JWKS_URL_CI", `${CI.authUrl}/.well-known/jwks.json`);
  const url = run("neon", ["connection-string", CI.branch, "--project-id", PROJECT_ID], {
    capture: true,
  });
  if (!url.startsWith("postgres")) fail("neon no devolvió una cadena de conexión");
  putGithubSecret("DATABASE_URL_CI_AUTH", url);
}

const [target, email] = process.argv.slice(2);
if (target === "ci") {
  setupCi();
} else if (Object.hasOwn(ENVS, target ?? "") && email?.includes("@")) {
  await setupEnvironment(target, email);
} else {
  fail(
    "Uso: node scripts/setup-auth-secrets.mjs <staging|production> <correo-de-servicio>\n" +
      "     node scripts/setup-auth-secrets.mjs ci",
  );
}
