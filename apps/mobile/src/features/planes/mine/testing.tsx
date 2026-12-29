import type { MyPlan } from "../publish/api";
import { myPlan } from "../publish/testing";
import { planId, stopId } from "../testing";

// Datos de los tests de «Mis planes». Se usan con `renderApp` y el servidor falso de `lib/testing`.

export const serveMine = (...plans: MyPlan[]) => ({
  "GET /v1/mis-planes": () =>
    new Response(JSON.stringify({ plans }), { headers: { "Content-Type": "application/json" } }),
});

export const published = (overrides: Partial<MyPlan> = {}): MyPlan =>
  myPlan({ status: "published", draftStep: null, publishedVersion: 1, ...overrides });

/** Rechazado: falta un precio (parada 1) y una foto no parece suya. */
export const rejected = (overrides: Partial<MyPlan> = {}): MyPlan =>
  myPlan({
    id: planId(1),
    title: "Granada en un finde",
    status: "rejected",
    draftStep: 4,
    rejection: {
      reasons: [
        { reason: "missing_prices", stopIds: [stopId(1)] },
        { reason: "photos_not_own", mediaIds: ["f6c00000-0001-4000-8000-000000000003"] },
      ],
      note: "La entrada cuesta dinero.",
      at: "2026-11-03T12:00:00.000Z",
    },
    ...overrides,
  });
