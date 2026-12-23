import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import { Share } from "react-native";
import "../../lib/i18n";
import { setNetwork } from "../../lib/offlineTesting";
import { apiError, installFakeApi, reply } from "../../lib/testing";
import { enqueue } from "./offline/outbox";
import { BalancesScreen } from "./BalancesScreen";
import {
  ANA_ID,
  balancesFixture,
  eur,
  LUIS_ID,
  ME_ID,
  PROFILE_ID,
  renderApp,
  resetOutbox,
  SETTLEMENT_ID,
  summaryFixture,
  TRIP_ID,
  travelersFixture,
  tripFixture,
} from "./testing";

jest.mock("../../lib/api");
jest.mock("expo-secure-store", () =>
  jest
    .requireActual<typeof import("../../lib/secureStoreMock")>("../../lib/secureStoreMock")
    .secureStoreMock(),
);
const mockRouter = { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: () => true };
jest.mock("expo-router", () => ({
  useRouter: () => mockRouter,
  useFocusEffect: (effect: () => undefined) => {
    jest
      .requireActual<typeof import("../../lib/focusEffectMock")>("../../lib/focusEffectMock")
      .useFocusEffectMock(effect);
  },
}));

const share = jest.spyOn(Share, "share");
beforeEach(() => {
  jest.clearAllMocks();
  share.mockResolvedValue({ action: Share.sharedAction, activityType: undefined });
});

// La cola y la red de cada test se restablecen aunque el test falle a mitad.
afterEach(async () => {
  await setNetwork({ online: true });
  await resetOutbox();
});

const base = `/v1/viajes/${TRIP_ID}`;

function serve(
  extra: Record<string, () => Response | Promise<Response>> = {},
  { role = "organizer", balances = balancesFixture() } = {},
) {
  return installFakeApi({
    [`GET ${base}`]: () => reply(200, tripFixture({ myRole: role as "organizer" })),
    [`GET ${base}/viajeros`]: () => reply(200, travelersFixture()),
    [`GET ${base}/saldos`]: () => reply(200, balances),
    ...extra,
  });
}

const NEW_EXPENSE = "0190a000-0000-7000-8000-0000000000c9";
const NEW_PAYMENT = "0190a000-0000-7000-8000-0000000000d9";

/** Dos cambios sin enviar: una cena de 60,00 € que pagó Ana entre las dos, y Luis te pagó 10,00 €. */
async function queueTwoChanges(): Promise<void> {
  await resetOutbox();
  await enqueue(PROFILE_ID, {
    tripId: TRIP_ID,
    kind: "createExpense",
    targetId: NEW_EXPENSE,
    payload: {
      description: "Cena en Gion",
      category: "food",
      amount: eur(6000),
      spentAt: "2030-10-15T20:00:00.000Z",
      paidBy: ANA_ID,
      stopId: null,
      split: { mode: "equal", participants: [ME_ID, ANA_ID] },
    },
  });
  await enqueue(PROFILE_ID, {
    tripId: TRIP_ID,
    kind: "recordSettlement",
    targetId: NEW_PAYMENT,
    payload: {
      from: LUIS_ID,
      to: ME_ID,
      amountMinor: 1000,
      method: "cash",
      recordedAt: "2030-10-15T21:00:00.000Z",
    },
  });
}

