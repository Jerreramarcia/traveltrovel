import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import * as Clipboard from "expo-clipboard";
import * as Location from "expo-location";
import "../../lib/i18n";
import { apiError, installFakeApi, reply, type RecordedCall } from "../../lib/testing";
import { AddPlaceScreen } from "./AddPlaceScreen";
import { MapPickScreen } from "./MapPickScreen";
import { PasteLinkScreen } from "./PasteLinkScreen";
import { placeFixture, renderApp, stopFixture, TRIP_ID, tripWithStops } from "./testing";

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
  canDismiss: jest.fn(() => true),
  dismissAll: jest.fn(),
  dismissTo: jest.fn(),
};
jest.mock("expo-router", () => ({
  useRouter: () => mockRouter,
  useFocusEffect: (effect: () => undefined) => {
    jest
      .requireActual<typeof import("../../lib/focusEffectMock")>("../../lib/focusEffectMock")
      .useFocusEffectMock(effect);
  },
}));

beforeEach(() => {
  jest.clearAllMocks();
});

const tripRoute = `GET /v1/viajes/${TRIP_ID}`;
const addRoute = `POST /v1/viajes/${TRIP_ID}/paradas`;
const base = () => tripWithStops([], { dayCount: 3 });
const added = () => tripWithStops([stopFixture()], { dayCount: 3 });
const callOf = (calls: RecordedCall[], key: string) => calls.find((c) => c.key === key);

const fushimi = placeFixture({
  name: "Fushimi Inari Taisha",
  address: "Fukakusa Yabunouchicho, Fushimi, Kioto",
  lat: 34.9671,
  lng: 135.7727,
  source: "link",
  ref: null,
});

