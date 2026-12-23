import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import "../../lib/i18n";
import { installFakeApi, reply, type RecordedCall } from "../../lib/testing";
import { placeFixture, renderApp, TRIP_ID, tripFixture } from "./testing";
import { TripFormScreen } from "./TripFormScreen";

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
  canGoBack: () => true,
  canDismiss: jest.fn(() => true),
  dismissAll: jest.fn(),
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

const save = () => screen.getByRole("button", { name: "Guardar viaje" });
const callOf = (calls: RecordedCall[], key: string) => calls.find((c) => c.key === key);

const MONTHS = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre",
];

/** Lleva el calendario al mes de `iso` y toca ese día. */
async function tapDay(iso: string) {
  const [y, m, d] = iso.split("-").map(Number) as [number, number, number];
  for (let guard = 0; guard < 120; guard++) {
    const [name = "", year = ""] = String(screen.getByTestId("range-month").props.children).split(
      " ",
    );
    const shown = Number(year) * 12 + MONTHS.indexOf(name.toLowerCase());
    const wanted = y * 12 + (m - 1);
    if (shown === wanted) break;
    await fireEvent.press(
      screen.getByRole("button", { name: shown < wanted ? "Mes siguiente" : "Mes anterior" }),
    );
  }
  const date = new Date(y, m - 1, d, 12);
  const weekday = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"][
    date.getDay()
  ];
  await fireEvent.press(
    screen.getByRole("button", {
      name: new RegExp(`^${weekday ?? ""} ${String(d)} de ${MONTHS[m - 1] ?? ""} de ${String(y)}`),
    }),
  );
}

/** Elige ida y vuelta en el calendario del formulario. */
async function pickRange(start: string, end: string) {
  await tapDay(start);
  await tapDay(end);
}

async function chooseDestination(text = "Kioto") {
  await fireEvent.changeText(screen.getByLabelText("Destino"), text);
  await fireEvent.press(screen.getByRole("button", { name: "Buscar" }));
  await fireEvent.press(await screen.findByRole("button", { name: /Kioto, Japón/ }));
}

