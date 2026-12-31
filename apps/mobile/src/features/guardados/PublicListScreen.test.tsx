import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import "../../lib/i18n";
import { apiError, installFakeApi, reply } from "../../lib/testing";
import { resetDisk, setNetwork } from "../../lib/offlineTesting";
import { PublicListScreen } from "./PublicListScreen";
import { listId, planFixture, planId, placeId, renderApp } from "./testing";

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
  resetDisk();
  await setNetwork({ online: true });
});

const OWNER_ID = "a3000000-0000-4000-8000-000000000001";
const LIST = `GET /v1/listas/${listId(1)}`;

const place = (n: number, plan: { id: string; title: string } | null) => ({
  id: placeId(n),
  name: n === 1 ? "Sant'Eustachio" : "Mercado de Testaccio",
  kind: "café",
  neighborhood: "Centro",
  lat: 41.9,
  lng: 12.47,
  planId: plan?.id ?? null,
  planTitle: plan?.title ?? null,
});

function publicList(username: string | null = "lucia.viaja") {
  const roma = planFixture(1, { title: "Roma en 2 días", city: "Roma" });
  return {
    id: listId(1),
    name: "Roma en tres cafés",
    cover: {
      id: "f6c00000-0000-4000-8000-000000000001",
      kind: "photo",
      width: 1600,
      height: 1200,
      position: 0,
      planId: planId(1),
    },
    owner: { name: "Lucía F.", profileLink: { username, profileId: OWNER_ID } },
    items: [
      { type: "plan", plan: roma },
      { type: "place", place: place(1, { id: planId(1), title: "Roma en 2 días" }) },
      { type: "place", place: place(2, null) },
    ],
  };
}

