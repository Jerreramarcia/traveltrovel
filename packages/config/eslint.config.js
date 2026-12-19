import js from "@eslint/js";
import prettier from "eslint-config-prettier";
import globals from "globals";
import tseslint from "typescript-eslint";

/**
 * Regla 7 del spec §7.6: solo el cliente tipado habla con la red. Los globs son
 * relativos a apps/mobile, así que su eslint.config.js la añade al final:
 *   import base, { mobileNoRawFetch } from "@app/config/eslint";
 *   export default [...base, ...mobileNoRawFetch];
 */
export const mobileNoRawFetch = [
  {
    files: ["src/**/*.{ts,tsx}", "app/**/*.{ts,tsx}"],
    ignores: ["src/lib/api.ts"],
    rules: {
      "no-restricted-globals": [
        "error",
        { name: "fetch", message: "Usa el cliente tipado de src/lib/api.ts." },
      ],
    },
  },
];

/**
 * Config de ESLint compartida. Cada paquete la importa y la extiende:
 *   import base from "@app/config/eslint";
 *   export default [...base];
 * Las reglas con tipos necesitan un tsconfig.json en el paquete que las usa.
 */
export default tseslint.config(
  { ignores: ["**/dist/**", "**/.expo/**", "**/.wrangler/**", "**/.turbo/**", "**/generated/**"] },
  js.configs.recommended,
  ...tseslint.configs.strictTypeChecked,
  {
    languageOptions: {
      globals: { ...globals.node },
      parserOptions: { projectService: true },
    },
    rules: {
      "@typescript-eslint/no-explicit-any": "error",
    },
  },
  {
    files: ["**/*.{js,cjs,mjs}"],
    ...tseslint.configs.disableTypeChecked,
  },
  prettier,
);