describe("TripFormScreen (crear)", () => {
  const places = () => reply(200, { places: [placeFixture()] });

  it("shows field errors for an empty name, no destination and no dates", async () => {
    const calls = installFakeApi({});
    await renderApp(<TripFormScreen />);
    await fireEvent.press(save());
    expect(await screen.findByText("Escribe un nombre de hasta 80 caracteres")).toBeTruthy();
    expect(screen.getByText("Elige un destino")).toBeTruthy();
    expect(screen.getByRole("alert", { name: "Elige una fecha" })).toBeTruthy();
    expect(callOf(calls, "POST /v1/viajes")).toBeUndefined();
  });

  it("rejects trips longer than 90 days", async () => {
    installFakeApi({});
    await renderApp(<TripFormScreen />);
    await pickRange("2026-10-01", "2027-03-01");
    await fireEvent.press(save());
    expect(await screen.findByText("Un viaje dura 90 días como máximo")).toBeTruthy();
  });

  it("shows the attribution and does not search while typing", async () => {
    const calls = installFakeApi({ "GET /v1/lugares/buscar": places });
    await renderApp(<TripFormScreen />);
    expect(screen.getByText("© OpenStreetMap · Búsqueda: Nominatim")).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText("Destino"), "Ki");
    await fireEvent.changeText(screen.getByLabelText("Destino"), "Kioto");
    await new Promise<void>((resolve) => {
      setTimeout(resolve, 450);
    });
    expect(callOf(calls, "GET /v1/lugares/buscar")).toBeUndefined();
  });

  it("searches once on «Buscar», keeps the results while typing and does not search under 3 characters", async () => {
    const calls = installFakeApi({ "GET /v1/lugares/buscar": places });
    await renderApp(<TripFormScreen />);
    const searches = () => calls.filter((c) => c.key === "GET /v1/lugares/buscar");
    await fireEvent.changeText(screen.getByLabelText("Destino"), "Ki");
    await fireEvent.press(screen.getByRole("button", { name: "Buscar" }));
    expect(searches()).toHaveLength(0);
    await fireEvent.changeText(screen.getByLabelText("Destino"), "Kioto");
    await fireEvent.press(screen.getByRole("button", { name: "Buscar" }));
    expect(await screen.findByRole("button", { name: /Kioto, Japón/ })).toBeTruthy();
    expect(searches()).toHaveLength(1);
    expect(searches()[0]?.search).toContain("q=Kioto");
    // Teclear después no lanza peticiones y los resultados siguen ahí.
    await fireEvent.changeText(screen.getByLabelText("Destino"), "Kioto cen");
    await new Promise<void>((resolve) => {
      setTimeout(resolve, 450);
    });
    expect(searches()).toHaveLength(1);
    expect(screen.getByRole("button", { name: /Kioto, Japón/ })).toBeTruthy();
    // Vaciar el texto limpia los resultados.
    await fireEvent.changeText(screen.getByLabelText("Destino"), "");
    expect(screen.queryByRole("button", { name: /Kioto, Japón/ })).toBeNull();
  });

  it("repeats the same search when «Buscar» is pressed again after an error", async () => {
    let attempt = 0;
    const calls = installFakeApi({
      "GET /v1/lugares/buscar": () => {
        attempt += 1;
        return attempt === 1
          ? reply(503, { error: { code: "PLACES_UNAVAILABLE" } })
          : reply(200, { places: [placeFixture()] });
      },
    });
    await renderApp(<TripFormScreen />);
    await fireEvent.changeText(screen.getByLabelText("Destino"), "Kioto");
    await fireEvent.press(screen.getByRole("button", { name: "Buscar" }));
    expect(await screen.findByText(/no está disponible ahora/)).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Buscar" }));
    expect(await screen.findByRole("button", { name: /Kioto, Japón/ })).toBeTruthy();
    expect(calls.filter((c) => c.key === "GET /v1/lugares/buscar")).toHaveLength(2);
  });

  it("also searches when pressing Intro on the keyboard", async () => {
    const calls = installFakeApi({ "GET /v1/lugares/buscar": places });
    await renderApp(<TripFormScreen />);
    await fireEvent.changeText(screen.getByLabelText("Destino"), "Kioto");
    expect(callOf(calls, "GET /v1/lugares/buscar")).toBeUndefined();
    await fireEvent(screen.getByLabelText("Destino"), "submitEditing");
    expect(await screen.findByRole("button", { name: /Kioto, Japón/ })).toBeTruthy();
    expect(screen.getByLabelText("Destino").props.returnKeyType).toBe("search");
  });

  it("creates the trip with a client id and opens its itinerary", async () => {
    const calls = installFakeApi({
      "GET /v1/lugares/buscar": places,
      "POST /v1/viajes": () => reply(201, tripFixture()),
    });
    await renderApp(<TripFormScreen />);
    await fireEvent.changeText(screen.getByLabelText("Nombre del viaje"), "  Kioto en otoño ");
    await chooseDestination();
    await pickRange("2026-10-14", "2026-10-17");
    await fireEvent.press(save());
    await waitFor(() => {
      expect(mockRouter.replace).toHaveBeenCalledWith(`/viajes/${TRIP_ID}`);
    });
    const body = callOf(calls, "POST /v1/viajes")?.body as { id: string };
    expect(body).toMatchObject({
      name: "Kioto en otoño",
      destination: placeFixture(),
      startDate: "2026-10-14",
      endDate: "2026-10-17",
    });
    expect(body.id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
  });

  const fillAndSave = async () => {
    await fireEvent.changeText(screen.getByLabelText("Nombre del viaje"), "Kioto");
    await chooseDestination();
    await pickRange("2026-10-14", "2026-10-17");
    await fireEvent.press(save());
    await waitFor(() => {
      expect(mockRouter.replace).toHaveBeenCalled();
    });
  };

  it("sends the profile currency by default", async () => {
    const calls = installFakeApi({
      "GET /v1/lugares/buscar": places,
      "GET /v1/perfil/yo": () => reply(200, { currency: "JPY" }),
      "POST /v1/viajes": () => reply(201, tripFixture()),
    });
    await renderApp(<TripFormScreen />);
    expect(
      await screen.findByRole("button", { name: "Moneda de los gastos: JPY ¥ · Yen" }),
    ).toBeTruthy();
    await fillAndSave();
    expect(callOf(calls, "POST /v1/viajes")?.body).toMatchObject({ currency: "JPY" });
  });

  it("sends the currency picked from the list, with the profile one on top", async () => {
    const calls = installFakeApi({
      "GET /v1/lugares/buscar": places,
      "GET /v1/perfil/yo": () => reply(200, { currency: "JPY" }),
      "POST /v1/viajes": () => reply(201, tripFixture()),
    });
    await renderApp(<TripFormScreen />);
    await fireEvent.press(
      await screen.findByRole("button", { name: "Moneda de los gastos: JPY ¥ · Yen" }),
    );
    const options = screen.getAllByRole("radio");
    expect(options).toHaveLength(30);
    expect(options[0]?.props.accessibilityLabel).toBe("JPY ¥ · Yen");
    await fireEvent.press(screen.getByRole("radio", { name: "CHF · Franco suizo" }));
    expect(screen.queryAllByRole("radio")).toHaveLength(0);
    await fillAndSave();
    expect(callOf(calls, "POST /v1/viajes")?.body).toMatchObject({ currency: "CHF" });
  });

  it("retries with the same id after a failure", async () => {
    let attempts = 0;
    const calls = installFakeApi({
      "GET /v1/lugares/buscar": places,
      "POST /v1/viajes": () =>
        ++attempts === 1
          ? reply(503, { error: { code: "X", message: "" } })
          : reply(201, tripFixture()),
    });
    await renderApp(<TripFormScreen />);
    await fireEvent.changeText(screen.getByLabelText("Nombre del viaje"), "Kioto");
    await chooseDestination();
    await pickRange("2026-10-14", "2026-10-17");
    await fireEvent.press(save());
    expect(await screen.findByText(/No hemos podido guardar el viaje/)).toBeTruthy();
    await fireEvent.press(save());
    await waitFor(() => {
      expect(mockRouter.replace).toHaveBeenCalled();
    });
    const ids = calls
      .filter((c) => c.key === "POST /v1/viajes")
      .map((c) => (c.body as { id: string }).id);
    expect(ids).toHaveLength(2);
    expect(ids[0]).toBe(ids[1]);
  });
});

