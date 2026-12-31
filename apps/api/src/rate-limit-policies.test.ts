import { describe, expect, it } from "vitest";
import { RATE_LIMIT_BINDINGS } from "./main.js";
import { COMUNIDAD_RATE_POLICIES } from "./modules/comunidad/http/routes.js";
import { CARTERA_RATE_POLICIES } from "./modules/cartera/http/routes.js";
import { GASTOS_RATE_POLICIES } from "./modules/gastos/http/routes.js";
import { GRUPO_RATE_POLICIES } from "./modules/grupo/http/routes.js";
import { GUARDADOS_RATE_POLICIES } from "./modules/guardados/http/routes.js";
import { IDENTIDAD_RATE_POLICIES } from "./modules/identidad/http/routes.js";
import { LUGARES_RATE_POLICIES } from "./modules/lugares/http/routes.js";
import { MEDIOS_RATE_POLICIES } from "./modules/medios/http/routes.js";
import { PERFIL_RATE_POLICIES } from "./modules/perfil/http/routes.js";
import { PLANES_RATE_POLICIES } from "./modules/planes/http/public-routes.js";
import { scaledLimit } from "./platform/rate-limit.js";

describe("rate-limit policies vs. Workers bindings", () => {
  it.each([
    ...Object.entries(IDENTIDAD_RATE_POLICIES),
    ...Object.entries(LUGARES_RATE_POLICIES),
    ...Object.entries(GRUPO_RATE_POLICIES),
    ...Object.entries(GASTOS_RATE_POLICIES),
    ...Object.entries(CARTERA_RATE_POLICIES),
    ...Object.entries(MEDIOS_RATE_POLICIES),
    ...Object.entries(PLANES_RATE_POLICIES),
    ...Object.entries(COMUNIDAD_RATE_POLICIES),
    ...Object.entries(PERFIL_RATE_POLICIES),
    ...Object.entries(GUARDADOS_RATE_POLICIES),
  ])("%s scales to a limit that has a binding", (_name, policy) => {
    const scaled = scaledLimit(policy.limit, policy.windowSeconds);
    expect(RATE_LIMIT_BINDINGS.map((b) => b.limit)).toContain(scaled);
  });
});
