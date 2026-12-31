import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import "../../lib/i18n";
import { apiError, installFakeApi, reply } from "../../lib/testing";
import { resetDisk, setNetwork } from "../../lib/offlineTesting";
import { NewListScreen } from "./NewListScreen";
import { listFixture, listId, TRIP_ID, renderApp, tripSummaryFixture } from "./testing";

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

const trips = [
  tripSummaryFixture(TRIP_ID, "Kioto"),
  tripSummaryFixture("0190a000-0000-7000-8000-000000000002", "Roma", true),
];

/** Lo que la pantalla lee de mi perfil: si «Perfil público» está encendido. */
const myProfile = (publicProfile: boolean) => ({
  id: "5b0f2a0e-0000-4000-8000-000000000001",
  preferences: { privacy: { publicProfile } },
});

function serve(extra: Record<string, () => Response | Promise<Response>> = {}) {
  return installFakeApi({
    "GET /v1/viajes": () => reply(200, { trips }),
    "GET /v1/perfil/yo": () => reply(200, myProfile(false)),
    "POST /v1/guardados/listas": () => reply(201, listFixture(1)),
    ...extra,
  });
}

describe("NewListScreen", () => {
  it("offers «Solo yo» (chosen), «Con mi grupo de viaje» and «Pública en mi perfil»", async () => {
    serve();
    await renderApp(<NewListScreen />, { signedIn: true });
    expect(screen.getByText("Nueva lista")).toBeTruthy();
    expect(screen.getByRole("radio", { name: /Solo yo/ }).props.accessibilityState).toMatchObject({
      checked: true,
    });
    expect(screen.getByText("Nadie más la verá")).toBeTruthy();
    expect(screen.getByRole("radio", { name: /Con mi grupo de viaje/ })).toBeTruthy();
    expect(screen.getByText("Podrán añadir planes y lugares")).toBeTruthy();
    expect(screen.getByRole("radio", { name: /Pública en mi perfil/ })).toBeTruthy();
    expect(screen.getByText("Cualquiera puede verla")).toBeTruthy();
  });

  it("needs a name to create", async () => {
    const calls = serve();
    await renderApp(<NewListScreen />, { signedIn: true });
    await fireEvent.press(screen.getByRole("button", { name: "Crear lista" }));
    expect(calls.some((call) => call.key === "POST /v1/guardados/listas")).toBe(false);
  });

  it("creates a list only for me and goes back to the lists tab", async () => {
    const calls = serve();
    await renderApp(<NewListScreen />, { signedIn: true });
    await fireEvent.changeText(screen.getByLabelText("Nombre"), "  Japón 2027 ");
    await fireEvent.press(screen.getByRole("button", { name: "Crear lista" }));
    await waitFor(() => {
      expect(mockRouter.dismissTo).toHaveBeenCalledWith("/guardados?pestana=listas");
    });
    expect(calls.find((call) => call.key === "POST /v1/guardados/listas")?.body).toEqual({
      name: "Japón 2027",
      visibility: "private",
      tripId: null,
    });
  });

  it("a group list asks for a trip (not the archived ones) and sends it", async () => {
    const calls = serve();
    await renderApp(<NewListScreen />, { signedIn: true });
    await fireEvent.changeText(screen.getByLabelText("Nombre"), "Comer en Kioto");
    await fireEvent.press(screen.getByRole("radio", { name: /Con mi grupo de viaje/ }));
    expect(await screen.findByText("Elige el viaje")).toBeTruthy();
    expect(screen.queryByText("Roma")).toBeNull();
    // Sin elegir viaje no se crea.
    await fireEvent.press(screen.getByRole("button", { name: "Crear lista" }));
    expect(calls.some((call) => call.key === "POST /v1/guardados/listas")).toBe(false);
    await fireEvent.press(screen.getByRole("radio", { name: "Kioto" }));
    await fireEvent.press(screen.getByRole("button", { name: "Crear lista" }));
    await waitFor(() => {
      expect(mockRouter.dismissTo).toHaveBeenCalledWith("/guardados?pestana=listas");
    });
    expect(calls.find((call) => call.key === "POST /v1/guardados/listas")?.body).toEqual({
      name: "Comer en Kioto",
      visibility: "trip",
      tripId: TRIP_ID,
    });
  });

  it("without trips it says there is nothing to share with", async () => {
    serve({ "GET /v1/viajes": () => reply(200, { trips: [] }) });
    await renderApp(<NewListScreen />, { signedIn: true });
    await fireEvent.press(screen.getByRole("radio", { name: /Con mi grupo de viaje/ }));
    expect(await screen.findByText("Aún no tienes viajes para compartir una lista.")).toBeTruthy();
  });

  it("when creating fails it says so and keeps the form", async () => {
    serve({
      "POST /v1/guardados/listas": () => reply(500, { error: { code: "INTERNAL", message: "" } }),
    });
    await renderApp(<NewListScreen />, { signedIn: true });
    await fireEvent.changeText(screen.getByLabelText("Nombre"), "Japón");
    await fireEvent.press(screen.getByRole("button", { name: "Crear lista" }));
    expect(
      await screen.findByText("No hemos podido crear la lista. Inténtalo de nuevo."),
    ).toBeTruthy();
    expect(mockRouter.dismissTo).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Nombre").props.value).toBe("Japón");
  });

  it("a public list with my profile private asks first; «Sí» turns the profile on and then creates it", async () => {
    const calls = serve({
      "PATCH /v1/perfil/yo": () => reply(200, myProfile(true)),
      "POST /v1/guardados/listas": () => reply(201, listFixture(1, [], { visibility: "public" })),
    });
    await renderApp(<NewListScreen />, { signedIn: true });
    await fireEvent.changeText(screen.getByLabelText("Nombre"), "Roma en tres cafés");
    await fireEvent.press(screen.getByRole("radio", { name: /Pública en mi perfil/ }));
    await fireEvent.press(screen.getByRole("button", { name: "Crear lista" }));
    expect(await screen.findByText("Tu perfil pasará a ser público")).toBeTruthy();
    expect(calls.some((call) => call.key === "POST /v1/guardados/listas")).toBe(false);

    await fireEvent.press(screen.getByRole("button", { name: "Sí" }));
    await waitFor(() => {
      expect(mockRouter.dismissTo).toHaveBeenCalledWith("/guardados?pestana=listas");
    });
    const keys = calls.map((call) => call.key);
    const patch = keys.indexOf("PATCH /v1/perfil/yo");
    expect(patch).toBeGreaterThanOrEqual(0);
    expect(patch).toBeLessThan(keys.indexOf("POST /v1/guardados/listas"));
    expect(calls[patch]?.body).toEqual({ preferences: { privacy: { publicProfile: true } } });
    expect(calls.find((call) => call.key === "POST /v1/guardados/listas")?.body).toEqual({
      name: "Roma en tres cafés",
      visibility: "public",
      tripId: null,
    });
  });

  it("«No» leaves it «Solo yo» and creates nothing", async () => {
    const calls = serve();
    await renderApp(<NewListScreen />, { signedIn: true });
    await fireEvent.changeText(screen.getByLabelText("Nombre"), "Roma");
    await fireEvent.press(screen.getByRole("radio", { name: /Pública en mi perfil/ }));
    await fireEvent.press(screen.getByRole("button", { name: "Crear lista" }));
    await fireEvent.press(await screen.findByRole("button", { name: "No" }));
    await waitFor(() => {
      expect(screen.queryByText("Tu perfil pasará a ser público")).toBeNull();
    });
    expect(screen.getByRole("radio", { name: /Solo yo/ }).props.accessibilityState).toMatchObject({
      checked: true,
    });
    expect(calls.some((call) => call.key === "PATCH /v1/perfil/yo")).toBe(false);
    expect(calls.some((call) => call.key === "POST /v1/guardados/listas")).toBe(false);
  });

  it("with my profile already public it creates the public list without asking", async () => {
    const calls = serve({ "GET /v1/perfil/yo": () => reply(200, myProfile(true)) });
    await renderApp(<NewListScreen />, { signedIn: true });
    await fireEvent.changeText(screen.getByLabelText("Nombre"), "Roma");
    await fireEvent.press(screen.getByRole("radio", { name: /Pública en mi perfil/ }));
    await waitFor(() => {
      expect(calls.some((call) => call.key === "GET /v1/perfil/yo")).toBe(true);
    });
    await fireEvent.press(screen.getByRole("button", { name: "Crear lista" }));
    await waitFor(() => {
      expect(mockRouter.dismissTo).toHaveBeenCalledWith("/guardados?pestana=listas");
    });
    expect(screen.queryByText("Tu perfil pasará a ser público")).toBeNull();
    expect(calls.some((call) => call.key === "PATCH /v1/perfil/yo")).toBe(false);
  });
});