describe("TripFormScreen (editar)", () => {
  async function openEdit(routes: Record<string, () => Response> = {}) {
    const calls = installFakeApi({
      [`GET /v1/viajes/${TRIP_ID}`]: () =>
        reply(200, tripFixture({ startDate: "2026-10-14", endDate: "2026-10-17" })),
      ...routes,
    });
    await renderApp(<TripFormScreen tripId={TRIP_ID} />);
    await screen.findByRole("button", { name: /^sábado 17 de octubre de 2026, vuelta$/ });
    return calls;
  }

  it("names the days that have stops when shortening is refused (409)", async () => {
    await openEdit({
      [`PATCH /v1/viajes/${TRIP_ID}`]: () =>
        reply(409, {
          error: { code: "TRIP_DAYS_HAVE_STOPS", message: "", details: { days: [3, 4] } },
        }),
    });
    await pickRange("2026-10-14", "2026-10-15");
    await fireEvent.press(save());
    expect(await screen.findByText(/Hay paradas en los días 3 y 4/)).toBeTruthy();
    expect(mockRouter.back).not.toHaveBeenCalled();
  });

  it("names a single day in the singular", async () => {
    await openEdit({
      [`PATCH /v1/viajes/${TRIP_ID}`]: () =>
        reply(409, {
          error: { code: "TRIP_DAYS_HAVE_STOPS", message: "", details: { days: [4] } },
        }),
    });
    await pickRange("2026-10-14", "2026-10-16");
    await fireEvent.press(save());
    expect(await screen.findByText(/Hay paradas en el día 4/)).toBeTruthy();
  });

  it("sends the new currency alone and goes back", async () => {
    const calls = await openEdit({
      [`PATCH /v1/viajes/${TRIP_ID}`]: () => reply(200, tripFixture({ currency: "USD" })),
    });
    await fireEvent.press(
      screen.getByRole("button", { name: "Moneda de los gastos: EUR € · Euro" }),
    );
    await fireEvent.press(screen.getByRole("radio", { name: "USD US$ · Dólar" }));
    await fireEvent.press(save());
    await waitFor(() => {
      expect(mockRouter.back).toHaveBeenCalled();
    });
    expect(callOf(calls, `PATCH /v1/viajes/${TRIP_ID}`)?.body).toEqual({ currency: "USD" });
  });

  it("disables the picker with a hint when the trip already has expenses (409)", async () => {
    const calls = await openEdit({
      [`PATCH /v1/viajes/${TRIP_ID}`]: () =>
        reply(409, { error: { code: "TRIP_CURRENCY_LOCKED", message: "" } }),
    });
    await fireEvent.press(
      screen.getByRole("button", { name: "Moneda de los gastos: EUR € · Euro" }),
    );
    await fireEvent.press(screen.getByRole("radio", { name: "USD US$ · Dólar" }));
    await fireEvent.press(save());
    expect(await screen.findByText("No se puede cambiar: el viaje ya tiene gastos")).toBeTruthy();
    const picker = screen.getByRole("button", { name: "Moneda de los gastos: EUR € · Euro" });
    expect(picker.props.accessibilityState).toMatchObject({ disabled: true });
    expect(screen.queryByText(/No hemos podido guardar el viaje/)).toBeNull();
    // Reenviar ya no pide cambiar la moneda.
    await fireEvent.changeText(screen.getByLabelText("Nombre del viaje"), "Otro");
    await fireEvent.press(save());
    await waitFor(() => {
      expect(calls.filter((c) => c.key === `PATCH /v1/viajes/${TRIP_ID}`).at(-1)?.body).toEqual({
        name: "Otro",
      });
    });
  });

  it("sends only what changed and goes back", async () => {
    const calls = await openEdit({
      [`PATCH /v1/viajes/${TRIP_ID}`]: () => reply(200, tripFixture({ name: "Nuevo nombre" })),
    });
    await fireEvent.changeText(screen.getByLabelText("Nombre del viaje"), "Nuevo nombre");
    await fireEvent.press(save());
    await waitFor(() => {
      expect(mockRouter.back).toHaveBeenCalled();
    });
    expect(callOf(calls, `PATCH /v1/viajes/${TRIP_ID}`)?.body).toEqual({ name: "Nuevo nombre" });
  });
});
