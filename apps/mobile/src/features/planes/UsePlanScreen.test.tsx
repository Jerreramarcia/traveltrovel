import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import "../../lib/i18n";
import { setNetwork } from "../../lib/offlineTesting";
import { apiError, installFakeApi, reply, sessionFixture } from "../../lib/testing";
import { planDetailFixture, planId, renderApp } from "./testing";
import { blur, refocus } from "../../lib/focusEffectMock";
import { addDays } from "@app/shared";
import { clearAccountData, kvStore } from "../sinconexion";
import { formatDateRange, shortDate, todayIso } from "../viajes";
import { UsePlanScreen } from "./UsePlanScreen";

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
  canDismiss: () => true,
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

// Reloj fijo: ningún test depende del día en que se ejecute. Un día 14, el caso que fallaba.
const NOW = new Date("2027-01-14T12:00:00");

afterEach(() => {
  jest.useRealTimers();
});

beforeEach(async () => {
  jest.useFakeTimers({ now: NOW, advanceTimers: true });
  jest.clearAllMocks();
  // El almacén en memoria dura todo el fichero: cada test empieza sin envíos pendientes.
  await kvStore.removeItem(`planUse.${sessionFixture().user.id}.v1`);
  await setNetwork({ online: true });
});

const TRIP_A = "b1000000-0000-4000-8000-00000000000a";
const TRIP_B = "b1000000-0000-4000-8000-00000000000b";

const GONE =
  "Ese viaje o ese plan ya no están disponibles, o ya no puedes cambiarlos. Revisa la lista.";

const option = (tripId: string, name: string, overrides: object = {}) => ({
  tripId,
  name,
  days: 4,
  startDays: [2, 3],
  destinationMismatch: false,
  ...overrides,
});

const summary = (id: string, name: string) => ({
  id,
  name,
  destination: { name, address: null, lat: 38.7, lng: -9.1, source: "search", ref: null },
  timeZone: "Europe/Lisbon",
  startDate: "2027-02-14",
  endDate: "2027-02-17",
  status: "upcoming",
  archived: false,
  dayCount: 4,
  stopCount: 0,
  myRole: "organizer",
  currency: "EUR",
});

function serve(
  trips: object[],
  post: () => Response | Promise<Response> = () => reply(201, { tripId: TRIP_A }),
  plan: Parameters<typeof planDetailFixture>[0] = {},
) {
  return installFakeApi({
    [`GET /v1/planes/${planId(1)}`]: () => reply(200, planDetailFixture(plan)),
    [`GET /v1/planes/${planId(1)}/usar/opciones`]: () => reply(200, { trips }),
    "GET /v1/viajes": () =>
      reply(200, { trips: [summary(TRIP_A, "Lisboa"), summary(TRIP_B, "Oporto")] }),
    [`POST /v1/planes/${planId(1)}/usar`]: post,
  });
}

const show = async () => {
  const view = await renderApp(<UsePlanScreen planId={planId(1)} />, { signedIn: true });
  await screen.findByText("¿Cuándo empiezas?");
  return view;
};

const USE_KEY = `POST /v1/planes/${planId(1)}/usar`;
const tomorrow = () => addDays(todayIso(), 1);
const create = () => screen.getByRole("button", { name: "Crear viaje con este plan" });
const add = () => screen.getByRole("button", { name: "Añadir al viaje" });
const newTrip = () => screen.getByRole("radio", { name: /Viaje nuevo a Lisboa/ });
const tripRow = async (name: string) =>
  await screen.findByRole("radio", { name: new RegExp(`^${name} · `) });
const posts = (calls: { key: string; body: unknown; idempotencyKey?: string }[]) =>
  calls.filter((call) => call.key === USE_KEY);
const keys = (calls: Parameters<typeof posts>[0]) => posts(calls).map((c) => c.idempotencyKey);

/** Pulsa y espera a que salga el envío número `n`, que va bien (la pantalla se va). */
async function sendOk(calls: Parameters<typeof posts>[0], n: number, button = create) {
  await fireEvent.press(button());
  await waitFor(() => {
    expect(posts(calls)).toHaveLength(n);
  });
}