describe("NewListScreen · perfil sin cargar", () => {
  it("without knowing the profile it does not ask: it saves, and asks only if the API says the profile is private", async () => {
    let profileNotPublic = false;
    const calls = serve({
      "GET /v1/perfil/yo": () => apiError(500, "INTERNAL"),
      "POST /v1/guardados/listas": () =>
        profileNotPublic
          ? apiError(409, "PROFILE_NOT_PUBLIC")
          : reply(201, listFixture(1, [], { visibility: "public" })),
    });
    await renderApp(<NewListScreen />, { signedIn: true });
    await waitFor(() => {
      expect(calls.some((call) => call.key === "GET /v1/perfil/yo")).toBe(true);
    });
    await fireEvent.changeText(screen.getByLabelText("Nombre"), "Roma");
    await fireEvent.press(screen.getByRole("radio", { name: /Pública en mi perfil/ }));
    profileNotPublic = true;
    await fireEvent.press(screen.getByRole("button", { name: "Crear lista" }));
    expect(await screen.findByText("Tu perfil pasará a ser público")).toBeTruthy();
    // Antes de preguntar intentó guardarla: no pidió encender un perfil que quizá ya era público.
    expect(calls.some((call) => call.key === "POST /v1/guardados/listas")).toBe(true);
    expect(calls.some((call) => call.key === "PATCH /v1/perfil/yo")).toBe(false);
  });
});

