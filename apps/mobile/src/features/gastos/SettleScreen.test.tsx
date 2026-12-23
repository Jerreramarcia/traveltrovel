import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import "../../lib/i18n";
import { setNetwork } from "../../lib/offlineTesting";
import { apiError, installFakeApi, reply } from "../../lib/testing";
import { SettledScreen } from "./SettledScreen";
import { SettleScreen } from "./SettleScreen";
import {
  ANA_ID,
  balancesFixture,
  eur,
  LUIS_ID,
  ME_ID,
  renderApp,
  TRIP_ID,
  travelersFixture,
  tripFixture,
  outboxOf,
  resetOutbox,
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

// La cola y la red de cada test se restablecen aunque el test falle a mitad.
afterEach(async () => {
  await setNetwork({ online: true });
  await resetOutbox();
});

const base = `/v1/viajes/${TRIP_ID}`;

function serve(
  extra: Record<string, () => Response | Promise<Response>> = {},
  balances = balancesFixture(),
) {
  return installFakeApi({
    [`GET ${base}`]: () => reply(200, tripFixture()),
    [`GET ${base}/viajeros`]: () => reply(200, travelersFixture()),
    [`GET ${base}/saldos`]: () => reply(200, balances),
    ...extra,
  });
}

describe("SettleScreen", () => {
  it("registers a partial payment of 5,00 of 9,13 and «Pago registrado» shows what is left", async () => {
    let paid = false;
    const calls = serve({
      [`POST ${base}/pagos`]: () => {
        paid = true;
        return reply(201, {});
      },
      [`GET ${base}/saldos`]: () =>
        reply(
          200,
          paid
            ? balancesFixture({ transfers: [{ from: ANA_ID, to: ME_ID, amount: eur(413) }] })
            : balancesFixture(),
        ),
    });
    const first = await renderApp(<SettleScreen tripId={TRIP_ID} from={ANA_ID} to={ME_ID} />);
    expect(await screen.findByText("Ana te paga 9,13 €")).toBeTruthy();
    expect(screen.getByText("¿Cómo te ha pagado?")).toBeTruthy();
    expect(screen.getByDisplayValue("9,13")).toBeTruthy();
    await fireEvent.changeText(screen.getByDisplayValue("9,13"), "5,00");
    await fireEvent.press(screen.getByRole("radio", { name: /Bizum o transferencia/ }));
    await fireEvent.press(screen.getByRole("button", { name: "Marcar como pagado" }));
    await waitFor(() => {
      expect(mockRouter.replace).toHaveBeenCalledWith(
        `/viajes/${TRIP_ID}/pagado?from=${ANA_ID}&to=${ME_ID}`,
      );
    });
    const body = calls.find((c) => c.key === `POST ${base}/pagos`)?.body as Record<string, unknown>;
    expect(body).toMatchObject({ from: ANA_ID, to: ME_ID, amountMinor: 500, method: "transfer" });
    // Con el id del móvil y la hora en que se registró: reenviarlo no lo duplica.
    expect(body["id"]).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
    expect(Number.isNaN(Date.parse(String(body["recordedAt"])))).toBe(false);
    // Los saldos se piden otra vez tras el POST: el pago invalida la caché.
    await waitFor(() => {
      expect(calls.filter((c) => c.key === `GET ${base}/saldos`).length).toBeGreaterThan(1);
    });
    await first.unmount();
    await renderApp(<SettledScreen tripId={TRIP_ID} from={ANA_ID} to={ME_ID} />);
    expect(await screen.findByText("Quedan pendientes 4,13 €")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Volver a saldos" }));
    expect(mockRouter.dismissTo).toHaveBeenCalledWith(`/viajes/${TRIP_ID}/saldos`);
  });

  it("does not flash «Esa deuda ya no existe» when paying the whole debt", async () => {
    let paid = false;
    serve({
      [`POST ${base}/pagos`]: () => {
        paid = true;
        return reply(201, {});
      },
      [`GET ${base}/saldos`]: () =>
        reply(
          200,
          paid
            ? balancesFixture({ transfers: [{ from: LUIS_ID, to: ME_ID, amount: eur(2644) }] })
            : balancesFixture(),
        ),
    });
    await renderApp(<SettleScreen tripId={TRIP_ID} from={ANA_ID} to={ME_ID} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Marcar como pagado" }));
    await waitFor(() => {
      expect(mockRouter.replace).toHaveBeenCalled();
    });
    // Deja que la recarga de los saldos (sin esa deuda) llegue a pintarse.
    await act(async () => {
      await new Promise((resolve) =>
        setTimeout(() => {
          resolve(undefined);
        }, 50),
      );
    });
    expect(screen.queryByText(/Esa deuda ya no existe/)).toBeNull();
    expect(screen.getByText("Ana te paga 9,13 €")).toBeTruthy();
  });

  it("refuses an amount above the debt", async () => {
    const calls = serve();
    await renderApp(<SettleScreen tripId={TRIP_ID} from={ANA_ID} to={ME_ID} />);
    await fireEvent.changeText(await screen.findByDisplayValue("9,13"), "10");
    await fireEvent.press(screen.getByRole("button", { name: "Marcar como pagado" }));
    expect(await screen.findByText(/como mucho la deuda/)).toBeTruthy();
    expect(calls.some((c) => c.key === `POST ${base}/pagos`)).toBe(false);
  });

  it("asks «¿Cómo has pagado?» when you are the one who owes", async () => {
    serve({}, balancesFixture({ transfers: [{ from: ME_ID, to: ANA_ID, amount: eur(913) }] }));
    await renderApp(<SettleScreen tripId={TRIP_ID} from={ME_ID} to={ANA_ID} />);
    expect(await screen.findByText("Tú pagas 9,13 € a Ana")).toBeTruthy();
    expect(screen.getByText("¿Cómo has pagado?")).toBeTruthy();
    expect(screen.getByText("Importe pagado")).toBeTruthy();
    // No te recuerdas a ti mismo.
    expect(screen.queryByRole("button", { name: /Recordar a/ })).toBeNull();
  });

  it("asks «¿Cómo ha pagado Ana?» from outside the debt", async () => {
    serve({}, balancesFixture({ transfers: [{ from: ANA_ID, to: LUIS_ID, amount: eur(913) }] }));
    await renderApp(<SettleScreen tripId={TRIP_ID} from={ANA_ID} to={LUIS_ID} />);
    expect(await screen.findByText("Ana paga 9,13 € a Luis")).toBeTruthy();
    expect(screen.getByText("¿Cómo ha pagado Ana?")).toBeTruthy();
  });

  it("«Recordar a Ana» works, and a 429 says «Ya se lo recordaste hoy»", async () => {
    serve({ [`POST ${base}/saldos/recordar`]: () => apiError(429, "REMINDER_TOO_SOON") });
    await renderApp(<SettleScreen tripId={TRIP_ID} from={ANA_ID} to={ME_ID} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Recordar a Ana" }));
    expect(await screen.findByText("Ya se lo recordaste hoy")).toBeTruthy();
  });

  it("hides «Recordar» when the debtor has no account", async () => {
    serve({}, balancesFixture());
    await renderApp(<SettleScreen tripId={TRIP_ID} from={LUIS_ID} to={ME_ID} />);
    await screen.findByText("Luis te paga 26,44 €");
    expect(screen.queryByRole("button", { name: /Recordar a/ })).toBeNull();
  });

  it("says nothing is left when the debt is gone", async () => {
    serve({}, balancesFixture({ transfers: [] }));
    await renderApp(<SettledScreen tripId={TRIP_ID} from={ANA_ID} to={ME_ID} />);
    expect(await screen.findByText("Ana ya no te debe nada")).toBeTruthy();
  });

  it("offline, the payment waits in the queue and «Pago registrado» opens", async () => {
    const calls = serve();
    await renderApp(<SettleScreen tripId={TRIP_ID} from={ANA_ID} to={ME_ID} />);
    const button = await screen.findByRole("button", { name: "Marcar como pagado" });
    await setNetwork({ online: false });
    await fireEvent.press(button);
    await waitFor(() => {
      expect(mockRouter.replace).toHaveBeenCalledWith(
        `/viajes/${TRIP_ID}/pagado?from=${ANA_ID}&to=${ME_ID}`,
      );
    });
    expect(calls.some((c) => c.key === `POST ${base}/pagos`)).toBe(false);
    expect(await outboxOf()).toMatchObject([
      {
        kind: "recordSettlement",
        status: "pending",
        payload: { from: ANA_ID, to: ME_ID, amountMinor: 913, method: "cash" },
      },
    ]);
  });

  it("a 5xx after it may have arrived waits in the queue as sent (attempted)", async () => {
    serve({ [`POST ${base}/pagos`]: () => apiError(504, "GATEWAY_TIMEOUT") });
    await renderApp(<SettleScreen tripId={TRIP_ID} from={ANA_ID} to={ME_ID} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Marcar como pagado" }));
    await waitFor(() => {
      expect(mockRouter.replace).toHaveBeenCalled();
    });
    expect(await outboxOf()).toMatchObject([
      { kind: "recordSettlement", status: "pending", attempted: true },
    ]);
  });

  it("trying again by hand after an error sends the same payment id (no repeated payment)", async () => {
    let first = true;
    const calls = serve({
      [`POST ${base}/pagos`]: () => {
        if (!first) return reply(201, {});
        first = false;
        return apiError(403, "FORBIDDEN");
      },
    });
    await renderApp(<SettleScreen tripId={TRIP_ID} from={ANA_ID} to={ME_ID} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Marcar como pagado" }));
    await waitFor(() => {
      expect(calls.filter((c) => c.key === `POST ${base}/pagos`)).toHaveLength(1);
    });
    await fireEvent.press(await screen.findByRole("button", { name: "Marcar como pagado" }));
    await waitFor(() => {
      expect(mockRouter.replace).toHaveBeenCalled();
    });
    const ids = calls
      .filter((c) => c.key === `POST ${base}/pagos`)
      .map((c) => (c.body as { id: string }).id);
    expect(ids).toHaveLength(2);
    expect(ids[1]).toBe(ids[0]);
  });
});