/** Pulsa y espera a que la respuesta número `n` se haya atendido (el botón vuelve a valer). */
async function send(calls: Parameters<typeof posts>[0], n: number, button = create) {
  await fireEvent.press(button());
  await waitFor(() => {
    expect(posts(calls)).toHaveLength(n);
    expect(button().props.accessibilityState).toMatchObject({ disabled: false });
  });
}

const noAnswer = () => Promise.reject(new TypeError("Network request failed"));

const openCalendar = async () => {
  await fireEvent.press(screen.getByRole("button", { name: /^Llegada/ }));
};
const dayButton = (day: number) =>
  screen.getByRole("button", { name: new RegExp(` ${String(day)} de enero de 2027`) });

/** Cambia la llegada con el calendario al 20 de enero (el reloj está en el 14). */
async function pickDay20() {
  await openCalendar();
  await fireEvent.press(dayButton(20));
}

describe("UsePlanScreen: empieza por la fecha", () => {
  it("al entrar está elegido «Viaje nuevo a <ciudad>», con la fecha de mañana a la vista", async () => {
    serve([option(TRIP_A, "Lisboa")], undefined, { days: 3 });
    await show();
    await tripRow("Lisboa");
    expect(newTrip().props.accessibilityState).toMatchObject({ checked: true });
    expect(screen.getByText(`${shortDate(tomorrow())} ${tomorrow().slice(0, 4)}`)).toBeTruthy();
    expect(
      screen.getByText(`Del ${formatDateRange(tomorrow(), addDays(tomorrow(), 2))}`),
    ).toBeTruthy();
    expect(
      screen.getByText(
        "Creamos tu viaje con los 3 días del plan. Luego puedes cambiar lo que quieras.",
      ),
    ).toBeTruthy();
    expect(screen.getByText("O añádelo a un viaje que ya tienes")).toBeTruthy();
    expect(screen.queryByTestId("range-month")).toBeNull();
    expect(create().props.accessibilityState).toMatchObject({ disabled: false });
  });

  it("sin viajes no ofrece añadirlo a ninguno", async () => {
    serve([]);
    await show();
    expect(screen.queryByText("O añádelo a un viaje que ya tienes")).toBeNull();
  });

  it("«Crear viaje con este plan» manda viaje nuevo con esa fecha y va al plan del viaje", async () => {
    const calls = serve([], () => reply(201, { tripId: TRIP_B }));
    const { client } = await show();
    const invalidate = jest.spyOn(client, "invalidateQueries");
    await fireEvent.press(create());
    await waitFor(() => {
      expect(mockRouter.dismissTo).toHaveBeenCalledWith(`/viajes/${TRIP_B}`);
    });
    expect(posts(calls)[0]?.body).toEqual({ trip: { arrivalDate: tomorrow() }, startDay: 1 });
    expect(mockRouter.dismissAll).not.toHaveBeenCalled();
    expect(mockRouter.replace).not.toHaveBeenCalled();
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["viajes"] });
    expect(invalidate).toHaveBeenCalledWith(
      expect.objectContaining({ queryKey: ["planes", sessionFixture().user.id] }),
    );
  });

  it("«Cambiar» abre el calendario y la fecha elegida es la que se manda", async () => {
    const calls = serve([]);
    await show();
    await pickDay20();
    expect(screen.queryByTestId("range-month")).toBeNull();
    await sendOk(calls, 1);
    expect(posts(calls)[0]?.body).toEqual({
      trip: { arrivalDate: "2027-01-20" },
      startDay: 1,
    });
  });

  it("un viaje de 3 días con un plan de 4 sale apagado y dice por qué", async () => {
    serve([option(TRIP_B, "Oporto", { days: 3, startDays: [] })], undefined, { days: 4 });
    await show();
    expect((await tripRow("Oporto")).props.accessibilityState).toMatchObject({
      disabled: true,
      checked: false,
    });
    expect(screen.getByText("Tiene 3 días; el plan, 4")).toBeTruthy();
  });

  it("elegir un viaje que cabe cambia el botón a «Añadir al viaje» y ofrece solo sus días", async () => {
    const calls = serve([option(TRIP_A, "Lisboa")]);
    await show();
    const row = await tripRow("Lisboa");
    expect(screen.getByText("Cabe desde el día 2 · 15 feb")).toBeTruthy();
    await fireEvent.press(row);
    expect(screen.queryByRole("button", { name: "Crear viaje con este plan" })).toBeNull();
    expect(screen.queryByRole("radio", { name: /^Día 1/ })).toBeNull();
    expect(screen.queryByRole("radio", { name: /^Día 4/ })).toBeNull();
    await fireEvent.press(screen.getByRole("radio", { name: /^Día 3/ }));
    await fireEvent.press(add());
    await waitFor(() => {
      expect(mockRouter.dismissTo).toHaveBeenCalledWith(`/viajes/${TRIP_A}`);
    });
    expect(posts(calls)[0]?.body).toEqual({ trip: { tripId: TRIP_A }, startDay: 3 });
  });

  it("un viaje de otro destino avisa pero deja seguir", async () => {
    const calls = serve([option(TRIP_A, "Lisboa", { destinationMismatch: true, startDays: [1] })]);
    await show();
    const row = await tripRow("Lisboa");
    expect(row.props.accessibilityState).toMatchObject({ disabled: false });
    expect(
      screen.getByText(
        "Cabe desde el día 1 · 14 feb. Este plan es de Lisboa: no encaja con ese destino",
      ),
    ).toBeTruthy();
    await fireEvent.press(row);
    await sendOk(calls, 1, add);
    expect(posts(calls)[0]?.body).toEqual({ trip: { tripId: TRIP_A }, startDay: 1 });
  });

  it("si ya no cabe lo dice y vuelve a pedir las opciones", async () => {
    const calls = serve([option(TRIP_A, "Lisboa")], () => apiError(422, "PLAN_DOES_NOT_FIT"));
    await show();
    await fireEvent.press(await tripRow("Lisboa"));
    await fireEvent.press(add());
    expect(await screen.findByText("El plan ya no cabe desde ese día. Elige otro.")).toBeTruthy();
    expect(mockRouter.dismissTo).not.toHaveBeenCalled();
    await waitFor(() => {
      expect(calls.filter((c) => c.key.endsWith("/usar/opciones")).length).toBeGreaterThan(1);
    });
  });

  it.each([
    [403, "FORBIDDEN"],
    [404, "NOT_FOUND"],
  ])("un %i vuelve a pedir las opciones y dice por qué", async (status, code) => {
    const calls = serve([option(TRIP_A, "Lisboa")], () => apiError(status, code));
    await show();
    await fireEvent.press(create());
    expect(await screen.findByText(GONE)).toBeTruthy();
    await waitFor(() => {
      expect(calls.filter((c) => c.key.endsWith("/usar/opciones")).length).toBeGreaterThan(1);
    });
    expect(mockRouter.dismissTo).not.toHaveBeenCalled();
  });

  it("sin conexión no se puede y dice por qué", async () => {
    serve([]);
    await show();
    await setNetwork({ online: false });
    await waitFor(() => {
      expect(create().props.accessibilityState).toMatchObject({ disabled: true });
    });
    expect(screen.getByText("Necesita conexión")).toBeTruthy();
  });

  it("mientras se envía no se puede repetir", async () => {
    const calls = serve([], () => new Promise<Response>(() => undefined));
    await show();
    await fireEvent.press(create());
    expect(create().props.accessibilityState).toMatchObject({ disabled: true });
    await fireEvent.press(create());
    await waitFor(() => {
      expect(posts(calls)).toHaveLength(1);
    });
  });

  it("si salió bien con otra pantalla encima, al volver no se puede usar otra vez: lleva al viaje", async () => {
    let answer: (response: Response) => void = () => undefined;
    const calls = serve([], () => new Promise<Response>((resolve) => (answer = resolve)));
    await show();
    await fireEvent.press(create());
    await waitFor(() => {
      expect(posts(calls)).toHaveLength(1);
    });
    await act(async () => {
      blur();
      answer(reply(201, { tripId: TRIP_A }));
      await Promise.resolve();
    });
    await act(async () => {
      refocus();
      await Promise.resolve();
    });
    expect(await screen.findByText("Ya está en tu viaje.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Crear viaje con este plan" })).toBeNull();
    expect(mockRouter.dismissTo).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole("button", { name: "Ver el viaje" }));
    expect(mockRouter.dismissTo).toHaveBeenCalledWith(`/viajes/${TRIP_A}`);
    expect(posts(calls)).toHaveLength(1);
  });

  it("si la persona sale mientras se envía no navega, refresca, y al volver repite la misma clave", async () => {
    let answer: (response: Response) => void = () => undefined;
    const calls = serve([], () => new Promise<Response>((resolve) => (answer = resolve)));
    const first = await show();
    const invalidate = jest.spyOn(first.client, "invalidateQueries");
    await fireEvent.press(create());
    await waitFor(() => {
      expect(posts(calls)).toHaveLength(1);
    });
    await first.unmount();
    await act(async () => {
      answer(reply(201, { tripId: TRIP_A }));
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(invalidate).toHaveBeenCalledWith({ queryKey: ["viajes"] });
    });
    expect(mockRouter.dismissTo).not.toHaveBeenCalled();
    await show();
    await fireEvent.press(create());
    await waitFor(() => {
      expect(posts(calls)).toHaveLength(2);
    });
    expect(keys(calls)[1]).toBe(keys(calls)[0]);
  });
});

