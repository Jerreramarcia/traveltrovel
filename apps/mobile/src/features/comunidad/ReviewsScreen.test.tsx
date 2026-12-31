import { onlineManager } from "@tanstack/react-query";
import { fireEvent, screen, waitFor, within } from "@testing-library/react-native";
import "../../lib/i18n";
import { setNetwork } from "../../lib/offlineTesting";
import { installFakeApi, reply } from "../../lib/testing";
import { ReviewsScreen } from "./ReviewsScreen";
import {
  CREATOR_ID,
  PLAN_ID,
  permissionFixture,
  planReply,
  renderApp,
  reviewFixture,
  reviewId,
  reviewListFixture,
} from "./testing";

jest.mock("../../lib/api");
jest.mock("expo-secure-store", () =>
  jest
    .requireActual<typeof import("../../lib/secureStoreMock")>("../../lib/secureStoreMock")
    .secureStoreMock(),
);
const mockRouter = {
  push: jest.fn(),
  replace: jest.fn(),
  back: jest.fn(),
  dismissTo: jest.fn(),
  canGoBack: () => true,
};
jest.mock("expo-router", () => ({ useRouter: () => mockRouter }));

beforeEach(async () => {
  jest.clearAllMocks();
  await setNetwork({ online: true });
  onlineManager.setOnline(true);
});

const PLAN = `GET /v1/planes/${PLAN_ID}`;
const REVIEWS = `GET /v1/planes/${PLAN_ID}/resenas`;
const plan = () => reply(200, planReply());