describe("BalancesScreen", () => {
  it("shows the totals, how to settle and the balance of each person", async () => {
    serve();
    await renderApp(<BalancesScreen tripId={TRIP_ID} />);
    expect(await screen.findByText("Total del viaje")).toBeTruthy();
    expect(screen.getByText("148,30 €")).toBeTruthy();
    expect(screen.getByText("49,43 €")).toBeTruthy();
    expect(screen.getByText("Te deben 35,57 €")).toBeTruthy();
    expect(screen.getByText("Cómo liquidar")).toBeTruthy();
    expect(screen.getByText("Ana paga a ti")).toBeTruthy();
    expect(screen.getByText("26,44 €")).toBeTruthy();
    expect(screen.getByText("+35,57 €")).toBeTruthy();
    expect(screen.getByText("\u22129,13 €")).toBeTruthy();
    expect(screen.getByText("Tú")).toBeTruthy();
    expect(
      screen.getByText("Luis no tiene cuenta: puedes mandarle el resumen con Exportar"),
    ).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Marcar pagado" })).toHaveLength(2);
    // Luis no tiene cuenta: no se le puede recordar.
    expect(screen.getAllByRole("button", { name: "Recordar" })).toHaveLength(1);
  });

  it("writes the debts in third person when you are not part of them", async () => {
    const mine = balancesFixture();
    serve(
      {},
      {
        balances: balancesFixture({
          transfers: [{ from: LUIS_ID, to: ANA_ID, amount: eur(500) }],
          people: mine.people.map((p) => ({ ...p, active: p.participantId !== ANA_ID })),
        }),
      },
    );
    await renderApp(<BalancesScreen tripId={TRIP_ID} />);
    expect(await screen.findByText("Luis paga a Ana")).toBeTruthy();
    expect(screen.getByText("(ya no está)")).toBeTruthy();
  });

  it("hides «Marcar pagado», «Recordar» and «Exportar» from a viewer", async () => {
    serve({}, { role: "viewer" });
    await renderApp(<BalancesScreen tripId={TRIP_ID} />);
    await screen.findByText("Cómo liquidar");
    expect(screen.queryByText("Marcar pagado")).toBeNull();
    expect(screen.queryByText("Recordar")).toBeNull();
    expect(screen.queryByText("Exportar resumen")).toBeNull();
  });

  it("opens «Liquidar» for that debt", async () => {
    serve();
    await renderApp(<BalancesScreen tripId={TRIP_ID} />);
    const [first] = await screen.findAllByRole("button", { name: "Marcar pagado" });
    if (first === undefined) throw new Error("sin botón");
    await fireEvent.press(first);
    expect(mockRouter.push).toHaveBeenCalledWith(
      `/viajes/${TRIP_ID}/liquidar?from=${ANA_ID}&to=${ME_ID}`,
    );
  });

  it("«Exportar resumen» shares the text from the API", async () => {
    serve({ [`GET ${base}/gastos/resumen-texto`]: () => reply(200, { text: "Kioto: 148,30 €" }) });
    await renderApp(<BalancesScreen tripId={TRIP_ID} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Exportar resumen" }));
    await waitFor(() => {
      expect(share).toHaveBeenCalledWith({ message: "Kioto: 148,30 €" });
    });
  });

  it("enables «Exportar resumen» again when the share sheet rejects", async () => {
    serve({ [`GET ${base}/gastos/resumen-texto`]: () => reply(200, { text: "Kioto: 148,30 €" }) });
    share.mockRejectedValueOnce(new Error("share failed"));
    await renderApp(<BalancesScreen tripId={TRIP_ID} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Exportar resumen" }));
    await waitFor(() => {
      expect(share).toHaveBeenCalledTimes(1);
    });
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Exportar resumen" })).toBeEnabled();
    });
  });

  it("«Deshacer» deletes the payment and reloads the balances", async () => {
    let paid = true;
    const calls = serve({
      [`GET ${base}/saldos`]: () =>
        reply(
          200,
          paid
            ? balancesFixture({
                settlements: [
                  {
                    id: SETTLEMENT_ID,
                    from: ANA_ID,
                    to: ME_ID,
                    amount: eur(500),
                    method: "cash",
                    recordedAt: "2030-10-14T10:00:00.000Z",
                    createdBy: { participantId: ME_ID, name: "Juanma" },
                    createdAt: "2030-10-14T10:00:00.000Z",
                  },
                ],
              })
            : balancesFixture(),
        ),
      [`DELETE ${base}/pagos/${SETTLEMENT_ID}`]: () => {
        paid = false;
        return reply(204);
      },
    });
    await renderApp(<BalancesScreen tripId={TRIP_ID} />);
    expect(await screen.findByText("Ana te pagó 5,00 €")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Deshacer" }));
    await waitFor(() => {
      expect(screen.queryByText("Ana te pagó 5,00 €")).toBeNull();
    });
    expect(calls.filter((c) => c.key === `DELETE ${base}/pagos/${SETTLEMENT_ID}`)).toHaveLength(1);
    expect(calls.filter((c) => c.key === `GET ${base}/saldos`).length).toBeGreaterThan(1);
  });

  it("«Recordar» says it was sent, and «Ya se lo recordaste hoy» on a 429", async () => {
    let attempts = 0;
    const calls = serve({
      [`POST ${base}/saldos/recordar`]: () =>
        ++attempts === 1 ? reply(204) : apiError(429, "REMINDER_TOO_SOON"),
    });
    await renderApp(<BalancesScreen tripId={TRIP_ID} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Recordar" }));
    expect(await screen.findByText("Le hemos mandado el recordatorio.")).toBeTruthy();
    expect(calls.find((c) => c.key === `POST ${base}/saldos/recordar`)?.body).toEqual({
      from: ANA_ID,
      to: ME_ID,
    });
    await fireEvent.press(screen.getByRole("button", { name: "Recordar" }));
    expect(await screen.findByText("Ya se lo recordaste hoy")).toBeTruthy();
  });

  it("offline with two unsent changes says «Provisional · 2 cambios sin enviar» and counts them", async () => {
    await queueTwoChanges();
    serve({
      [`GET ${base}/gastos/lista`]: () => reply(200, { expenses: summaryFixture().recent }),
    });
    await renderApp(<BalancesScreen tripId={TRIP_ID} />);
    expect(await screen.findByText("Provisional · 2 cambios sin enviar")).toBeTruthy();
    // La red se corta: se sigue viendo lo calculado en el móvil.
    installFakeApi(
      new Proxy(
        {},
        {
          get: () => () => {
            throw new TypeError("Network request failed");
          },
        },
      ),
    );
    await setNetwork({ online: false });
    expect(screen.getByText("Provisional · 2 cambios sin enviar")).toBeTruthy();
    // Ceremonia (35,00) y desayuno (10,90) que pagaste tú, a medias con Ana; la cena de Ana, a
    // medias; y Luis te pagó 10,00: debes 17,05 €.
    expect(screen.getByText("Debes 17,05 €")).toBeTruthy();
    expect(screen.getByText("Luis te pagó 10,00 €")).toBeTruthy();
  });

  it("without unsent changes there is no provisional mark", async () => {
    serve();
    await renderApp(<BalancesScreen tripId={TRIP_ID} />);
    expect(await screen.findByText("Total del viaje")).toBeTruthy();
    expect(screen.queryByText(/Provisional/)).toBeNull();
  });
});
