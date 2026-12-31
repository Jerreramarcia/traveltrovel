import type { SavedUseCaseDeps } from "../application/use-cases.js";
import { InMemorySavedRepository } from "../infrastructure/in-memory-saved-repository.js";
import { FakeListOwners, FakePlanSource, FakeTripMembers } from "./fakes.js";

export const ANA = "10000000-0000-4000-8000-000000000001";
export const TOM = "10000000-0000-4000-8000-000000000002";
export const ZED = "10000000-0000-4000-8000-000000000003";
export const TRIP = "20000000-0000-4000-8000-000000000001";
export const PLAN = "30000000-0000-4000-8000-000000000001";
export const PLAN_2 = "30000000-0000-4000-8000-000000000002";
export const PLAN_3 = "30000000-0000-4000-8000-000000000003";
export const STOP = "40000000-0000-4000-8000-000000000001";
export const STOP_2 = "40000000-0000-4000-8000-000000000002";

export function planCard(id = PLAN, title = "Lisboa en 3 días") {
  return {
    summary: {
      id,
      title,
      city: "Lisboa",
      country: "Portugal",
      days: 3,
      stops: 2,
      categories: ["cultura" as const],
      author: { kind: "app" as const, name: "TravelTrovel", profileLink: null },
      uses: 0,
      cover: null,
      featured: false,
      verified: false,
      rating: { average: null, count: 0 },
    },
    stops: [
      {
        id: STOP,
        originStopId: STOP,
        name: "Miradouro da Graça",
        kind: "mirador",
        neighborhood: "Graça",
        lat: 38.7167,
        lng: -9.1303,
      },
      {
        id: STOP_2,
        originStopId: STOP_2,
        name: "Time Out Market",
        kind: "mercado",
        neighborhood: "Cais do Sodré",
        lat: 38.7066,
        lng: -9.1459,
      },
    ],
  };
}

export function setupGuardados() {
  const repo = new InMemorySavedRepository();
  const members = new FakeTripMembers();
  const plans = new FakePlanSource();
  plans.add(planCard());
  plans.add(planCard(PLAN_2, "Oporto"));
  members.add(TRIP, ANA);
  members.add(TRIP, TOM);
  // Ana tiene «Perfil público»; Tom, no.
  const owners = new FakeListOwners();
  owners.set(ANA, { name: "Ana", username: "ana" });
  owners.set(TOM, { name: "Tom", username: null });
  let ids = 0;
  let clock = Date.parse("2026-12-20T12:00:00Z");
  const deps: SavedUseCaseDeps = {
    repo,
    members,
    plans,
    owners,
    newId: () => `50000000-0000-4000-8000-${String(++ids).padStart(12, "0")}`,
    now: () => new Date((clock += 1000)),
  };
  return { deps, repo, members, plans, owners };
}