describe("AddPlaceScreen", () => {
  it("searches, picks a place, chooses day and time and posts the stop", async () => {
    const calls = installFakeApi({
      [tripRoute]: () => reply(200, base()),
      "GET /v1/lugares/buscar": () =>
        reply(200, {
          places: [placeFixture({ name: "Fushimi Inari", address: "Fushimi, Kioto" })],
        }),
      [addRoute]: () => reply(201, added()),
    });
    await renderApp(<AddPlaceScreen tripId={TRIP_ID} day={1} />);
    await fireEvent.changeText(await screen.findByLabelText("Sitio"), "Fushimi");
    await fireEvent.press(screen.getByRole("button", { name: "Buscar" }));
    const result = await screen.findByRole("button", { name: /Fushimi Inari, Fushimi, Kioto/ });
    expect(screen.getByText("© OpenStreetMap · Búsqueda: Nominatim")).toBeTruthy();
    await fireEvent.press(result);

    await fireEvent.press(screen.getByRole("tab", { name: "Día 2" }));
    await fireEvent.changeText(screen.getByLabelText("Hora"), "10:30");
    await fireEvent.press(screen.getByRole("button", { name: "Añadir parada" }));

    await waitFor(() => {
      expect(mockRouter.dismissTo).toHaveBeenCalledWith(`/viajes/${TRIP_ID}/itinerario`);
    });
    const body = callOf(calls, addRoute)?.body as Record<string, unknown>;
    expect(body).toMatchObject({
      dayNumber: 2,
      startTime: "10:30",
      durationMinutes: null,
      estimatedCost: null,
      notes: null,
      place: { name: "Fushimi Inari", source: "search" },
    });
    expect(typeof body["id"]).toBe("string");
  });

  it("starts on the day it was opened from and rejects a malformed time", async () => {
    const calls = installFakeApi({
      [tripRoute]: () => reply(200, base()),
      "GET /v1/lugares/buscar": () => reply(200, { places: [placeFixture()] }),
      [addRoute]: () => reply(201, added()),
    });
    await renderApp(<AddPlaceScreen tripId={TRIP_ID} day={3} />);
    await fireEvent.changeText(await screen.findByLabelText("Sitio"), "Kioto");
    await fireEvent.press(screen.getByRole("button", { name: "Buscar" }));
    await fireEvent.press(await screen.findByRole("button", { name: /Kioto, Japón/ }));
    expect(screen.getByRole("tab", { name: "Día 3" }).props.accessibilityState).toMatchObject({
      selected: true,
    });
    await fireEvent.changeText(screen.getByLabelText("Hora"), "9:30");
    await fireEvent.press(screen.getByRole("button", { name: "Añadir parada" }));
    expect(await screen.findByText("Escribe la hora como HH:mm, por ejemplo 09:30")).toBeTruthy();
    expect(callOf(calls, addRoute)).toBeUndefined();
  });

  it("defaults the cost currency to the profile's and posts the cost in that currency", async () => {
    const calls = installFakeApi({
      [tripRoute]: () => reply(200, base()),
      "GET /v1/perfil/yo": () => reply(200, { currency: "JPY" }),
      "GET /v1/lugares/buscar": () => reply(200, { places: [placeFixture()] }),
      [addRoute]: () => reply(201, added()),
    });
    await renderApp(<AddPlaceScreen tripId={TRIP_ID} day={1} />);
    await fireEvent.changeText(await screen.findByLabelText("Sitio"), "Kioto");
    await fireEvent.press(screen.getByRole("button", { name: "Buscar" }));
    await fireEvent.press(await screen.findByRole("button", { name: /Kioto, Japón/ }));
    await waitFor(() => {
      expect(screen.getByRole("radio", { name: "JPY" }).props.accessibilityState).toMatchObject({
        checked: true,
      });
    });
    await fireEvent.changeText(screen.getByLabelText("Coste aproximado"), "3000");
    await fireEvent.press(screen.getByRole("button", { name: "Añadir parada" }));
    await waitFor(() => {
      expect(callOf(calls, addRoute)?.body).toMatchObject({
        estimatedCost: { amountMinor: 3000, currency: "JPY" },
      });
    });
  });

  it("offers the map and the link as other ways to add a place", async () => {
    installFakeApi({ [tripRoute]: () => reply(200, base()) });
    await renderApp(<AddPlaceScreen tripId={TRIP_ID} day={2} />);
    await screen.findByRole("button", { name: /Elegir en el mapa/ });
    expect(screen.getAllByRole("header")).toHaveLength(1);
    await fireEvent.press(await screen.findByRole("button", { name: /Elegir en el mapa/ }));
    expect(mockRouter.push).toHaveBeenCalledWith(`/viajes/${TRIP_ID}/sitio-mapa?dia=2`);
    await fireEvent.press(screen.getByRole("button", { name: /Pegar un enlace/ }));
    expect(mockRouter.push).toHaveBeenCalledWith(`/viajes/${TRIP_ID}/sitio-enlace?dia=2`);
  });

  it("shows an error and keeps the form when the API fails", async () => {
    installFakeApi({
      [tripRoute]: () => reply(200, base()),
      "GET /v1/lugares/buscar": () => reply(200, { places: [placeFixture()] }),
      [addRoute]: () => reply(500, { error: { code: "INTERNAL", message: "" } }),
    });
    await renderApp(<AddPlaceScreen tripId={TRIP_ID} day={1} />);
    await fireEvent.changeText(await screen.findByLabelText("Sitio"), "Kioto");
    await fireEvent.press(screen.getByRole("button", { name: "Buscar" }));
    await fireEvent.press(await screen.findByRole("button", { name: /Kioto, Japón/ }));
    await fireEvent.press(screen.getByRole("button", { name: "Añadir parada" }));
    expect(
      await screen.findByText("No hemos podido guardar la parada. Inténtalo de nuevo."),
    ).toBeTruthy();
    expect(mockRouter.dismissTo).not.toHaveBeenCalled();
  });
});