describe("PublicListScreen", () => {
  it("opens without an account: name, cover, owner and items", async () => {
    installFakeApi({ [LIST]: () => reply(200, publicList()) });
    await renderApp(<PublicListScreen listId={listId(1)} />);
    expect(await screen.findByRole("header", { name: "Roma en tres cafés" })).toBeTruthy();
    expect(screen.getByTestId("public-list-cover")).toBeTruthy();
    expect(screen.getByText("De Lucía F.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Editar" })).toBeNull();

    await fireEvent.press(screen.getByRole("button", { name: /^Roma en 2 días, Roma/ }));
    expect(mockRouter.push).toHaveBeenCalledWith(`/planes/${planId(1)}`);
    await fireEvent.press(screen.getByRole("button", { name: /^Sant'Eustachio/ }));
    expect(mockRouter.push).toHaveBeenLastCalledWith(`/planes/${planId(1)}`);
    expect(screen.getByText(/De Roma en 2 días/)).toBeTruthy();
    // El lugar cuyo plan ya no se ve sale, sin enlace.
    expect(screen.getByText("Mercado de Testaccio")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Mercado de Testaccio/ })).toBeNull();
  });

  it("the owner opens her page: by @user or, without it, by id", async () => {
    installFakeApi({ [LIST]: () => reply(200, publicList()) });
    const first = await renderApp(<PublicListScreen listId={listId(1)} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Ver el perfil de Lucía F." }));
    expect(mockRouter.push).toHaveBeenCalledWith("/perfil/lucia.viaja");
    await first.unmount();

    installFakeApi({ [LIST]: () => reply(200, publicList(null)) });
    await renderApp(<PublicListScreen listId={listId(1)} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Ver el perfil de Lucía F." }));
    expect(mockRouter.push).toHaveBeenLastCalledWith(`/creadores/${OWNER_ID}`);
  });

  it("its owner gets «Editar»", async () => {
    installFakeApi({
      [LIST]: () => reply(200, publicList()),
      "GET /v1/perfil/yo": () => reply(200, { id: OWNER_ID, preferences: {} }),
    });
    await renderApp(<PublicListScreen listId={listId(1)} />, { signedIn: true });
    await fireEvent.press(await screen.findByRole("button", { name: "Editar" }));
    expect(mockRouter.push).toHaveBeenCalledWith(`/guardados/listas/${listId(1)}/editar`);
  });

  it("someone else signed in does not get «Editar»", async () => {
    const calls = installFakeApi({
      [LIST]: () => reply(200, publicList()),
      "GET /v1/perfil/yo": () =>
        reply(200, { id: "5b0f2a0e-0000-4000-8000-000000000001", preferences: {} }),
    });
    await renderApp(<PublicListScreen listId={listId(1)} />, { signedIn: true });
    expect(await screen.findByRole("header", { name: "Roma en tres cafés" })).toBeTruthy();
    await waitFor(() => {
      expect(calls.some((call) => call.key === "GET /v1/perfil/yo")).toBe(true);
    });
    expect(screen.queryByRole("button", { name: "Editar" })).toBeNull();
  });

  it("when loading fails it offers to retry and to go back", async () => {
    installFakeApi({ [LIST]: () => apiError(500, "INTERNAL") });
    await renderApp(<PublicListScreen listId={listId(1)} />);
    expect(await screen.findByText("No hemos podido cargar la lista.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Reintentar" })).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Volver" }));
    expect(mockRouter.back).toHaveBeenCalled();
  });

  it("a list that is not public (or no longer exists) says so", async () => {
    installFakeApi({ [LIST]: () => apiError(404, "NOT_FOUND") });
    await renderApp(<PublicListScreen listId={listId(1)} />);
    expect(await screen.findByText("Esta lista ya no está")).toBeTruthy();
  });
});

describe("PublicListScreen · denunciar lista", () => {
  it("someone else's list has «Denunciar lista» in its menu", async () => {
    installFakeApi({
      [LIST]: () => reply(200, publicList()),
      "GET /v1/perfil/yo": () =>
        reply(200, { id: "5b0f2a0e-0000-4000-8000-000000000001", preferences: {} }),
    });
    await renderApp(<PublicListScreen listId={listId(1)} />, { signedIn: true });
    await fireEvent.press(await screen.findByRole("button", { name: "Más opciones de la lista" }));
    await fireEvent.press(screen.getByRole("menuitem", { name: "Denunciar lista" }));
    expect(mockRouter.push).toHaveBeenCalledWith(`/listas/${listId(1)}/denunciar`);
  });

  it("without a session it leads to «Crea tu cuenta»", async () => {
    installFakeApi({ [LIST]: () => reply(200, publicList()) });
    await renderApp(<PublicListScreen listId={listId(1)} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Más opciones de la lista" }));
    await fireEvent.press(screen.getByRole("menuitem", { name: "Denunciar lista" }));
    expect(mockRouter.push).toHaveBeenCalledWith("/necesitas-cuenta?accion=denunciar");
  });

  it("while my profile loads it offers neither «Editar» nor the menu to report it", async () => {
    let release: (response: Response) => void = () => undefined;
    installFakeApi({
      [LIST]: () => reply(200, publicList()),
      "GET /v1/perfil/yo": () =>
        new Promise<Response>((resolve) => {
          release = resolve;
        }),
    });
    await renderApp(<PublicListScreen listId={listId(1)} />, { signedIn: true });
    expect(await screen.findByRole("header", { name: "Roma en tres cafés" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Más opciones de la lista" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Editar" })).toBeNull();
    release(reply(200, { id: OWNER_ID, preferences: {} }));
    expect(await screen.findByRole("button", { name: "Editar" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Más opciones de la lista" })).toBeNull();
  });

  it("my own list has no menu to report it", async () => {
    installFakeApi({
      [LIST]: () => reply(200, publicList()),
      "GET /v1/perfil/yo": () => reply(200, { id: OWNER_ID, preferences: {} }),
    });
    await renderApp(<PublicListScreen listId={listId(1)} />, { signedIn: true });
    await screen.findByRole("button", { name: "Editar" });
    expect(screen.queryByRole("button", { name: "Más opciones de la lista" })).toBeNull();
  });
});
