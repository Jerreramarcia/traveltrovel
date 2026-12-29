// Da o quita la cuenta revisora de planes. Es la única forma: la app no tiene ninguna ruta para ello.
// Compone las APIs públicas de `identidad` (cuenta por correo), `perfil` (perfil de esa cuenta) y
// `planes` (la lista de revisores), por eso vive aquí y no dentro de un módulo.
// Uso: pnpm --filter @app/api set-reviewer <correo> <true|false>   (contra DATABASE_URL)
import { NeonUserDirectory } from "../modules/identidad/index.js";
import { DrizzleProfileRepository } from "../modules/perfil/index.js";
import { DrizzlePlanRepository, setReviewer } from "../modules/planes/index.js";
import { createDb } from "../platform/db.js";

const databaseUrl = process.env.DATABASE_URL;
const [email, on] = process.argv.slice(2);
if (!databaseUrl || !email || (on !== "true" && on !== "false")) {
  console.error("Uso: DATABASE_URL=... pnpm --filter @app/api set-reviewer <correo> <true|false>");
  process.exit(1);
}

const conn = createDb(databaseUrl);
let code = 0;
try {
  const users = new NeonUserDirectory(conn.db);
  const profiles = new DrizzleProfileRepository(conn.db);
  await setReviewer(
    {
      plans: new DrizzlePlanRepository(conn.db),
      profiles: {
        async findAccountByEmail(address) {
          const user = await users.findByEmail(address);
          if (user === null) return null;
          const profile = await profiles.findByAuthId(user.authId);
          return profile && profile.deletedAt === null
            ? { profileId: profile.id, emailVerified: user.emailVerified }
            : null;
        },
      },
    },
    email,
    on === "true",
  );
  console.log(`${email}: ${on === "true" ? "ya es cuenta revisora" : "ya no es cuenta revisora"}`);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  code = 1;
} finally {
  await conn.close();
}
process.exit(code);
