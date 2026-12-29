import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import "../../lib/i18n";
import { resetDisk, setNetwork } from "../../lib/offlineTesting";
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

beforeEach(async () => {
  jest.clearAllMocks();
  resetDisk();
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

/** Cambia la llegada con el calendario a un día 15. */
async function pickDay15() {
  await fireEvent.press(screen.getByRole("button", { name: /^Llegada/ }));
  const days = screen.getAllByRole("button", { name: / de \d{4}/ });
  await fireEvent.press(days[14] as (typeof days)[number]);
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
    await pickDay15();
    expect(screen.queryByTestId("range-month")).toBeNull();
    await sendOk(calls, 1);
    expect(posts(calls)[0]?.body).toEqual({
      trip: { arrivalDate: expect.stringMatching(/-15$/) as unknown },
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
    await pickDay15();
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
    const write = jest.spyOn(kvStore, "setItem").mockRejectedValue(new Error("disco lleno"));
    await show();
    await send(calls, 1);
    await send(calls, 2);
    expect(keys(calls)[1]).toBe(keys(calls)[0]);
    write.mockRestore();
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
});
