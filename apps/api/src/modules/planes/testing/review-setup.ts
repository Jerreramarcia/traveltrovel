import type { DomainEvent } from "@app/shared";
import { createEventBus, type EventBus } from "../../../platform/events.js";
import { createDraft, getDraft, saveDraft, submitDraft } from "../application/draft-use-cases.js";
import type { ReviewDeps } from "../application/review-use-cases.js";
import { ANA, setupDraft } from "./draft-setup.js";

export { ANA, BEA, TOM, TRIP } from "./draft-setup.js";
/** Una cuenta revisora distinta del autor. */
export const REVIEWER = "00000000-0000-7000-8d05-00000000a0e1";

/** `setupDraft` con bus de eventos (guarda lo publicado) y una cuenta revisora. */
export function setupReview() {
  const base = setupDraft();
  const events = createEventBus();
  const published: DomainEvent[] = [];
  const bus: EventBus = {
    publish: (e) => {
      published.push(e);
      return events.publish(e);
    },
    subscribe: <E extends DomainEvent>(type: E["type"], handler: (e: E) => Promise<void>) => {
      events.subscribe<E>(type, handler);
    },
  };
  const deps: ReviewDeps = { ...base.deps, events: bus };
  void base.plans.addReviewer(REVIEWER);
  return { ...base, deps, published };
}

/** Crea un plan desde el viaje, lo completa y lo envía a revisión: devuelve su id. */
export async function submitted(deps: ReviewDeps, who = ANA): Promise<string> {
  const created = await createDraft(deps, who, "00000000-0000-7000-8d05-0000000000f1");
  return resubmit(deps, who, created.planId);
}

/** Como `submitted`, pidiendo la insignia «Plan probado». */
export async function submittedWithBadge(deps: ReviewDeps, who = ANA): Promise<string> {
  const created = await createDraft(deps, who, "00000000-0000-7000-8d05-0000000000f1");
  return resubmit(deps, who, created.planId, { badgeRequested: true });
}

/**
 * Completa el borrador en curso y lo envía (sirve para el primer envío y para los siguientes). Con
 * `badgeRequested`, la versión pide (o no) la insignia; sin él, se queda lo que tenía el borrador.
 */
export async function resubmit(
  deps: ReviewDeps,
  who: string,
  planId: string,
  options: { badgeRequested?: boolean } = {},
): Promise<string> {
  const draft = await getDraft(deps, who, planId);
  await saveDraft(deps, who, planId, {
    ...(options.badgeRequested === undefined ? {} : { badgeRequested: options.badgeRequested }),
    step: 4,
    peopleConfirmed: draft.peopleConfirmed,
    selection: draft.selection,
    details: {
      ...draft.details,
      summary: "Tres días entre miradores, tascas y tranvías antiguos.",
      categories: ["cultura"],
      tips: ["Lleva calzado cómodo.", "Compra el bono de transporte.", "Madruga."],
    },
    itinerary: draft.itinerary.map((d) => ({
      ...d,
      stops: d.stops.map((s) => ({
        ...s,
        time: s.time ?? "11:00",
        priceLevel: s.priceLevel ?? "€€",
      })),
    })),
  });
  await submitDraft(deps, who, planId, { confirmed: true });
  return planId;
}