describe("ReviewsScreen", () => {
  it("paints the summary with its bars and the reviews, and «Con fotos» asks for filter=photos", async () => {
    const calls = installFakeApi({
      [PLAN]: plan,
      [REVIEWS]: () =>
        reply(
          200,
          reviewListFixture([
            reviewFixture(1, {
              author: { name: "Lucía P.", profileLink: null },
              media: [{ id: reviewId(50), width: 800, height: 600 }],
            }),
            reviewFixture(2, { author: { name: "David R.", profileLink: null }, stars: 4 }),
          ]),
        ),
    });
    await renderApp(<ReviewsScreen planId={PLAN_ID} />);
    expect(await screen.findByText("Kioto en 3 días")).toBeTruthy();
    expect(await screen.findByText("Lucía P.")).toBeTruthy();
    expect(screen.getByText("David R.")).toBeTruthy();
    expect(screen.getByTestId("rating-bar-5")).toBeTruthy();
    expect(screen.getAllByText("oct 2026 · viajó con este plan")).toHaveLength(2);
    expect(calls.find((call) => call.key === REVIEWS)?.search).toContain("filter=all");

    await fireEvent.press(screen.getByRole("tab", { name: "Con fotos" }));
    await waitFor(() => {
      expect(
        calls.some((call) => call.key === REVIEWS && call.search.includes("filter=photos")),
      ).toBe(true);
    });
  });

  it("opens a review photo in the viewer", async () => {
    installFakeApi({
      [PLAN]: plan,
      [REVIEWS]: () =>
        reply(
          200,
          reviewListFixture([
            reviewFixture(1, { media: [{ id: reviewId(50), width: 800, height: 600 }] }),
          ]),
        ),
    });
    await renderApp(<ReviewsScreen planId={PLAN_ID} />);
    await fireEvent.press(
      await screen.findByRole("button", { name: "Foto 1 de la reseña de Ana G." }),
    );
    expect(mockRouter.push).toHaveBeenCalledWith(
      `/planes/${PLAN_ID}/foto/${reviewId(50)}?resena=${reviewId(1)}`,
    );
  });

  it("with permission the fixed button writes a review; with my review it edits it", async () => {
    let permission = permissionFixture({
      allowed: true,
      reason: null,
      trip: {
        tripId: "0190a000-0000-7000-8000-000000000001",
        startDate: "2026-10-14",
        endDate: "2026-10-17",
      },
    });
    installFakeApi({
      [PLAN]: plan,
      [REVIEWS]: () => reply(200, reviewListFixture([], { permission })),
    });
    const view = await renderApp(<ReviewsScreen planId={PLAN_ID} />, { signedIn: true });
    expect(await screen.findByText("Aún no hay reseñas.")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Escribir reseña" }));
    expect(mockRouter.push).toHaveBeenCalledWith(`/planes/${PLAN_ID}/valorar`);

    permission = permissionFixture({ reason: "already", myReviewId: reviewId(3) });
    await view.client.invalidateQueries();
    await fireEvent.press(await screen.findByRole("button", { name: "Editar tu reseña" }));
    expect(mockRouter.push).toHaveBeenCalledWith(
      `/planes/${PLAN_ID}/valorar?resena=${reviewId(3)}`,
    );
  });

  it("without having traveled it says who can review, and has no button", async () => {
    installFakeApi({
      [PLAN]: plan,
      [REVIEWS]: () =>
        reply(200, reviewListFixture([reviewFixture(1)], { permission: permissionFixture() })),
    });
    await renderApp(<ReviewsScreen planId={PLAN_ID} />, { signedIn: true });
    expect(
      await screen.findByText("Solo pueden reseñar quienes viajaron con este plan"),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Escribir reseña" })).toBeNull();
  });

  it("without an account, writing and the menu lead to «Crea tu cuenta»", async () => {
    installFakeApi({
      [PLAN]: plan,
      [REVIEWS]: () =>
        reply(
          200,
          reviewListFixture([reviewFixture(1)], {
            permission: permissionFixture({ reason: "no_session" }),
          }),
        ),
    });
    await renderApp(<ReviewsScreen planId={PLAN_ID} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Escribir reseña" }));
    expect(mockRouter.push).toHaveBeenLastCalledWith(
      `/necesitas-cuenta?planId=${PLAN_ID}&accion=valorar`,
    );
    await fireEvent.press(
      screen.getByRole("button", { name: "Más opciones de la reseña de Ana G." }),
    );
    await fireEvent.press(screen.getByRole("menuitem", { name: "Denunciar reseña" }));
    expect(mockRouter.push).toHaveBeenLastCalledWith(
      `/necesitas-cuenta?planId=${PLAN_ID}&accion=denunciar`,
    );
  });

  it("someone else's review: report it or stop seeing its author", async () => {
    const calls = installFakeApi({
      [PLAN]: plan,
      [REVIEWS]: () => reply(200, reviewListFixture([reviewFixture(1)])),
      [`PUT /v1/creadores-ocultos/${CREATOR_ID}`]: () => reply(204),
    });
    await renderApp(<ReviewsScreen planId={PLAN_ID} />, { signedIn: true });
    const menu = await screen.findByRole("button", { name: "Más opciones de la reseña de Ana G." });
    await fireEvent.press(menu);
    expect(screen.queryByRole("menuitem", { name: "Borrar" })).toBeNull();
    await fireEvent.press(screen.getByRole("menuitem", { name: "Denunciar reseña" }));
    expect(mockRouter.push).toHaveBeenCalledWith(
      `/planes/${PLAN_ID}/denunciar?target=review&id=${reviewId(1)}`,
    );

    await fireEvent.press(menu);
    await fireEvent.press(screen.getByRole("menuitem", { name: "Dejar de ver a Ana G." }));
    await waitFor(() => {
      expect(calls.some((call) => call.key === `PUT /v1/creadores-ocultos/${CREATOR_ID}`)).toBe(
        true,
      );
    });
    expect(await screen.findByText("Ya no verás planes ni reseñas de Ana G.")).toBeTruthy();
  });

  it("the author of a review opens their creator page", async () => {
    installFakeApi({
      [PLAN]: plan,
      [REVIEWS]: () =>
        reply(
          200,
          reviewListFixture([
            reviewFixture(1),
            reviewFixture(2, {
              author: {
                name: "Lucía F.",
                profileLink: { username: "lucia.viaja", profileId: CREATOR_ID },
              },
            }),
          ]),
        ),
    });
    await renderApp(<ReviewsScreen planId={PLAN_ID} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Ver el perfil de Ana G." }));
    expect(mockRouter.push).toHaveBeenCalledWith(`/creadores/${CREATOR_ID}`);
    await fireEvent.press(screen.getByRole("button", { name: "Ver el perfil de Lucía F." }));
    expect(mockRouter.push).toHaveBeenCalledWith("/perfil/lucia.viaja");
  });

  it("deleting my review asks first, and then asks for the list again", async () => {
    let reviews = [
      reviewFixture(1, { mine: true, author: { name: "Marta R.", profileLink: null } }),
    ];
    const calls = installFakeApi({
      [PLAN]: plan,
      [REVIEWS]: () => reply(200, reviewListFixture(reviews)),
      [`DELETE /v1/resenas/${reviewId(1)}`]: () => {
        reviews = [];
        return reply(204);
      },
    });
    await renderApp(<ReviewsScreen planId={PLAN_ID} />, { signedIn: true });
    await fireEvent.press(
      await screen.findByRole("button", { name: "Más opciones de la reseña de Marta R." }),
    );
    expect(screen.queryByRole("menuitem", { name: "Denunciar reseña" })).toBeNull();
    await fireEvent.press(screen.getByRole("menuitem", { name: "Editar" }));
    expect(mockRouter.push).toHaveBeenCalledWith(
      `/planes/${PLAN_ID}/valorar?resena=${reviewId(1)}`,
    );

    await fireEvent.press(
      screen.getByRole("button", { name: "Más opciones de la reseña de Marta R." }),
    );
    await fireEvent.press(screen.getByRole("menuitem", { name: "Borrar" }));
    expect(calls.some((call) => call.key.startsWith("DELETE"))).toBe(false);
    const dialog = await screen.findByText("¿Borrar tu reseña?");
    expect(dialog).toBeTruthy();
    const before = calls.filter((call) => call.key === REVIEWS).length;
    await fireEvent.press(screen.getByRole("button", { name: "Borrar" }));
    await waitFor(() => {
      expect(calls.some((call) => call.key === `DELETE /v1/resenas/${reviewId(1)}`)).toBe(true);
    });
    await waitFor(() => {
      expect(calls.filter((call) => call.key === REVIEWS).length).toBeGreaterThan(before);
    });
    expect(await screen.findByText("Aún no hay reseñas.")).toBeTruthy();
    expect(screen.getByText("Reseña borrada")).toBeTruthy();
  });

  it("asks for the next page at the end of the list", async () => {
    const calls = installFakeApi({
      [PLAN]: plan,
      [REVIEWS]: () => reply(200, reviewListFixture([reviewFixture(1)], { nextCursor: "c2" })),
    });
    await renderApp(<ReviewsScreen planId={PLAN_ID} />);
    const list = await screen.findByTestId("reviews-list");
    await within(list).findByText("Ana G.");
    await fireEvent(list, "endReached");
    await waitFor(() => {
      expect(calls.some((call) => call.key === REVIEWS && call.search.includes("cursor=c2"))).toBe(
        true,
      );
    });
  });
});
