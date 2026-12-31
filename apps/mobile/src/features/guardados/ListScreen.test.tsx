import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import "../../lib/i18n";
import { installFakeApi, reply } from "../../lib/testing";
import { resetDisk, setNetwork } from "../../lib/offlineTesting";
import { ListScreen } from "./ListScreen";
import {
  itemId,
  listFixture,
  listId,
  placeFixture,
  placeId,
  TRIP_ID,
  planFixture,
  planId,
  renderApp,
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
  resetDisk();
  await setNetwork({ online: true });
});

const lisboa = planFixture(1, { title: "Lisboa en 3 días" });
const kioto = planFixture(2, { title: "Kioto en 4 días" });
const nishiki = placeFixture(1, { name: "Mercado de Nishiki" });
const base = `/v1/guardados/listas/${listId(1)}`;

function serve(
  extra: Record<string, () => Response | Promise<Response>> = {},
  list = listFixture(1, [{ plan: lisboa }, { place: nishiki }]),
) {
  return installFakeApi({
    [`GET ${base}`]: () => reply(200, list),
    "GET /v1/guardados/planes": () => reply(200, { plans: [lisboa, kioto] }),
    "GET /v1/guardados/lugares": () => reply(200, { places: [nishiki, placeFixture(2)] }),
    ...extra,
  });
}

