import base from "@app/config/eslint";

// worker-configuration.d.ts lo genera `wrangler types` (pnpm cf-typegen).
export default [{ ignores: ["worker-configuration.d.ts"] }, ...base];
