import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react-native";
import type { ReactElement, ReactNode } from "react";
import { sessionStore } from "../../lib/session";
import { ToastProvider } from "../../lib/toast";
import { sessionFixture } from "../../lib/testing";
import { SessionProvider } from "../identidad";
import type { Photo } from "../medios";
import type {
  CreatorPage,
  ModerationItem,
  PublicList,
  Review,
  ReviewList,
  ReviewPermission,
} from "./api";

// Datos de los tests de comunidad. Requieren `jest.mock("../../lib/api")` y un almacén seguro en
// memoria (`secureStoreMock`).

export const USER_ID = sessionFixture().user.id;
export const PLAN_ID = "f6a00000-0000-4000-8000-000000000001";
export const TRIP_ID = "0190a000-0000-7000-8000-000000000001";
export const CREATOR_ID = "a3000000-0000-4000-8000-000000000001";
export const LIST_ID = "f6e00000-0002-4000-8000-000000000001";
export const reviewId = (n: number) => `f7100000-0000-4000-8000-${String(n).padStart(12, "0")}`;

export const tripPhotoId = (n: number) => `f3000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

/** Una foto del álbum del viaje con el que se usó el plan. */
export function tripPhotoFixture(n: number, overrides: Partial<Photo> = {}): Photo {
  return {
    id: tripPhotoId(n),
    tripId: TRIP_ID,
    dayNumber: 1,
    stopId: null,
    takenAt: null,
    width: 1600,
    height: 1200,
    uploadedBy: { name: "Marta R." },
    mine: true,
    private: false,
    createdAt: "2026-10-14T10:00:00.000Z",
    ...overrides,
  };
}

/** Crea un `QueryClient` sin reintentos y el envoltorio con la sesión, para `renderHook`. */
export function testClient() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <SessionProvider>{children}</SessionProvider>
    </QueryClientProvider>
  );
  return { client, wrapper };
}

/** Deja la sesión guardada (`signedIn`) o sin sesión antes de pintar. */
export async function setSession(signedIn: boolean) {
  await sessionStore.clear();
  if (signedIn) await sessionStore.save(sessionFixture());
}

/** Pinta `ui` sin sesión (o con ella, `signedIn`), con react-query sin reintentos. */
export async function renderApp(ui: ReactElement, { signedIn = false } = {}) {
  await setSession(signedIn);
  const { client, wrapper: Wrapper } = testClient();
  const view = await render(
    <Wrapper>
      <ToastProvider>{ui}</ToastProvider>
    </Wrapper>,
  );
  return { ...view, client };
}

/**
 * Lo que las pantallas de comunidad leen de la ficha del plan (la API da más): su id, título y autor.
 */
export function planReply(overrides: Record<string, unknown> = {}) {
  return {
    id: PLAN_ID,
    title: "Kioto en 3 días",
    city: "Kioto",
    author: { kind: "profile", name: "Marta R.", profileLink: null },
    ...overrides,
  };
}

/** Una reseña de Ana: 5 estrellas, «Horarios exactos», con texto y sin fotos. */
export function reviewFixture(n: number, overrides: Partial<Review> = {}): Review {
  return {
    id: reviewId(n),
    planId: PLAN_ID,
    author: { name: "Ana G.", profileLink: { username: null, profileId: CREATOR_ID } },
    stars: 5,
    tags: ["exact_times"],
    text: "Los horarios están clavados.",
    media: [],
    tripMonth: "2026-10",
    edited: false,
    mine: false,
    createdAt: "2026-10-20T10:00:00.000Z",
    ...overrides,
  };
}

/** Sin permiso por no haber viajado con el plan. */
export function permissionFixture(overrides: Partial<ReviewPermission> = {}): ReviewPermission {
  return {
    allowed: false,
    reason: "not_traveled",
    trip: null,
    trips: [],
    myReviewId: null,
    ...overrides,
  };
}

/** Una página de reseñas con su resumen calculado con ellas. */
export function reviewListFixture(
  reviews: Review[],
  overrides: Partial<Omit<ReviewList, "reviews">> = {},
): ReviewList {
  const histogram = { "1": 0, "2": 0, "3": 0, "4": 0, "5": 0 };
  for (const review of reviews) histogram[String(review.stars) as keyof typeof histogram] += 1;
  const average =
    reviews.length === 0
      ? null
      : reviews.reduce((sum, review) => sum + review.stars, 0) / reviews.length;
  return {
    summary: { average, count: reviews.length, histogram },
    permission: permissionFixture(),
    reviews,
    nextCursor: null,
    ...overrides,
  };
}

/** Lucía, con «Perfil público» y un plan sin reseñas. */
export function creatorFixture(overrides: Partial<CreatorPage> = {}): CreatorPage {
  return {
    profileId: CREATOR_ID,
    name: "Lucía F.",
    initial: "L",
    username: "lucia.viaja",
    city: "Valencia",
    bio: "Cafés, mercados y miradores.",
    counters: { plans: 1, travelers: 0 },
    rating: { average: null, count: 0 },
    verifiedTrips: null,
    places: { countries: 1, cities: 1 },
    plans: [],
    lists: [],
    hiddenByMe: false,
    ...overrides,
  };
}

export function publicListFixture(overrides: Partial<PublicList> = {}): PublicList {
  return {
    id: LIST_ID,
    name: "Roma en tres cafés",
    cover: null,
    owner: { name: "Lucía F.", profileLink: { username: "lucia.viaja", profileId: CREATOR_ID } },
    items: [],
    ...overrides,
  };
}

export function moderationItemFixture(overrides: Partial<ModerationItem> = {}): ModerationItem {
  return {
    targetKey: `review:${reviewId(1)}`,
    targetType: "review",
    targetId: reviewId(1),
    planId: PLAN_ID,
    preview: "Los horarios están clavados.",
    count: 2,
    reasons: [{ reason: "spam", count: 2 }],
    texts: [],
    firstAt: "2026-10-21T10:00:00.000Z",
    ...overrides,
  };
}