describe("PasteLinkScreen", () => {
  const link = "https://maps.apple.com/?ll=34.9671,135.7727&q=Fushimi%20Inari";

  it("resolves a link, shows what was found and adds it with «Usar este sitio»", async () => {
    const calls = installFakeApi({
      [tripRoute]: () => reply(200, base()),
      "POST /v1/lugares/enlace": () => reply(200, { place: fushimi }),
      [addRoute]: () => reply(201, added()),
    });
    await renderApp(<PasteLinkScreen tripId={TRIP_ID} day={1} />);
    await fireEvent.changeText(await screen.findByLabelText("Dirección o enlace"), link);
    await fireEvent.press(screen.getByRole("button", { name: "Buscar sitio" }));
    expect(await screen.findByText("Hemos encontrado")).toBeTruthy();
    expect(screen.getByText("Fushimi Inari Taisha")).toBeTruthy();
    expect(callOf(calls, "POST /v1/lugares/enlace")?.body).toEqual({ text: link });

    await fireEvent.press(screen.getByRole("button", { name: "Usar este sitio" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Añadir parada" }));
    await waitFor(() => {
      expect(callOf(calls, addRoute)?.body).toMatchObject({
        dayNumber: 1,
        place: { name: "Fushimi Inari Taisha", source: "link" },
      });
    });
  });

  it("searches a written address with `buscar` (not `enlace`) and adds the picked result", async () => {
    const calls = installFakeApi({
      [tripRoute]: () => reply(200, base()),
      "GET /v1/lugares/buscar": () => reply(200, { places: [fushimi] }),
      "POST /v1/lugares/enlace": () => apiError(400, "PLACE_LINK_UNRECOGNIZED"),
      [addRoute]: () => reply(201, added()),
    });
    await renderApp(<PasteLinkScreen tripId={TRIP_ID} day={1} />);
    await fireEvent.changeText(
      await screen.findByLabelText("Dirección o enlace"),
      "Fukakusa Yabunouchicho, Kioto",
    );
    await fireEvent.press(screen.getByRole("button", { name: "Buscar" }));
    const result = await screen.findByRole("button", { name: /Fushimi Inari Taisha/ });
    expect(screen.getByText("© OpenStreetMap · Búsqueda: Nominatim")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Buscar sitio" })).toBeNull();
    await fireEvent.press(result);
    await fireEvent.press(await screen.findByRole("button", { name: "Añadir parada" }));
    await waitFor(() => {
      expect(callOf(calls, addRoute)?.body).toMatchObject({
        place: { name: "Fushimi Inari Taisha" },
      });
    });
    expect(callOf(calls, "POST /v1/lugares/enlace")).toBeUndefined();
  });

  it("does not search a written address while typing; Intro submits it", async () => {
    const calls = installFakeApi({
      [tripRoute]: () => reply(200, base()),
      "GET /v1/lugares/buscar": () => reply(200, { places: [fushimi] }),
    });
    await renderApp(<PasteLinkScreen tripId={TRIP_ID} day={1} />);
    const field = await screen.findByLabelText("Dirección o enlace");
    await fireEvent.changeText(field, "Fukakusa");
    await new Promise<void>((resolve) => {
      setTimeout(resolve, 450);
    });
    expect(callOf(calls, "GET /v1/lugares/buscar")).toBeUndefined();
    await fireEvent(field, "submitEditing");
    expect(await screen.findByRole("button", { name: /Fushimi Inari Taisha/ })).toBeTruthy();
    expect(calls.filter((c) => c.key === "GET /v1/lugares/buscar")).toHaveLength(1);
  });

  it("repeats a written-address search when «Buscar» is pressed again after an error", async () => {
    let attempt = 0;
    const calls = installFakeApi({
      [tripRoute]: () => reply(200, base()),
      "GET /v1/lugares/buscar": () => {
        attempt += 1;
        return attempt === 1
          ? reply(503, { error: { code: "PLACES_UNAVAILABLE" } })
          : reply(200, { places: [fushimi] });
      },
    });
    await renderApp(<PasteLinkScreen tripId={TRIP_ID} day={1} />);
    await fireEvent.changeText(await screen.findByLabelText("Dirección o enlace"), "Fukakusa");
    await fireEvent.press(screen.getByRole("button", { name: "Buscar" }));
    expect(await screen.findByText(/no está disponible ahora/)).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Buscar" }));
    expect(await screen.findByRole("button", { name: /Fushimi Inari Taisha/ })).toBeTruthy();
    expect(calls.filter((c) => c.key === "GET /v1/lugares/buscar")).toHaveLength(2);
  });

  it("reads the clipboard only when «Pegar del portapapeles» is pressed", async () => {
    jest.mocked(Clipboard.getStringAsync).mockResolvedValueOnce(`  ${link}  `);
    installFakeApi({ [tripRoute]: () => reply(200, base()) });
    await renderApp(<PasteLinkScreen tripId={TRIP_ID} day={1} />);
    const field = await screen.findByLabelText("Dirección o enlace");
    expect(Clipboard.getStringAsync).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole("button", { name: "Pegar del portapapeles" }));
    await waitFor(() => {
      expect(field.props.value).toBe(link);
    });
    expect(screen.getByRole("button", { name: "Buscar sitio" })).toBeTruthy();
  });

  it("lets the person adjust a found place on the map", async () => {
    installFakeApi({
      [tripRoute]: () => reply(200, base()),
      "POST /v1/lugares/enlace": () => reply(200, { place: fushimi }),
    });
    await renderApp(<PasteLinkScreen tripId={TRIP_ID} day={2} />);
    await fireEvent.changeText(await screen.findByLabelText("Dirección o enlace"), link);
    await fireEvent.press(screen.getByRole("button", { name: "Buscar sitio" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Ajustar en el mapa" }));
    expect(mockRouter.push).toHaveBeenCalledWith(
      `/viajes/${TRIP_ID}/sitio-mapa?dia=2&lat=34.9671&lng=135.7727`,
    );
  });

  it("explains an unrecognised link and offers the map", async () => {
    installFakeApi({
      [tripRoute]: () => reply(200, base()),
      "POST /v1/lugares/enlace": () => apiError(400, "PLACE_LINK_UNRECOGNIZED"),
    });
    await renderApp(<PasteLinkScreen tripId={TRIP_ID} day={1} />);
    await fireEvent.changeText(
      await screen.findByLabelText("Dirección o enlace"),
      "https://example.com/x",
    );
    await fireEvent.press(screen.getByRole("button", { name: "Buscar sitio" }));
    expect(await screen.findByText(/No hemos reconocido ese enlace/)).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Ajustar en el mapa" }));
    expect(mockRouter.push).toHaveBeenCalledWith(`/viajes/${TRIP_ID}/sitio-mapa?dia=1`);
  });

  it("says the search is unavailable when the places service is down", async () => {
    installFakeApi({
      [tripRoute]: () => reply(200, base()),
      "POST /v1/lugares/enlace": () => apiError(503, "PLACES_UNAVAILABLE"),
    });
    await renderApp(<PasteLinkScreen tripId={TRIP_ID} day={1} />);
    await fireEvent.changeText(await screen.findByLabelText("Dirección o enlace"), link);
    await fireEvent.press(screen.getByRole("button", { name: "Buscar sitio" }));
    expect(await screen.findByText(/no está disponible ahora/)).toBeTruthy();
  });
});

describe("pantallas de añadir sitio · una sola cabecera", () => {
  it("el mapa, el enlace y el sitio elegido tienen una única cabecera", async () => {
    installFakeApi({
      [tripRoute]: () => reply(200, base()),
      "POST /v1/lugares/inverso": () => reply(200, { place: fushimi }),
    });
    const map = await renderApp(<MapPickScreen tripId={TRIP_ID} day={1} />);
    await screen.findByRole("button", { name: "Confirmar ubicación" });
    expect(screen.getAllByRole("header")).toHaveLength(1);
    await fireEvent.press(screen.getByRole("button", { name: "Confirmar ubicación" }));
    await screen.findByText("Fushimi Inari Taisha");
    expect(screen.getAllByRole("header")).toHaveLength(1);
    await map.unmount();

    await renderApp(<PasteLinkScreen tripId={TRIP_ID} day={1} />);
    await screen.findByLabelText("Dirección o enlace");
    expect(screen.getAllByRole("header")).toHaveLength(1);
  });
});

describe("MapPickScreen", () => {
  it("centres on the trip's destination without location permission", async () => {
    installFakeApi({ [tripRoute]: () => reply(200, base()) });
    await renderApp(<MapPickScreen tripId={TRIP_ID} day={1} />);
    const map = await screen.findByTestId("map-view");
    expect(map.props.initialRegion).toMatchObject({ latitude: 35.0116, longitude: 135.7681 });
    expect(Location.requestForegroundPermissionsAsync).not.toHaveBeenCalled();
  });

  it("centres on the given point when coming from a link", async () => {
    installFakeApi({ [tripRoute]: () => reply(200, base()) });
    await renderApp(
      <MapPickScreen tripId={TRIP_ID} day={1} center={{ lat: 34.9671, lng: 135.7727 }} />,
    );
    expect((await screen.findByTestId("map-view")).props.initialRegion).toMatchObject({
      latitude: 34.9671,
      longitude: 135.7727,
    });
  });

  it("confirms the pin with `inverso` and uses the result as a map place", async () => {
    const calls = installFakeApi({
      [tripRoute]: () => reply(200, base()),
      "POST /v1/lugares/inverso": () => reply(200, { place: { ...fushimi, source: "map" } }),
      [addRoute]: () => reply(201, added()),
    });
    await renderApp(<MapPickScreen tripId={TRIP_ID} day={1} />);
    await fireEvent(await screen.findByTestId("map-view"), "regionChangeComplete", {
      latitude: 34.9671,
      longitude: 135.7727,
      latitudeDelta: 0.01,
      longitudeDelta: 0.01,
    });
    await fireEvent.press(screen.getByRole("button", { name: "Confirmar ubicación" }));
    expect(await screen.findByText("Fushimi Inari Taisha")).toBeTruthy();
    const reverse = callOf(calls, "POST /v1/lugares/inverso");
    expect(reverse?.search).toBe("");
    expect(reverse?.body).toEqual({ lat: 34.9671, lng: 135.7727 });

    await fireEvent.press(screen.getByRole("button", { name: "Añadir parada" }));
    await waitFor(() => {
      expect(callOf(calls, addRoute)?.body).toMatchObject({ place: { source: "map" } });
    });
  });

  it("after «Cambiar» confirms the point under the reopened map, not the earlier one", async () => {
    const calls = installFakeApi({
      [tripRoute]: () => reply(200, base()),
      "POST /v1/lugares/inverso": () => reply(200, { place: fushimi }),
    });
    await renderApp(<MapPickScreen tripId={TRIP_ID} day={1} />);
    await fireEvent(await screen.findByTestId("map-view"), "regionChangeComplete", {
      latitude: 34.9671,
      longitude: 135.7727,
      latitudeDelta: 0.01,
      longitudeDelta: 0.01,
    });
    await fireEvent.press(screen.getByRole("button", { name: "Confirmar ubicación" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Cambiar" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Confirmar ubicación" }));
    await waitFor(() => {
      expect(calls.filter((c) => c.key === "POST /v1/lugares/inverso")).toHaveLength(2);
    });
    expect(calls.filter((c) => c.key === "POST /v1/lugares/inverso")[1]?.body).toEqual({
      lat: 35.0116,
      lng: 135.7681,
    });
  });

  it("keeps a point the server could only name by its coordinates, as a map place", async () => {
    const calls = installFakeApi({
      [tripRoute]: () => reply(200, base()),
      "POST /v1/lugares/inverso": () =>
        reply(200, {
          place: {
            ...fushimi,
            name: "10.00000, 10.00000",
            address: null,
            ref: null,
            source: "map",
          },
        }),
      [addRoute]: () => reply(201, added()),
    });
    await renderApp(<MapPickScreen tripId={TRIP_ID} day={1} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Confirmar ubicación" }));
    expect(await screen.findByText("10.00000, 10.00000")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Añadir parada" }));
    await waitFor(() => {
      expect(callOf(calls, addRoute)?.body).toMatchObject({ place: { source: "map" } });
    });
  });

  it("tells the person to wait when the search is rate-limited", async () => {
    installFakeApi({
      [tripRoute]: () => reply(200, base()),
      "POST /v1/lugares/inverso": () => apiError(429, "RATE_LIMITED"),
    });
    await renderApp(<MapPickScreen tripId={TRIP_ID} day={1} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Confirmar ubicación" }));
    expect(await screen.findByText(/Demasiadas búsquedas seguidas/)).toBeTruthy();
    expect(screen.queryByText(/No hemos podido buscar el sitio/)).toBeNull();
  });

  it("says the search failed when the server does", async () => {
    installFakeApi({
      [tripRoute]: () => reply(200, base()),
      "POST /v1/lugares/inverso": () => apiError(503, "PLACES_UNAVAILABLE"),
    });
    await renderApp(<MapPickScreen tripId={TRIP_ID} day={1} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Confirmar ubicación" }));
    expect(await screen.findByText(/No hemos podido buscar el sitio/)).toBeTruthy();
  });

  it("asks for location only when the person asks, and centres the map on them if granted", async () => {
    jest.mocked(Location.requestForegroundPermissionsAsync).mockResolvedValueOnce({
      granted: true,
      canAskAgain: true,
    } as Location.LocationPermissionResponse);
    jest.mocked(Location.getCurrentPositionAsync).mockResolvedValueOnce({
      coords: { latitude: 35.1, longitude: 135.8 },
    } as Location.LocationObject);
    installFakeApi({ [tripRoute]: () => reply(200, base()) });
    await renderApp(<MapPickScreen tripId={TRIP_ID} day={1} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Usar mi ubicación" }));
    expect(screen.getByText(/No la guardamos ni la compartimos/)).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Permitir ubicación" }));
    await waitFor(() => {
      expect(Location.getCurrentPositionAsync).toHaveBeenCalled();
    });
    expect(screen.queryByText(/No la guardamos ni la compartimos/)).toBeNull();
  });

  it("hides the locate button while the location panel is open, also when denied", async () => {
    jest.mocked(Location.requestForegroundPermissionsAsync).mockResolvedValueOnce({
      granted: false,
      canAskAgain: false,
    } as Location.LocationPermissionResponse);
    installFakeApi({ [tripRoute]: () => reply(200, base()) });
    await renderApp(<MapPickScreen tripId={TRIP_ID} day={1} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Usar mi ubicación" }));
    expect(screen.queryByRole("button", { name: "Usar mi ubicación" })).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Permitir ubicación" }));
    expect(await screen.findByText("Sin ubicación, sin problema")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Usar mi ubicación" })).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Seguir sin ubicación" }));
    expect(screen.getByRole("button", { name: "Usar mi ubicación" })).toBeTruthy();
  });

  it("rounds the phone's position to 3 decimals before it centres the map or is sent", async () => {
    jest.mocked(Location.requestForegroundPermissionsAsync).mockResolvedValueOnce({
      granted: true,
      canAskAgain: true,
    } as Location.LocationPermissionResponse);
    jest.mocked(Location.getCurrentPositionAsync).mockResolvedValueOnce({
      coords: { latitude: 35.123456, longitude: 135.876543 },
    } as Location.LocationObject);
    const calls = installFakeApi({
      [tripRoute]: () => reply(200, base()),
      "POST /v1/lugares/inverso": () => reply(200, { place: fushimi }),
    });
    await renderApp(<MapPickScreen tripId={TRIP_ID} day={1} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Usar mi ubicación" }));
    await fireEvent.press(screen.getByRole("button", { name: "Permitir ubicación" }));
    await waitFor(() => {
      expect(screen.getByTestId("map-view").props.initialRegion).toMatchObject({
        latitude: 35.123,
        longitude: 135.877,
      });
    });
    await fireEvent.press(screen.getByRole("button", { name: "Confirmar ubicación" }));
    await waitFor(() => {
      expect(callOf(calls, "POST /v1/lugares/inverso")?.body).toEqual({
        lat: 35.123,
        lng: 135.877,
      });
    });
  });

  it("keeps working without location when the permission is denied", async () => {
    installFakeApi({ [tripRoute]: () => reply(200, base()) });
    await renderApp(<MapPickScreen tripId={TRIP_ID} day={1} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Usar mi ubicación" }));
    await fireEvent.press(screen.getByRole("button", { name: "Permitir ubicación" }));
    expect(await screen.findByText("Sin ubicación, sin problema")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Seguir sin ubicación" }));
    expect(screen.queryByText("Sin ubicación, sin problema")).toBeNull();
    expect(screen.getByRole("button", { name: "Confirmar ubicación" })).toBeTruthy();
  });
});
