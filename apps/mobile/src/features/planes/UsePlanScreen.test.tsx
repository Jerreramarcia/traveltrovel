import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import "../../lib/i18n";
import { setNetwork } from "../../lib/offlineTesting";
import { apiError, installFakeApi, reply, sessionFixture } from "../../lib/testing";
import { planDetailFixture, planId, renderApp } from "./testing";
import { blur, refocus } from "../../lib/focusEffectMock";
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
  await screen.findByText("Úsalo tal cual");
  await screen.findByRole("radio", { name: /Nuevo viaje a Lisboa/ });
  return view;
};

const add = () => screen.getByRole("button", { name: "Añadir al viaje" });
const posted = (calls: { key: string; body: unknown }[]) =>
  calls.find((call) => call.key === `POST /v1/planes/${planId(1)}/usar`);

describe("UsePlanScreen", () => {
  it("picks a trip and offers only its start days, then goes to the trip's plan", async () => {
    const calls = serve([option(TRIP_A, "Lisboa")]);
    const { client } = await show();
    const invalidate = jest.spyOn(client, "invalidateQueries");
    expect(await screen.findByText("Lisboa, 14–17 feb 2027")).toBeTruthy();
    expect(screen.getByRole("radio", { name: /^Lisboa/ }).props.accessibilityState).toMatchObject({
      checked: true,
    });
    expect(screen.queryByRole("radio", { name: /^Día 1/ })).toBeNull();
    expect(screen.queryByRole("radio", { name: /^Día 4/ })).toBeNull();
    await fireEvent.press(screen.getByRole("radio", { name: /^Día 3/ }));
    await fireEvent.press(add());
    await waitFor(() => {
      expect(mockRouter.replace).toHaveBeenCalledWith(`/viajes/${TRIP_A}`);
    });
    expect(posted(calls)?.body).toEqual({ trip: { tripId: TRIP_A }, startDay: 3 });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["viajes"] });
  });

  it("a trip where the plan does not fit says why and «Nuevo viaje a <ciudad>» asks the arrival date", async () => {
    serve([option(TRIP_B, "Oporto", { days: 2, startDays: [] })], undefined, { days: 3 });
    await show();
    const row = screen.getByRole("radio", { name: /^Oporto/ });
    expect(row.props.accessibilityState).toMatchObject({ disabled: true, checked: false });
    expect(screen.getByText("Este plan dura 3 días y el viaje, 2: no cabe entero")).toBeTruthy();
    expect(
      screen.getByRole("radio", { name: /Nuevo viaje a Lisboa/ }).props.accessibilityState,
    ).toMatchObject({ checked: true });
    // Sin fecha de llegada no se puede añadir.
    expect(add().props.accessibilityState).toMatchObject({ disabled: true });
    expect(screen.getByText("Llegada")).toBeTruthy();
  });

  it("creating a new trip sends the arrival date", async () => {
    const calls = serve([], () => reply(201, { tripId: TRIP_B }));
    await show();
    const days = screen.getAllByRole("button", { name: / de \d{4}/ });
    await fireEvent.press(days[14] as (typeof days)[number]);
    await fireEvent.press(add());
    await waitFor(() => {
      expect(mockRouter.replace).toHaveBeenCalledWith(`/viajes/${TRIP_B}`);
    });
    expect(posted(calls)?.body).toEqual({
      trip: { arrivalDate: expect.stringMatching(/^\d{4}-\d{2}-15$/) as unknown },
      startDay: 1,
    });
  });

  it("a trip for another destination warns but lets you go on", async () => {
    const calls = serve([option(TRIP_A, "Lisboa", { destinationMismatch: true, startDays: [1] })]);
    await show();
    expect(screen.getByText("Este plan es de Lisboa: no encaja con ese destino")).toBeTruthy();
    await fireEvent.press(screen.getByRole("radio", { name: /^Lisboa/ }));
    await fireEvent.press(add());
    await waitFor(() => {
      expect(posted(calls)?.body).toEqual({ trip: { tripId: TRIP_A }, startDay: 1 });
    });
  });

  it("if it no longer fits it says so and asks the options again", async () => {
    const calls = serve([option(TRIP_A, "Lisboa")], () => apiError(422, "PLAN_DOES_NOT_FIT"));
    await show();
    await fireEvent.press(add());
    expect(await screen.findByText("El plan ya no cabe desde ese día. Elige otro.")).toBeTruthy();
    expect(mockRouter.replace).not.toHaveBeenCalled();
    await waitFor(() => {
      expect(calls.filter((c) => c.key.endsWith("/usar/opciones")).length).toBeGreaterThan(1);
    });
  });

  it("offline it cannot be added and says why", async () => {
    serve([option(TRIP_A, "Lisboa")]);
    await show();
    await setNetwork({ online: false });
    await waitFor(() => {
      expect(add().props.accessibilityState).toMatchObject({ disabled: true });
    });
    expect(screen.getByText("Necesita conexión")).toBeTruthy();
  });

  it("while it is being sent it cannot be sent again, and the plan queries are refreshed", async () => {
    let answer: (response: Response) => void = () => undefined;
    const calls = serve(
      [option(TRIP_A, "Lisboa")],
      () => new Promise<Response>((resolve) => (answer = resolve)),
    );
    const { client } = await show();
    const invalidate = jest.spyOn(client, "invalidateQueries");
    await fireEvent.press(add());
    expect(add().props.accessibilityState).toMatchObject({ disabled: true });
    await fireEvent.press(add());
    expect(calls.filter((c) => c.key === `POST /v1/planes/${planId(1)}/usar`)).toHaveLength(1);
    await act(async () => {
      answer(reply(201, { tripId: TRIP_A }));
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(mockRouter.replace).toHaveBeenCalledWith(`/viajes/${TRIP_A}`);
    });
    expect(invalidate).toHaveBeenCalledWith(
      expect.objectContaining({ queryKey: ["planes", sessionFixture().user.id] }),
    );
  });

  it("if the screen lost the focus and the send went well, the button is active again", async () => {
    let answer: (response: Response) => void = () => undefined;
    serve([option(TRIP_A, "Lisboa")], () => new Promise<Response>((resolve) => (answer = resolve)));
    await show();
    await fireEvent.press(add());
    await act(async () => {
      blur();
      answer(reply(201, { tripId: TRIP_A }));
      await Promise.resolve();
    });
    await act(async () => {
      refocus();
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(add().props.accessibilityState).toMatchObject({ disabled: false });
    });
    expect(mockRouter.replace).not.toHaveBeenCalled();
  });

  it("sends an Idempotency-Key per attempt: the same after no answer, a new one otherwise", async () => {
    let attempt = 0;
    const calls = serve([option(TRIP_A, "Lisboa")], () => {
      attempt += 1;
      if (attempt === 1) return Promise.reject(new TypeError("Network request failed"));
      if (attempt === 2) return apiError(422, "PLAN_DOES_NOT_FIT");
      return reply(201, { tripId: TRIP_A });
    });
    const keys = () =>
      calls
        .filter((c) => c.key === `POST /v1/planes/${planId(1)}/usar`)
        .map((c) => c.idempotencyKey);
    await show();
    for (let press = 1; press <= 3; press += 1) {
      await fireEvent.press(add());
      await waitFor(() => {
        expect(keys()).toHaveLength(press);
        if (press < 3) {
          expect(add().props.accessibilityState).toMatchObject({ disabled: false });
        }
      });
    }
    const [first, second, third] = keys();
    expect(first).toMatch(/^[0-9a-f-]{36}$/);
    expect(second).toBe(first);
    expect(third).not.toBe(second);
  });

  it("if the person leaves while it is being sent it does not navigate, but refreshes", async () => {
    let answer: (response: Response) => void = () => undefined;
    serve([option(TRIP_A, "Lisboa")], () => new Promise<Response>((resolve) => (answer = resolve)));
    const { client, unmount } = await show();
    const invalidate = jest.spyOn(client, "invalidateQueries");
    await fireEvent.press(add());
    await unmount();
    await act(async () => {
      answer(reply(201, { tripId: TRIP_A }));
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(invalidate).toHaveBeenCalledWith({ queryKey: ["viajes"] });
    });
    expect(mockRouter.replace).not.toHaveBeenCalled();
    expect(mockRouter.dismissAll).not.toHaveBeenCalled();
  });

  it.each([
    [403, "FORBIDDEN"],
    [404, "NOT_FOUND"],
  ])("a %i asks the options again and says why", async (status, code) => {
    const calls = serve([option(TRIP_A, "Lisboa")], () => apiError(status, code));
    await show();
    await fireEvent.press(add());
    expect(await screen.findByText(GONE)).toBeTruthy();
    await waitFor(() => {
      expect(calls.filter((c) => c.key.endsWith("/usar/opciones")).length).toBeGreaterThan(1);
    });
    expect(mockRouter.replace).not.toHaveBeenCalled();
  });
});