describe("UsePlanScreen: Idempotency-Key", () => {
  it.each([
    ["sin respuesta", noAnswer],
    ["con un 500", () => apiError(500, "INTERNAL")],
  ])("%s repite la clave; tras un 422 estrena otra", async (_name, failure) => {
    let attempt = 0;
    const calls = serve([], () => {
      attempt += 1;
      if (attempt === 1) return failure();
      if (attempt === 2) return apiError(422, "PLAN_DOES_NOT_FIT");
      return reply(201, { tripId: TRIP_A });
    });
    await show();
    await send(calls, 1);
    await send(calls, 2);
    await sendOk(calls, 3);
    const [first, second, third] = keys(calls);
    expect(first).toMatch(/^[0-9a-f-]{36}$/);
    expect(second).toBe(first);
    expect(third).not.toBe(second);
  });

  it("al cambiar la fecha o el viaje cambia la clave, y al volver a lo de antes vuelve la suya", async () => {
    const calls = serve([option(TRIP_A, "Lisboa")], noAnswer);
    await show();
    await send(calls, 1);
    await fireEvent.press(await tripRow("Lisboa"));
    await send(calls, 2, add);
    await fireEvent.press(newTrip());
    await send(calls, 3);
    await pickDay20();
    await send(calls, 4);
    const [first, trip, again, otherDate] = keys(calls);
    expect(trip).not.toBe(first);
    expect(again).toBe(first);
    expect(otherDate).not.toBe(first);
  });

  it("sobrevive a salir de la pantalla y volver; al salir bien se olvida", async () => {
    let online = false;
    const calls = serve([], () => (online ? reply(201, { tripId: TRIP_A }) : noAnswer()));
    const first = await show();
    await send(calls, 1);
    await first.unmount();
    online = true;
    const second = await show();
    await fireEvent.press(create());
    await waitFor(() => {
      expect(mockRouter.dismissTo).toHaveBeenCalledTimes(1);
    });
    expect(keys(calls)[1]).toBe(keys(calls)[0]);
    await second.unmount();
    await show();
    await fireEvent.press(create());
    await waitFor(() => {
      expect(posts(calls)).toHaveLength(3);
    });
    expect(keys(calls)[2]).not.toBe(keys(calls)[0]);
  });

  it("cerrar sesión la olvida", async () => {
    const calls = serve([], noAnswer);
    const first = await show();
    await send(calls, 1);
    await first.unmount();
    await clearAccountData(sessionFixture().user.id);
    await show();
    await send(calls, 2);
    expect(keys(calls)[1]).not.toBe(keys(calls)[0]);
  });

  it("si el móvil no puede guardarla se envía igual y el reintento la repite", async () => {
    const calls = serve([], noAnswer);
    // `mockRestore` dejaría al doble en memoria sin implementación para los tests siguientes.
    const write = jest.spyOn(kvStore, "setItem");
    const inMemory = write.getMockImplementation();
    if (inMemory === undefined) throw new Error("el almacén de pruebas no es un doble");
    write.mockImplementation(() => Promise.reject(new Error("disco lleno")));
    await show();
    await send(calls, 1);
    await send(calls, 2);
    expect(keys(calls)[1]).toBe(keys(calls)[0]);
    write.mockImplementation(inMemory);
  });

  it("un 409 dice que puede que ya esté en «Mis viajes», lo refresca y deja abrirlo", async () => {
    const calls = serve([], () => apiError(409, "ID_CONFLICT"));
    const { client } = await show();
    const invalidate = jest.spyOn(client, "invalidateQueries");
    await send(calls, 1);
    expect(
      screen.getByText("Puede que este plan ya esté en «Mis viajes». Míralo antes de repetirlo."),
    ).toBeTruthy();
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["viajes"] });
    await send(calls, 2);
    expect(keys(calls)[1]).toBe(keys(calls)[0]);
    await fireEvent.press(screen.getByRole("button", { name: "Abrir Mis viajes" }));
    expect(mockRouter.dismissTo).toHaveBeenCalledWith("/mis-viajes");
  });

  it("tras medianoche, al volver restaura la fecha pendiente y repite la clave", async () => {
    const calls = serve([], noAnswer);
    const first = await show();
    await send(calls, 1);
    await first.unmount();
    jest.setSystemTime(new Date("2027-01-15T00:05:00"));
    await show();
    expect(screen.getByText("Vie 15 ene 2027")).toBeTruthy();
    await send(calls, 2);
    expect(posts(calls)[1]?.body).toEqual(posts(calls)[0]?.body);
    expect(keys(calls)[1]).toBe(keys(calls)[0]);
  });

  it("al volver restaura el viaje y el día del último envío pendiente", async () => {
    const calls = serve([option(TRIP_A, "Lisboa")], noAnswer);
    const first = await show();
    await send(calls, 1);
    await fireEvent.press(await tripRow("Lisboa"));
    await fireEvent.press(screen.getByRole("radio", { name: /^Día 3/ }));
    await send(calls, 2, add);
    await first.unmount();
    await show();
    expect((await tripRow("Lisboa")).props.accessibilityState).toMatchObject({ checked: true });
    expect(screen.getByRole("radio", { name: /^Día 3/ }).props.accessibilityState).toMatchObject({
      checked: true,
    });
    await send(calls, 3, add);
    expect(keys(calls)[2]).toBe(keys(calls)[1]);
  });
});

