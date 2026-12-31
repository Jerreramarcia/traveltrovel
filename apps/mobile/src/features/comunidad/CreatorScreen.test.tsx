import { onlineManager } from "@tanstack/react-query";
import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import "../../lib/i18n";
import { setNetwork } from "../../lib/offlineTesting";
import { apiError, installFakeApi, reply } from "../../lib/testing";
import { CreatorScreen } from "./CreatorScreen";
import { CREATOR_ID, creatorFixture, LIST_ID, PLAN_ID, renderApp, USER_ID } from "./testing";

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

const BY_ID = `GET /v1/creadores/${CREATOR_ID}`;
const HIDE = `PUT /v1/creadores-ocultos/${CREATOR_ID}`;
const UNHIDE = `DELETE /v1/creadores-ocultos/${CREATOR_ID}`;

const plan = {
  id: PLAN_ID,
  title: "Roma en 2 días",
  city: "Roma",
  country: "IT",
  days: 2,
  stops: 8,
  categories: ["cultura"],
  author: {
    kind: "profile",
    name: "Lucía F.",
    profileLink: { username: "lucia.viaja", profileId: CREATOR_ID },
  },
  uses: 12,
  cover: null,
  featured: false,
  verified: false,
  rating: { average: null, count: 0 },
};

describe("CreatorScreen", () => {
  it("paints the initial, name, @user and city, bio, numbers, places, plans and public lists, without «Seguir»", async () => {
    installFakeApi({
      [BY_ID]: () =>
        reply(
          200,
          creatorFixture({
            counters: { plans: 2, travelers: 12 },
            places: { countries: 2, cities: 3 },
            plans: [plan] as never,
            lists: [{ id: LIST_ID, name: "Roma en tres cafés", cover: null, itemCount: 2 }],
          }),
        ),
    });
    await renderApp(<CreatorScreen creator={{ profileId: CREATOR_ID }} />);
    expect(await screen.findByRole("header", { name: "Lucía F." })).toBeTruthy();
    expect(screen.getByText("L")).toBeTruthy();
    expect(screen.getByText("@lucia.viaja · Valencia")).toBeTruthy();
    expect(screen.getByText("Cafés, mercados y miradores.")).toBeTruthy();
    expect(screen.getByText("planes")).toBeTruthy();
    expect(screen.getByText("viajeros")).toBeTruthy();
    expect(screen.getByText("12")).toBeTruthy();
    expect(screen.getByText("Dónde ha estado")).toBeTruthy();
    expect(screen.getByText("2 países · 3 ciudades")).toBeTruthy();
    expect(screen.getByText("Planes de Lucía F.")).toBeTruthy();
    expect(screen.getByText("Listas de Lucía F.")).toBeTruthy();
    expect(screen.queryByText(/Seguir/)).toBeNull();
    expect(screen.queryByRole("button", { name: /Seguir/ })).toBeNull();

    await fireEvent.press(screen.getByRole("button", { name: /^Roma en 2 días/ }));
    expect(mockRouter.push).toHaveBeenCalledWith(`/planes/${PLAN_ID}`);
    await fireEvent.press(screen.getByRole("button", { name: /^Roma en tres cafés/ }));
    expect(mockRouter.push).toHaveBeenCalledWith(`/listas/${LIST_ID}`);
  });

  it("without @user it paints neither the @ nor the city", async () => {
    installFakeApi({
      [BY_ID]: () => reply(200, creatorFixture({ username: null, city: "Valencia", bio: null })),
    });
    await renderApp(<CreatorScreen creator={{ profileId: CREATOR_ID }} />);
    expect(await screen.findByRole("header", { name: "Lucía F." })).toBeTruthy();
    expect(screen.queryByText(/@/)).toBeNull();
    expect(screen.queryByText(/Valencia/)).toBeNull();
    expect(screen.queryByText("Listas de Lucía F.")).toBeNull();
  });

  it("with no reviews it does not paint the rating; with some, «4,8 valoración»", async () => {
    installFakeApi({ [BY_ID]: () => reply(200, creatorFixture()) });
    const first = await renderApp(<CreatorScreen creator={{ profileId: CREATOR_ID }} />);
    // Un plan y ningún viajero: «1 plan», «0 viajeros».
    expect(await screen.findByText("plan")).toBeTruthy();
    expect(screen.getByText("viajeros")).toBeTruthy();
    expect(screen.queryByText("valoración")).toBeNull();
    await first.unmount();

    installFakeApi({
      [BY_ID]: () => reply(200, creatorFixture({ rating: { average: 4.75, count: 4 } })),
    });
    await renderApp(<CreatorScreen creator={{ profileId: CREATOR_ID }} />);
    expect(await screen.findByText("valoración")).toBeTruthy();
    expect(screen.getByText("4,8")).toBeTruthy();
  });

  it("with verified trips it says so and opens what «Plan probado» means", async () => {
    installFakeApi({ [BY_ID]: () => reply(200, creatorFixture({ verifiedTrips: 3 })) });
    await renderApp(<CreatorScreen creator={{ profileId: CREATOR_ID }} />);
    const line = await screen.findByRole("button", {
      name: "Plan probado. Ubicaciones verificadas con las fotos de sus 3 viajes.",
    });
    await fireEvent.press(line);
    expect(mockRouter.push).toHaveBeenCalledWith("/plan-probado");
  });

  it("asks for the page by @user", async () => {
    const calls = installFakeApi({
      "GET /v1/perfil/lucia.viaja": () => reply(200, creatorFixture()),
    });
    await renderApp(<CreatorScreen creator={{ username: "lucia.viaja" }} />);
    expect(await screen.findByRole("header", { name: "Lucía F." })).toBeTruthy();
    expect(calls.map((call) => call.key)).toContain("GET /v1/perfil/lucia.viaja");
  });

  it("someone without a page (a reviewer, say) gets a friendly text and «Volver»", async () => {
    installFakeApi({ [BY_ID]: () => apiError(404, "NOT_FOUND") });
    await renderApp(<CreatorScreen creator={{ profileId: CREATOR_ID }} />);
    expect(await screen.findByText("Esta persona no tiene página pública")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Reintentar" })).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Volver" }));
    expect(mockRouter.back).toHaveBeenCalled();
  });

  it("«Dejar de ver sus planes» hides them and refreshes Descubrir; «Volver a ver sus planes» undoes it", async () => {
    let hidden = false;
    const calls = installFakeApi({
      [BY_ID]: () => reply(200, creatorFixture({ hiddenByMe: hidden })),
      [HIDE]: () => {
        hidden = true;
        return reply(204);
      },
      [UNHIDE]: () => {
        hidden = false;
        return reply(204);
      },
    });
    const { client } = await renderApp(<CreatorScreen creator={{ profileId: CREATOR_ID }} />, {
      signedIn: true,
    });
    const discover = ["planes", USER_ID, "lista", { category: null }] as const;
    client.setQueryData(discover, { pages: [] });

    await fireEvent.press(await screen.findByRole("button", { name: "Más opciones" }));
    await fireEvent.press(screen.getByRole("menuitem", { name: "Dejar de ver sus planes" }));
    await waitFor(() => {
      expect(calls.some((call) => call.key === HIDE)).toBe(true);
    });
    await waitFor(() => {
      expect(client.getQueryState(discover)?.isInvalidated).toBe(true);
    });
    expect(await screen.findByText("No ves sus planes en Descubrir ni en Buscar.")).toBeTruthy();

    client.setQueryData(discover, { pages: [] });
    await fireEvent.press(screen.getByRole("button", { name: "Más opciones" }));
    await fireEvent.press(screen.getByRole("menuitem", { name: "Volver a ver sus planes" }));
    await waitFor(() => {
      expect(calls.some((call) => call.key === UNHIDE)).toBe(true);
    });
    await waitFor(() => {
      expect(client.getQueryState(discover)?.isInvalidated).toBe(true);
    });
    await waitFor(() => {
      expect(screen.queryByText("No ves sus planes en Descubrir ni en Buscar.")).toBeNull();
    });
  });

  it("without an account the page is seen, and hiding asks for one", async () => {
    const calls = installFakeApi({ [BY_ID]: () => reply(200, creatorFixture()) });
    await renderApp(<CreatorScreen creator={{ profileId: CREATOR_ID }} />);
    const menu = await screen.findByRole("button", { name: "Más opciones" });
    expect(menu.props.accessibilityState).toMatchObject({ expanded: false });
    await fireEvent.press(menu);
    expect(
      screen.getByRole("button", { name: "Más opciones" }).props.accessibilityState,
    ).toMatchObject({ expanded: true });
    await fireEvent.press(screen.getByRole("menuitem", { name: "Dejar de ver sus planes" }));
    expect(mockRouter.push).toHaveBeenCalledWith("/necesitas-cuenta?accion=ocultar");
    expect(calls.some((call) => call.key === HIDE)).toBe(false);
  });

  it("on my own page there is no menu", async () => {
    const calls = installFakeApi({
      [BY_ID]: () => reply(200, creatorFixture()),
      "GET /v1/perfil/yo": () => reply(200, { id: CREATOR_ID, preferences: {} }),
    });
    await renderApp(<CreatorScreen creator={{ profileId: CREATOR_ID }} />, { signedIn: true });
    expect(await screen.findByRole("header", { name: "Lucía F." })).toBeTruthy();
    await waitFor(() => {
      expect(calls.some((call) => call.key === "GET /v1/perfil/yo")).toBe(true);
    });
    await act(async () => {
      await new Promise<void>((resolve) => {
        setTimeout(resolve, 0);
      });
    });
    expect(screen.queryByRole("button", { name: "Más opciones" })).toBeNull();
  });
});
