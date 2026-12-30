import { defineConfig } from "drizzle-kit";

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/modules/*/infrastructure/schema.ts",
  out: "./drizzle",
  schemaFilter: [
    "sistema",
    "perfil",
    "soporte_legal",
    "viajes",
    "grupo",
    "notificaciones",
    "gastos",
    "cartera",
    "medios",
    "planes",
    "guardados",
    "comunidad",
  ],
  dbCredentials: { url: process.env.DATABASE_URL ?? "" },
});