describe("ListScreen", () => {
  it("shows the name, who sees it and the plans and places in it", async () => {
    serve();
    await renderApp(<ListScreen listId={listId(1)} />, { signedIn: true });
    expect(await screen.findByText("Lista 1")).toBeTruthy();
    expect(screen.getByText("Solo yo")).toBeTruthy();
    expect(screen.getByText("Lisboa en 3 días")).toBeTruthy();
    expect(screen.getByText("Mercado de Nishiki")).toBeTruthy();
  });

  it("says when it is a group list", async () => {
    serve({}, listFixture(1, [], { visibility: "trip", tripId: TRIP_ID }));
    await renderApp(<ListScreen listId={listId(1)} />, { signedIn: true });
    expect(await screen.findByText("Lista de grupo")).toBeTruthy();
    expect(screen.getByText("Esta lista está vacía.")).toBeTruthy();
  });

  it("says when it is public, and its link opens how others see it", async () => {
    serve({}, listFixture(1, [], { visibility: "public" }));
    await renderApp(<ListScreen listId={listId(1)} />, { signedIn: true });
    expect(await screen.findByText("Pública")).toBeTruthy();
    expect(screen.queryByText("Solo yo")).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Ver cómo la ven" }));
    expect(mockRouter.push).toHaveBeenCalledWith(`/listas/${listId(1)}`);
  });

  it("its creator edits its name and who sees it", async () => {
    serve();
    await renderApp(<ListScreen listId={listId(1)} />, { signedIn: true });
    await fireEvent.press(await screen.findByRole("button", { name: "Editar" }));
    expect(mockRouter.push).toHaveBeenCalledWith(`/guardados/listas/${listId(1)}/editar`);
  });

  it("someone who did not create it cannot edit it", async () => {
    serve({}, listFixture(1, [], { visibility: "trip", tripId: TRIP_ID, mine: false }));
    await renderApp(<ListScreen listId={listId(1)} />, { signedIn: true });
    expect(await screen.findByText("Lista de grupo")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Editar" })).toBeNull();
  });

  it("opens a plan or the plan of a place", async () => {
    serve();
    await renderApp(<ListScreen listId={listId(1)} />, { signedIn: true });
    await fireEvent.press(await screen.findByRole("button", { name: /^Lisboa en 3 días/ }));
    expect(mockRouter.push).toHaveBeenCalledWith(`/planes/${planId(1)}`);
    await fireEvent.press(screen.getByRole("button", { name: /^Mercado de Nishiki/ }));
    expect(mockRouter.push).toHaveBeenCalledWith(`/planes/${nishiki.planId}`);
  });

  it("takes an item out of the list", async () => {
    let list = listFixture(1, [{ plan: lisboa }, { place: nishiki }]);
    const calls = serve({
      [`GET ${base}`]: () => reply(200, list),
      [`DELETE ${base}/elementos/${itemId(1)}`]: () => {
        list = { ...list, items: list.items.filter((item) => item.id !== itemId(1)) };
        return reply(204);
      },
    });
    await renderApp(<ListScreen listId={listId(1)} />, { signedIn: true });
    await fireEvent.press(
      await screen.findByRole("button", { name: "Quitar Lisboa en 3 días de la lista" }),
    );
    await waitFor(() => {
      expect(screen.queryByText("Lisboa en 3 días")).toBeNull();
    });
    expect(calls.map((call) => call.key)).toContain(`DELETE ${base}/elementos/${itemId(1)}`);
  });

  it("adds a saved plan or place that is not in the list yet", async () => {
    const calls = serve({
      [`POST ${base}/elementos`]: () => reply(201, { id: itemId(9), plan: kioto, place: null }),
    });
    await renderApp(<ListScreen listId={listId(1)} />, { signedIn: true });
    await fireEvent.press(await screen.findByRole("button", { name: "Añadir" }));
    // Lo que ya está en la lista no se ofrece otra vez.
    expect(await screen.findByRole("button", { name: "Añadir Kioto en 4 días" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Añadir Lisboa en 3 días" })).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Añadir Kioto en 4 días" }));
    await waitFor(() => {
      expect(calls.find((call) => call.key === `POST ${base}/elementos`)?.body).toEqual({
        planId: planId(2),
      });
    });
    await fireEvent.press(screen.getByRole("button", { name: "Añadir Lugar 2" }));
    await waitFor(() => {
      expect(
        calls.filter((call) => call.key === `POST ${base}/elementos`).map((call) => call.body),
      ).toContainEqual({ placeId: placeId(2) });
    });
  });

  it("deletes the list after confirming, and goes back to Listas", async () => {
    const calls = serve({ [`DELETE ${base}`]: () => reply(204) });
    await renderApp(<ListScreen listId={listId(1)} />, { signedIn: true });
    await fireEvent.press(await screen.findByRole("button", { name: "Eliminar lista" }));
    expect(await screen.findByText("¿Eliminar la lista?")).toBeTruthy();
    expect(calls.some((call) => call.key === `DELETE ${base}`)).toBe(false);
    await fireEvent.press(screen.getByRole("button", { name: "Eliminar" }));
    await waitFor(() => {
      expect(mockRouter.dismissTo).toHaveBeenCalledWith("/guardados?pestana=listas");
    });
  });

  it("when someone who is not the creator tries to delete, it says only the creator can", async () => {
    serve({
      [`DELETE ${base}`]: () => reply(403, { error: { code: "FORBIDDEN", message: "" } }),
    });
    await renderApp(<ListScreen listId={listId(1)} />, { signedIn: true });
    await fireEvent.press(await screen.findByRole("button", { name: "Eliminar lista" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Eliminar" }));
    expect(await screen.findByText("Solo quien creó la lista puede eliminarla.")).toBeTruthy();
    expect(mockRouter.dismissTo).not.toHaveBeenCalled();
  });

  it("someone who is not the creator is not offered «Eliminar lista»", async () => {
    serve(
      {},
      listFixture(1, [{ plan: lisboa }], { visibility: "trip", tripId: TRIP_ID, mine: false }),
    );
    await renderApp(<ListScreen listId={listId(1)} />, { signedIn: true });
    expect(await screen.findByText("Lisboa en 3 días")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Añadir" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Eliminar lista" })).toBeNull();
  });

  it("the error of a failed change goes away after the next one works", async () => {
    let failing = true;
    serve({
      [`DELETE ${base}/elementos/${itemId(1)}`]: () =>
        failing ? reply(500, { error: { code: "INTERNAL", message: "" } }) : reply(204),
    });
    await renderApp(<ListScreen listId={listId(1)} />, { signedIn: true });
    await fireEvent.press(
      await screen.findByRole("button", { name: "Quitar Lisboa en 3 días de la lista" }),
    );
    expect(await screen.findByRole("alert")).toBeTruthy();
    failing = false;
    await fireEvent.press(
      screen.getByRole("button", { name: "Quitar Lisboa en 3 días de la lista" }),
    );
    await waitFor(() => {
      expect(screen.queryByRole("alert")).toBeNull();
    });
  });

  it("does not offer a place that a group mate already added (their copy is another row)", async () => {
    const theirs = placeFixture(7, {
      name: nishiki.name,
      planId: nishiki.planId,
      lat: nishiki.lat,
      lng: nishiki.lng,
    });
    serve(
      {},
      listFixture(1, [{ place: theirs }], { visibility: "trip", tripId: TRIP_ID, mine: false }),
    );
    await renderApp(<ListScreen listId={listId(1)} />, { signedIn: true });
    await fireEvent.press(await screen.findByRole("button", { name: "Añadir" }));
    expect(await screen.findByRole("button", { name: "Añadir Lugar 2" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Añadir Mercado de Nishiki" })).toBeNull();
  });

  it("a list that is gone says so", async () => {
    installFakeApi({
      [`GET ${base}`]: () => reply(404, { error: { code: "NOT_FOUND", message: "" } }),
    });
    await renderApp(<ListScreen listId={listId(1)} />, { signedIn: true });
    expect(await screen.findByText("Esta lista ya no está")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Volver a Guardados" }));
    expect(mockRouter.dismissTo).toHaveBeenCalledWith("/guardados?pestana=listas");
  });
});
