import type { DomainEvent } from "@app/shared";
import type { EligibleTrip } from "../application/ports.js";
import type { ModerationUseCaseDeps } from "../application/moderation-use-cases.js";
import type { ReviewUseCaseDeps } from "../application/review-use-cases.js";
import { InMemoryReportRepository } from "../infrastructure/in-memory-report-repository.js";
import { InMemoryReviewRepository } from "../infrastructure/in-memory-review-repository.js";
import {
  FakeAuthorNames,
  FakeEligibility,
  FakeModerationTargets,
  FakePlanStops,
  FakeReviewerCheck,
  FakePlanFacts,
  FakeProfileLinks,
  FakeReviewMediaStore,
} from "./fakes.js";

export const ANA = "10000000-0000-4000-8000-000000000001";
export const TOM = "10000000-0000-4000-8000-000000000002";
export const ZOE = "10000000-0000-4000-8000-000000000003";
export const LEO = "10000000-0000-4000-8000-000000000004";
export const TRIP = "20000000-0000-4000-8000-000000000001";
export const TRIP_2 = "20000000-0000-4000-8000-000000000002";
export const PLAN = "30000000-0000-4000-8000-000000000001";
export const HIDDEN_PLAN = "30000000-0000-4000-8000-000000000002";
export const PHOTO = "40000000-0000-4000-8000-000000000001";
export const PHOTO_2 = "40000000-0000-4000-8000-000000000002";

/** Las 12:00 del 20 de octubre de 2027 en UTC: el viaje a Tokio (14 a 17) ya ha empezado. */
export const NOW = Date.parse("2027-10-20T12:00:00Z");

export const tokyoTrip = (overrides: Partial<EligibleTrip> = {}): EligibleTrip => ({
  tripId: TRIP,
  startDate: "2027-10-14",
  endDate: "2027-10-17",
  timeZone: "Asia/Tokyo",
  role: "traveler",
  leftAt: null,
  planVersion: 2,
  ...overrides,
});

/** Zoe publicó `PLAN`; Ana y Tom viajaron con él; Leo no. */
export function setupComunidad() {
  const repo = new InMemoryReviewRepository();
  const eligibility = new FakeEligibility();
  const plans = new FakePlanFacts();
  const media = new FakeReviewMediaStore();
  const authors = new FakeAuthorNames({ [ANA]: "Ana", [TOM]: "Tom", [ZOE]: "Zoe", [LEO]: "Leo" });
  const links = new FakeProfileLinks();
  links.set(ANA, "ana");
  links.set(TOM, null);
  links.set(ZOE, "zoe");
  plans.set(PLAN, {
    authorProfileId: ZOE,
    visible: true,
    title: "Kioto en 3 días",
    publishedVersion: 2,
  });
  plans.set(HIDDEN_PLAN, {
    authorProfileId: ZOE,
    visible: false,
    title: "Oculto",
    publishedVersion: 1,
  });
  eligibility.set(ANA, PLAN, [tokyoTrip()]);
  eligibility.set(TOM, PLAN, [tokyoTrip()]);
  eligibility.set(ZOE, PLAN, [tokyoTrip({ role: "organizer" })]);
  media.addTripPhoto(ANA, TRIP, PHOTO);
  media.addTripPhoto(ANA, TRIP, PHOTO_2);
  const events: DomainEvent[] = [];
  let ids = 0;
  const clock = { now: NOW };
  const deps: ReviewUseCaseDeps = {
    repo,
    eligibility,
    plans,
    media,
    authors,
    links,
    events: {
      publish: (event) => {
        events.push(event);
        return Promise.resolve();
      },
    },
    newId: () => `50000000-0000-4000-8000-${String(++ids).padStart(12, "0")}`,
    now: () => new Date(clock.now),
  };
  return { deps, repo, eligibility, plans, media, authors, links, events, clock };
}

export const REVIEWER = "10000000-0000-4000-8000-0000000000aa";
export const LIST = "60000000-0000-4000-8000-000000000001";
export const MEDIA = "70000000-0000-4000-8000-000000000001";
export const STOP = "80000000-0000-4000-8000-000000000001";

/**
 * Lo de `setupComunidad` más denuncias: `PLAN` de Zoe (con la foto `MEDIA` y la insignia), la lista
 * pública `LIST` de Tom, la revisora `REVIEWER` y la parada `STOP` («Fushimi Inari») de `PLAN`.
 */
export function setupModeracion() {
  const base = setupComunidad();
  const reports = new InMemoryReportRepository();
  const targets = new FakeModerationTargets();
  const reviewers = new FakeReviewerCheck();
  const stops = new FakePlanStops();
  targets.addPlan(PLAN, {
    authorProfileId: ZOE,
    title: "Kioto en 3 días",
    verified: true,
    media: new Set([MEDIA]),
  });
  targets.addPlan(HIDDEN_PLAN, { authorProfileId: ZOE, title: "Oculto", visible: false });
  targets.addList(LIST, { ownerProfileId: TOM, name: "Japón", visible: true });
  reviewers.reviewers.add(REVIEWER);
  stops.set(PLAN, STOP, "Fushimi Inari");
  const logged: { message: string; error: string }[] = [];
  const deps: ModerationUseCaseDeps = {
    reports,
    reviews: base.repo,
    plans: base.plans,
    targets,
    reviewers,
    eligibility: base.eligibility,
    stops,
    events: base.deps.events,
    newId: () => base.deps.newId(),
    now: () => base.deps.now(),
    logger: {
      error: (message: string, context?: Record<string, unknown>) =>
        void logged.push({
          message,
          error: context?.error instanceof Error ? context.error.message : String(context?.error),
        }),
    },
  };
  return { ...base, reviewDeps: base.deps, deps, reports, targets, reviewers, stops, logged };
}
