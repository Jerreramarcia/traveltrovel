import type { MyPlan } from "../publish/api";
import { myPlan } from "../publish/testing";
import { mediaId, planDetailFixture, planId } from "../testing";
import type { ReviewPlan } from "./api";

// Datos de los tests de «Revisar planes». Se usan con `renderApp` y el servidor falso de `lib/testing`.

export const queued = (n: number, overrides: Partial<MyPlan> = {}): MyPlan =>
  myPlan({ id: planId(n), status: "in_review", draftStep: null, ...overrides });

/** El plan de la ficha de prueba, enviado: la foto 1 con permiso, la 2 difuminada. */
export function reviewFixture(): ReviewPlan {
  const plan = planDetailFixture();
  return {
    ...plan,
    selection: [],
    badge: { requested: false, current: false, evidence: null },
    media: plan.media.map((media) => ({
      ...media,
      people: media.id === mediaId(1) ? "permission" : media.id === mediaId(2) ? "blurred" : "none",
    })),
  };
}
