import js from "@eslint/js";
import prettier from "eslint-config-prettier";
import globals from "globals";
import tseslint from "typescript-eslint";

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