describe("UsePlanScreen: calendario de llegada", () => {
  it("cambiar la fecha con un viaje elegido vuelve a viaje nuevo y quita el aviso", async () => {
    const calls = serve([option(TRIP_A, "Lisboa")], () => apiError(409, "ID_CONFLICT"));
    await show();
    await openCalendar();
    await fireEvent.press(await tripRow("Lisboa"));
    await send(calls, 1, add);
    expect(screen.getByRole("button", { name: "Abrir Mis viajes" })).toBeTruthy();
    await fireEvent.press(dayButton(20));
    expect(newTrip().props.accessibilityState).toMatchObject({ checked: true });
    expect(screen.queryByRole("button", { name: "Abrir Mis viajes" })).toBeNull();
    expect(create()).toBeTruthy();
  });

  it("no deja elegir una fecha pasada", async () => {
    serve([]);
    await show();
    await openCalendar();
    expect(dayButton(13).props.accessibilityState).toMatchObject({ disabled: true });
    expect(dayButton(14).props.accessibilityState).toMatchObject({ disabled: false });
    await fireEvent.press(dayButton(13));
    expect(screen.getByTestId("range-month")).toBeTruthy();
  });
});

describe("UsePlanScreen: envío pendiente recuperado", () => {
  const NOTICE = "La última vez no supimos si se añadió. Si lo repites, no se duplicará.";
  const startOver = () => screen.queryByRole("button", { name: "Empezar de nuevo" });
  const storageKey = () => `planUse.${sessionFixture().user.id}.v1`;

  it("lo dice al volver, y deja de decirlo si se cambia la elección", async () => {
    const calls = serve([], noAnswer);
    const first = await show();
    expect(screen.queryByText(NOTICE)).toBeNull();
    await send(calls, 1);
    await first.unmount();
    await show();
    expect(screen.getByText(NOTICE)).toBeTruthy();
    expect(startOver()).toBeTruthy();
    await pickDay20();
    expect(screen.queryByText(NOTICE)).toBeNull();
    expect(startOver()).toBeNull();
  });

  it("«Empezar de nuevo» lo descarta y vuelve a mañana y viaje nuevo", async () => {
    const calls = serve([option(TRIP_A, "Lisboa")], noAnswer);
    const first = await show();
    await fireEvent.press(await tripRow("Lisboa"));
    await send(calls, 1, add);
    await first.unmount();
    const second = await show();
    await fireEvent.press(screen.getByRole("button", { name: "Empezar de nuevo" }));
    expect(screen.queryByText(NOTICE)).toBeNull();
    expect(newTrip().props.accessibilityState).toMatchObject({ checked: true });
    expect(screen.getByText("Vie 15 ene 2027")).toBeTruthy();
    await second.unmount();
    await show();
    expect(screen.queryByText(NOTICE)).toBeNull();
    await fireEvent.press(await tripRow("Lisboa"));
    await send(calls, 2, add);
    expect(keys(calls)[1]).not.toBe(keys(calls)[0]);
  });

  it("«Empezar de nuevo» descarta todos los pendientes de este plan, no los de otro", async () => {
    const other = `${planId(2)} {"trip":{"arrivalDate":"2027-01-20"},"startDay":1}`;
    await kvStore.setItem(storageKey(), JSON.stringify({ [other]: { key: "k", at: Date.now() } }));
    const calls = serve([option(TRIP_A, "Lisboa")], noAnswer);
    const first = await show();
    await send(calls, 1);
    await fireEvent.press(await tripRow("Lisboa"));
    await send(calls, 2, add);
    await first.unmount();
    const second = await show();
    await fireEvent.press(screen.getByRole("button", { name: "Empezar de nuevo" }));
    await second.unmount();
    await show();
    expect(screen.queryByText(NOTICE)).toBeNull();
    expect(startOver()).toBeNull();
    expect(
      Object.keys(JSON.parse((await kvStore.getItem(storageKey())) ?? "{}") as object),
    ).toEqual([other]);
  });

  it("una fecha pendiente ya pasada se restaura con el aviso y repite la clave", async () => {
    const calls = serve([], noAnswer);
    const first = await show();
    await openCalendar();
    await fireEvent.press(dayButton(14));
    await send(calls, 1);
    await first.unmount();
    jest.setSystemTime(new Date("2027-01-15T09:00:00"));
    await show();
    expect(screen.getByText("Jue 14 ene 2027")).toBeTruthy();
    expect(screen.getByText(NOTICE)).toBeTruthy();
    await send(calls, 2);
    expect(keys(calls)[1]).toBe(keys(calls)[0]);
  });

  it.each([
    "no es json",
    "null",
    "{}",
    '{"trip":null,"startDay":1}',
    '{"trip":{"arrivalDate":"mañana"},"startDay":1}',
    '{"trip":{"tripId":7},"startDay":1}',
    '{"trip":{"arrivalDate":"2027-01-20"},"startDay":"1"}',
  ])("un pendiente mal formado (%s) se descarta", async (choice) => {
    await kvStore.setItem(
      storageKey(),
      JSON.stringify({ [`${planId(1)} ${choice}`]: { key: "k", at: Date.now() } }),
    );
    serve([]);
    await show();
    expect(screen.getByText("Vie 15 ene 2027")).toBeTruthy();
    expect(screen.queryByText(NOTICE)).toBeNull();
    expect(await kvStore.getItem(storageKey())).toBe("{}");
  });
});
