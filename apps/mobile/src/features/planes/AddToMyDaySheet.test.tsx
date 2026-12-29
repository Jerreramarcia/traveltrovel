import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import "../../lib/i18n";
import { resetDisk, setNetwork } from "../../lib/offlineTesting";
import { apiError, installFakeApi, reply } from "../../lib/testing";
import { AddToMyDaySheet } from "./AddToMyDaySheet";
import { planDetailFixture, planId, renderApp, stopId } from "./testing";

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
  resetDisk();
  await setNetwork({ online: true });
});

const TRIP = "b1000000-0000-4000-8000-00000000000a";
const path = `POST /v1/planes/${planId(1)}/paradas/${stopId(2)}/a-mi-dia`;

function serve(trips: object[], post: () => Response | Promise<Response> = () => reply(201)) {
  return installFakeApi({
    [`GET /v1/planes/${planId(1)}`]: () => reply(200, planDetailFixture()),
    [`GET /v1/planes/${planId(1)}/usar/opciones`]: () => reply(200, { trips }),
    "GET /v1/viajes": () =>
      reply(200, {
        trips: [
          {
            id: TRIP,
            name: "Lisboa",
            destination: {
              name: "Lisboa",
              address: null,
              lat: 38.7,
              lng: -9.1,
              source: "search",
              ref: null,
            },
            timeZone: "Europe/Lisbon",
            startDate: "2027-02-14",
            endDate: "2027-02-16",
            status: "upcoming",
            archived: false,
            dayCount: 3,
            stopCount: 0,
            myRole: "traveler",
            currency: "EUR",
          },
        ],
      }),
    [path]: post,
  });
}

const trip = {
  tripId: TRIP,
  name: "Lisboa",
  days: 3,
  startDays: [],
  destinationMismatch: false,
};

const backdrop = () => screen.getByTestId("sheet-backdrop", { includeHiddenElements: true });

const show = async () => {
  await renderApp(<AddToMyDaySheet planId={planId(1)} stopId={stopId(2)} />, { signedIn: true });
  await screen.findByRole("header", { name: "Añadir a mi día" });
};

describe("AddToMyDaySheet", () => {
  it("cierra la hoja, se queda en el plan y el aviso lleva al día del viaje", async () => {
    serve([trip]);
    await show();
    await screen.findByRole("radio", { name: /^Lisboa/ });
    await fireEvent.press(screen.getByRole("radio", { name: /^Día 2/ }));
    await fireEvent.press(screen.getByRole("button", { name: "Añadir" }));
    expect(await screen.findByText("Añadida al día 2")).toBeTruthy();
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
    expect(mockRouter.replace).not.toHaveBeenCalled();
    expect(mockRouter.dismissAll).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole("button", { name: "Ver" }));
    expect(mockRouter.push).toHaveBeenCalledWith(`/viajes/${TRIP}?dia=2`);
  });

  it("al abrirla otra vez propone el mismo viaje y el mismo día", async () => {
    const other = { ...trip, tripId: "b1000000-0000-4000-8000-00000000000b", name: "Oporto" };
    const calls = serve([other, trip]);
    const view = await renderApp(<AddToMyDaySheet planId={planId(1)} stopId={stopId(2)} />, {
      signedIn: true,
    });
    await fireEvent.press(await screen.findByRole("radio", { name: /^Lisboa/ }));
    await fireEvent.press(screen.getByRole("radio", { name: /^Día 2/ }));
    await fireEvent.press(screen.getByRole("button", { name: "Añadir" }));
    await screen.findByText("Añadida al día 2");
    await view.unmount();
    await show();
    expect(
      (await screen.findByRole("radio", { name: /^Lisboa/ })).props.accessibilityState,
    ).toMatchObject({ checked: true });
    expect(screen.getByRole("radio", { name: /^Día 2/ }).props.accessibilityState).toMatchObject({
      checked: true,
    });
    await fireEvent.press(screen.getByRole("button", { name: "Añadir" }));
    await waitFor(() => {
      expect(calls.filter((c) => c.key === path)).toHaveLength(2);
    });
    expect(calls.filter((c) => c.key === path)[1]?.body).toEqual({ tripId: TRIP, dayNumber: 2 });
  });

  it("asks trip and day (any day of the trip) and sends them", async () => {
    const calls = serve([trip]);
    await show();
    await screen.findByRole("radio", { name: /^Lisboa/ });
    await fireEvent.press(screen.getByRole("radio", { name: /^Día 3/ }));
    await fireEvent.press(screen.getByRole("button", { name: "Añadir" }));
    await waitFor(() => {
      expect(mockRouter.back).toHaveBeenCalled();
    });
    expect(calls.find((c) => c.key === path)?.body).toEqual({ tripId: TRIP, dayNumber: 3 });
  });

  it("without trips it says so and leads to creating one", async () => {
    serve([]);
    await show();
    expect(await screen.findByText("Todavía no tienes un viaje donde añadirla.")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Crear un viaje" }));
    expect(mockRouter.push).toHaveBeenCalledWith("/viajes/nuevo");
  });

  it("shows a failure and stays", async () => {
    serve([trip], () => apiError(500, "INTERNAL_ERROR"));
    await show();
    await screen.findByRole("radio", { name: /^Lisboa/ });
    await fireEvent.press(screen.getByRole("button", { name: "Añadir" }));
    expect(await screen.findByText("No hemos podido añadirlo. Inténtalo de nuevo.")).toBeTruthy();
    expect(mockRouter.replace).not.toHaveBeenCalled();
  });

  it("while it is being sent it cannot be sent again nor dismissed by the backdrop", async () => {
    let answer: (response: Response) => void = () => undefined;
    const calls = serve([trip], () => new Promise<Response>((resolve) => (answer = resolve)));
    await show();
    await screen.findByRole("radio", { name: /^Lisboa/ });
    const add = () => screen.getByRole("button", { name: "Añadir" });
    await fireEvent.press(add());
    expect(add().props.accessibilityState).toMatchObject({ disabled: true });
    await fireEvent.press(add());
    await fireEvent.press(backdrop());
    expect(mockRouter.back).not.toHaveBeenCalled();
    expect(calls.filter((c) => c.key === path)).toHaveLength(1);
    await act(async () => {
      answer(reply(201));
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(mockRouter.back).toHaveBeenCalled();
    });
  });

  it("tapping the backdrop dismisses it and the sheet is modal for screen readers", async () => {
    serve([trip]);
    await show();
    expect(screen.getByTestId("sheet").props.accessibilityViewIsModal).toBe(true);
    await fireEvent.press(backdrop());
    expect(mockRouter.back).toHaveBeenCalled();
  });

  it.each([
    [403, "FORBIDDEN"],
    [404, "NOT_FOUND"],
  ])("a %i asks the options again and says why", async (status, code) => {
    const calls = serve([trip], () => apiError(status, code));
    await show();
    await screen.findByRole("radio", { name: /^Lisboa/ });
    await fireEvent.press(screen.getByRole("button", { name: "Añadir" }));
    expect(
      await screen.findByText(
        "Ese viaje o ese plan ya no están disponibles, o ya no puedes cambiarlos. Revisa la lista.",
      ),
    ).toBeTruthy();
    await waitFor(() => {
      expect(calls.filter((c) => c.key.endsWith("/usar/opciones")).length).toBeGreaterThan(1);
    });
  });
});
