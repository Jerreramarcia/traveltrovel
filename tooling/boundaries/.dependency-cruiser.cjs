/**
 * Reglas de frontera (spec §7.6). Los patrones casan tanto con las rutas reales
 * (`apps/api/src/...`) como con las mismas rutas bajo `tooling/boundaries/fixtures/`,
 * por eso empiezan con `(?:^|/)`. Los grupos `$1` se rellenan con el módulo o feature
 * del `from`.
 */
const API_MODULE = "(?:^|/)apps/api/src/modules/";
const MOBILE_FEATURE = "(?:^|/)apps/mobile/src/features/";

/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: "domain-is-pure",
      comment: "domain/ solo puede importar su propio domain/ o @app/shared.",
      severity: "error",
      from: { path: `${API_MODULE}([^/]+)/domain/` },
      to: {
        pathNot: [`${API_MODULE}$1/domain/`, "^@app/shared(/|$)", "(?:^|/)packages/shared/"],
      },
    },
    {
      name: "application-no-outer-layers",
      comment: "application/ no puede importar infrastructure/ ni http/.",
      severity: "error",
      from: { path: `${API_MODULE}[^/]+/application/` },
      to: { path: `${API_MODULE}[^/]+/(infrastructure|http)/` },
    },
    {
      name: "http-no-infrastructure",
      comment: "http/ no puede importar infrastructure/.",
      severity: "error",
      from: { path: `${API_MODULE}[^/]+/http/` },
      to: { path: `${API_MODULE}[^/]+/infrastructure/` },
    },
    {
      name: "sdk-only-in-adapters",
      comment:
        "drizzle-orm, postgres, jose y @sentry/* solo en infrastructure/ y platform/. " +
        "Casa por nombre del paquete, así que también salta si no está instalado.",
      severity: "error",
      from: {
        path: "(?:^|/)apps/api/src/",
        pathNot: [`${API_MODULE}[^/]+/infrastructure/`, "(?:^|/)apps/api/src/platform/"],
      },
      to: { path: "(?:^|node_modules/)(drizzle-orm|postgres|jose|@sentry/[^/]+)(/|$)" },
    },
    {
      name: "module-public-api",
      comment: "Un módulo solo puede importar de otro su index.ts.",
      severity: "error",
      from: { path: `${API_MODULE}([^/]+)/` },
      to: {
        path: `${API_MODULE}[^/]+/`,
        pathNot: [`${API_MODULE}$1/`, `${API_MODULE}[^/]+/index\\.ts$`],
      },
    },
    {
      name: "platform-no-modules",
      comment: "platform/ no conoce los módulos de negocio.",
      severity: "error",
      from: { path: "(?:^|/)apps/api/src/platform/" },
      to: { path: `${API_MODULE}` },
    },
    {
      name: "mobile-feature-public-api",
      comment: "Una feature solo puede importar de otra su index.ts.",
      severity: "error",
      from: { path: `${MOBILE_FEATURE}([^/]+)/` },
      to: {
        path: `${MOBILE_FEATURE}[^/]+/`,
        pathNot: [`${MOBILE_FEATURE}$1/`, `${MOBILE_FEATURE}[^/]+/index\\.tsx?$`],
      },
    },
    {
      name: "mobile-ui-no-features",
      comment: "src/ui/ (piezas compartidas de la app) no puede importar de features/.",
      severity: "error",
      from: { path: "(?:^|/)apps/mobile/src/ui/" },
      to: { path: MOBILE_FEATURE },
    },
    {
      name: "mobile-no-api",
      comment: "La app móvil solo conoce la API a través de @app/contracts.",
      severity: "error",
      from: { path: "(?:^|/)apps/mobile/" },
      to: { path: ["(?:^|/)apps/api/", "^@app/api(/|$)"] },
    },
    {
      name: "mobile-contracts-client-only",
      comment:
        "La app móvil solo importa @app/contracts/client (cliente y tipos generados) y " +
        "@app/contracts/schemas (zod puro), " +
        "no la raíz del paquete (zod, hono) ni otros archivos de packages/contracts/src/.",
      severity: "error",
      from: { path: "(?:^|/)apps/mobile/" },
      to: {
        path: ["(?:^|/)packages/contracts/src/", "^@app/contracts$"],
        pathNot: [
          "(?:^|/)packages/contracts/src/(client|schemas)\\.ts$",
          "(?:^|/)packages/contracts/src/generated/",
        ],
      },
    },
    {
      name: "no-circular",
      comment: "Sin ciclos de importación.",
      severity: "error",
      from: {},
      to: { circular: true },
    },
  ],
  options: {
    tsPreCompilationDeps: true,
    doNotFollow: { path: "node_modules" },
    exclude: {
      path: [
        "(?:^|/)(dist|\\.expo|\\.wrangler|\\.turbo|generated)/",
        "(?:^|/)apps/mobile/(android|ios)/",
      ],
    },
    enhancedResolveOptions: {
      exportsFields: ["exports"],
      conditionNames: ["import", "require", "node", "default", "types"],
      extensions: [".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".json"],
    },
  },
};
