import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { cruise, type ICruiseResult, type IConfiguration } from "dependency-cruiser";
import { beforeAll, describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const config = require("./.dependency-cruiser.cjs") as Required<
  Pick<IConfiguration, "forbidden" | "options">
>;

const API = "fixtures/apps/api/src";
const MOBILE = "fixtures/apps/mobile/src";

function ruleNames(result: ICruiseResult): string[] {
  return result.summary.violations.map((v) => v.rule.name);
}

function violationsFrom(result: ICruiseResult, path: string): string[] {
  return result.summary.violations.filter((v) => v.from === path).map((v) => v.rule.name);
}

describe("fronteras entre capas y módulos", () => {
  let result: ICruiseResult;

  beforeAll(async () => {
    const out = await cruise(
      ["fixtures"],
      {
        validate: true,
        ruleSet: { forbidden: config.forbidden },
        ...config.options,
        baseDir: fileURLToPath(new URL(".", import.meta.url)),
      },
      config.options.enhancedResolveOptions,
    );
    result = out.output as ICruiseResult;
  });

  it("detecta una violación de cada regla", () => {
    expect(ruleNames(result)).toEqual(
      expect.arrayContaining([
        "domain-is-pure",
        "application-no-outer-layers",
        "http-no-infrastructure",
        "sdk-only-in-adapters",
        "module-public-api",
        "platform-no-modules",
        "mobile-feature-public-api",
        "mobile-ui-no-features",
        "mobile-no-api",
        "mobile-contracts-client-only",
        "no-circular",
      ]),
    );
  });

  it("deja limpio el archivo sin violaciones", () => {
    expect(violationsFrom(result, `${API}/modules/a/domain/clean.ts`)).toEqual([]);
  });

  it.each([
    [`${API}/modules/a/domain/bad.ts`, "domain-is-pure"],
    [`${API}/modules/a/application/bad.ts`, "application-no-outer-layers"],
    [`${API}/modules/a/http/bad.ts`, "http-no-infrastructure"],
    [`${API}/modules/a/application/uses-sdk.ts`, "sdk-only-in-adapters"],
    [`${API}/modules/a/application/uses-jose.ts`, "sdk-only-in-adapters"],
    // drizzle-orm está instalado de verdad: el paquete resuelto no puede salir del grafo.
    [`${API}/modules/a/domain/uses-installed-pkg.ts`, "domain-is-pure"],
    [`${API}/modules/a/domain/uses-installed-pkg.ts`, "sdk-only-in-adapters"],
    [`${API}/modules/a/application/cross.ts`, "module-public-api"],
    [`${API}/platform/bad.ts`, "platform-no-modules"],
    [`${MOBILE}/features/a/bad.ts`, "mobile-feature-public-api"],
    [`${MOBILE}/ui/bad.ts`, "mobile-ui-no-features"],
    [`${MOBILE}/lib/bad-api.ts`, "mobile-no-api"],
    [`${MOBILE}/lib/bad-contracts-root.ts`, "mobile-contracts-client-only"],
    [`${MOBILE}/lib/bad-contracts-internal.ts`, "mobile-contracts-client-only"],
    [`${API}/modules/a/infrastructure/c1.ts`, "no-circular"],
  ])("%s rompe %s", (path, rule) => {
    expect(violationsFrom(result, path)).toContain(rule);
  });

  it("permite lo legítimo", () => {
    // SDK dentro de infrastructure/ y platform/, y un módulo importando el index.ts de otro.
    expect(violationsFrom(result, `${API}/modules/a/infrastructure/repo.ts`)).toEqual([]);
    expect(violationsFrom(result, `${API}/platform/db.ts`)).toEqual([]);
    expect(violationsFrom(result, `${API}/modules/a/application/cross-ok.ts`)).toEqual([]);
    // La app móvil puede importar @app/contracts/client.
    expect(violationsFrom(result, `${MOBILE}/lib/ok-contracts-client.ts`)).toEqual([]);
    // ...y @app/contracts/schemas (zod puro).
    expect(violationsFrom(result, `${MOBILE}/lib/ok-contracts-schemas.ts`)).toEqual([]);
  });
});