describe("NewListScreen · editar", () => {
  const LIST = `/v1/guardados/listas/${listId(1)}`;

  it("fills in the list and saves its name and who sees it", async () => {
    const calls = serve({
      [`GET ${LIST}`]: () => reply(200, listFixture(1, [], { name: "Japón" })),
      "GET /v1/perfil/yo": () => reply(200, myProfile(true)),
      [`PUT ${LIST}`]: () => reply(200, listFixture(1, [], { visibility: "public" })),
    });
    await renderApp(<NewListScreen listId={listId(1)} />, { signedIn: true });
    expect(await screen.findByText("Editar lista")).toBeTruthy();
    expect(screen.getByLabelText("Nombre").props.value).toBe("Japón");
    await fireEvent.changeText(screen.getByLabelText("Nombre"), "Japón 2027");
    await fireEvent.press(screen.getByRole("radio", { name: /Pública en mi perfil/ }));
    await fireEvent.press(screen.getByRole("button", { name: "Guardar cambios" }));
    await waitFor(() => {
      expect(mockRouter.back).toHaveBeenCalled();
    });
    expect(calls.find((call) => call.key === `PUT ${LIST}`)?.body).toEqual({
      name: "Japón 2027",
      visibility: "public",
      tripId: null,
    });
  });

  it("a list retired by moderation does not offer «Pública» and says why", async () => {
    serve({
      [`GET ${LIST}`]: () => reply(200, listFixture(1, [], { name: "Portugal", moderated: true })),
    });
    await renderApp(<NewListScreen listId={listId(1)} />, { signedIn: true });
    expect(await screen.findByText("Editar lista")).toBeTruthy();
    expect(screen.queryByRole("radio", { name: /Pública en mi perfil/ })).toBeNull();
    expect(
      screen.getByText("Esta lista se retiró por moderación y no puede ser pública"),
    ).toBeTruthy();
  });

  it("a 409 that is not about the profile says the list was retired, not «inténtalo de nuevo»", async () => {
    const calls = serve({
      [`GET ${LIST}`]: () => reply(200, listFixture(1, [], { name: "Portugal" })),
      "GET /v1/perfil/yo": () => reply(200, myProfile(true)),
      [`PUT ${LIST}`]: () => apiError(409, "INVALID_REQUEST"),
    });
    await renderApp(<NewListScreen listId={listId(1)} />, { signedIn: true });
    expect(await screen.findByText("Editar lista")).toBeTruthy();
    await waitFor(() => {
      expect(calls.some((call) => call.key === "GET /v1/perfil/yo")).toBe(true);
    });
    await fireEvent.press(screen.getByRole("radio", { name: /Pública en mi perfil/ }));
    await fireEvent.press(screen.getByRole("button", { name: "Guardar cambios" }));
    expect(
      await screen.findByText("Esta lista se retiró por moderación y no puede ser pública"),
    ).toBeTruthy();
    expect(screen.queryByText("No hemos podido guardar la lista. Inténtalo de nuevo.")).toBeNull();
    expect(mockRouter.back).not.toHaveBeenCalled();
  });

  it("a group list cannot become public", async () => {
    serve({
      [`GET ${LIST}`]: () =>
        reply(200, listFixture(1, [], { visibility: "trip", tripId: TRIP_ID })),
    });
    await renderApp(<NewListScreen listId={listId(1)} />, { signedIn: true });
    expect(await screen.findByText("Editar lista")).toBeTruthy();
    expect(
      screen.getByRole("radio", { name: /Con mi grupo de viaje/ }).props.accessibilityState,
    ).toMatchObject({ checked: true });
    expect(screen.queryByRole("radio", { name: /Pública en mi perfil/ })).toBeNull();
  });
});
