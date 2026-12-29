import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import "../../../lib/i18n";
import { setNetwork } from "../../../lib/offlineTesting";
import { installFakeApi, reply } from "../../../lib/testing";
import { renderApp, stopId } from "../testing";

jest.mock("../../../lib/api");
jest.mock("expo-secure-store", () =>
  jest
    .requireActual<typeof import("../../../lib/secureStoreMock")>("../../../lib/secureStoreMock")
    .secureStoreMock(),
);
const mockRouter = {
  push: jest.fn(),
  replace: jest.fn(),
  back: jest.fn(),
  dismissTo: jest.fn(),
  dismissAll: jest.fn(),
  canGoBack: () => true,
  canDismiss: () => true,
};
jest.mock("expo-router", () => ({ useRouter: () => mockRouter }));

beforeEach(async () => {
  jest.clearAllMocks();
  await setNetwork({ online: true });
});

const press = async (name: string | RegExp) => {
  await fireEvent.press(await screen.findByRole("button", { name }));
};
import { StopsScreen } from "./StopsScreen";
import { draftFixture, PLAN } from "./testing";

const BASE = `/v1/mis-planes/${PLAN}/borrador`;
type Body = {
  step: number;
  itinerary: { day: number; title: string; stops: Record<string, unknown>[] }[];
  selection: unknown[];
};

function serve(
  draft = draftFixture({ step: 3 }),
  extra: Parameters<typeof installFakeApi>[0] = {},
) {
  return installFakeApi({
    [`GET ${BASE}`]: () => reply(200, draft),
    [`PUT ${BASE}`]: () => reply(200, draft),
    ...extra,
  });
}

const show = () => renderApp(<StopsScreen planId={PLAN} />, { signedIn: true });

const saved = (calls: ReturnType<typeof installFakeApi>) =>
  calls.filter((c) => c.key === `PUT ${BASE}`).at(-1)?.body as Body;

const next = async () => {
  await press("Continuar");
  await waitFor(() => {
    expect(mockRouter.push).toHaveBeenCalledWith(`/publicar/${PLAN}/revisar`);
  });
};

describe("Publicar 3: paradas y consejos", () => {
  it("lists the stops of each day with whether their tip is there", async () => {
    serve();
    await show();
    expect(await screen.findByText("Desayuno en Nishiki")).toBeOnTheScreen();
    expect(screen.getByText("Santuario Yasaka")).toBeOnTheScreen();
    expect(screen.getByText("1 de 3")).toBeOnTheScreen();
    expect(screen.getByText("Consejo añadido")).toBeOnTheScreen();
    expect(screen.getByText("Falta tu consejo")).toBeOnTheScreen();
    expect(screen.queryByText("Cena en Pontocho")).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Día 2" }));
    expect(screen.getByText("Cena en Pontocho")).toBeOnTheScreen();
    expect(screen.queryByText("Añadir parada")).toBeNull();
  });

  it("reorders the stops of a day", async () => {
    const calls = serve();
    await show();
    const list = await screen.findByTestId("draggable-list");
    await fireEvent(list, "dragEnd", { from: 1, to: 0 });
    await next();
    expect(saved(calls).itinerary[0]?.stops.map((s) => s["id"])).toEqual([stopId(2), stopId(1)]);
    expect(saved(calls).step).toBe(4);
  });

  it("edits type, neighbourhood, price, what to do, tip and «Rincón»", async () => {
    const calls = serve();
    await show();
    await press("Editar Santuario Yasaka");
    await fireEvent.changeText(screen.getByLabelText("Hora"), "11:00");
    await fireEvent.changeText(screen.getByLabelText("Tipo"), "santuario");
    await fireEvent.changeText(screen.getByLabelText("Barrio"), "Gion");
    await fireEvent.press(screen.getByRole("radio", { name: "Gratis" }));
    await fireEvent.changeText(screen.getByLabelText("Qué hacer"), "Pasea al atardecer.");
    await fireEvent.changeText(screen.getByLabelText("Tu consejo"), "Entra por detrás.");
    await fireEvent.press(screen.getByRole("checkbox", { name: "Rincón" }));
    await press("Guardar parada");
    expect(screen.getByText("2 de 3")).toBeOnTheScreen();
    await next();
    expect(saved(calls).itinerary[0]?.stops[1]).toMatchObject({
      time: "11:00",
      kind: "santuario",
      neighborhood: "Gion",
      priceLevel: "gratis",
      whatToDo: "Pasea al atardecer.",
      tip: "Entra por detrás.",
      isHiddenGem: true,
    });
  });

  it("does not accept a time that is not HH:MM", async () => {
    serve();
    await show();
    await press("Editar Santuario Yasaka");
    await fireEvent.changeText(screen.getByLabelText("Hora"), "25:00");
    await press("Guardar parada");
    expect(screen.getByText("Escribe la hora como 09:30.")).toBeOnTheScreen();
  });

  it("removes a stop, its photos and the day that stays empty", async () => {
    const draft = draftFixture({
      step: 3,
      selection: [
        {
          stopId: stopId(1),
          source: { kind: "trip", mediaId: stopId(91) },
          position: 0,
          people: "none",
        },
      ],
    });
    const calls = serve(draft);
    await show();
    await press("Editar Desayuno en Nishiki");
    await press("Quitar parada");
    await press("Sí, quitarla");
    await press("Editar Santuario Yasaka");
    await press("Quitar parada");
    await press("Sí, quitarla");
    await next();
    expect(saved(calls).itinerary).toEqual([
      expect.objectContaining({
        day: 1,
        title: "Día 1",
        stops: [expect.objectContaining({ id: stopId(3) })],
      }),
    ]);
    expect(saved(calls).selection).toEqual([]);
  });

  it("«Volver a cargar desde el viaje» saves first and paints what comes back", async () => {
    const reloaded = draftFixture({ step: 3 });
    const first = reloaded.itinerary[0]?.stops[0];
    if (first) first.name = "Mercado Nishiki";
    const calls = serve(draftFixture({ step: 3 }), {
      [`POST ${BASE}/recargar`]: () => reply(200, reloaded),
    });
    await show();
    await press("Volver a cargar desde el viaje");
    expect(screen.getByText(/perderás el orden/)).toBeOnTheScreen();
    await press("Sí, volver a cargar");
    expect(await screen.findByText("Mercado Nishiki")).toBeOnTheScreen();
    expect(calls.map((c) => c.key).slice(-2)).toEqual([`PUT ${BASE}`, `POST ${BASE}/recargar`]);
  });

  it("cancelling the reload or the removal changes nothing", async () => {
    const calls = serve();
    await show();
    await press("Volver a cargar desde el viaje");
    await press("Cancelar");
    await press("Editar Santuario Yasaka");
    await press("Quitar parada");
    expect(screen.getByText("¿Quitar esta parada?")).toBeOnTheScreen();
    await press("Cancelar");
    await press("Guardar parada");
    expect(screen.getByText("Santuario Yasaka")).toBeOnTheScreen();
    expect(calls.map((c) => c.key)).toEqual([`GET ${BASE}`]);
  });

  it("says what to do with a stop without location or name", async () => {
    const draft = draftFixture({ step: 3 });
    const [first, second] = draft.itinerary[0]?.stops ?? [];
    if (first) first.lat = null;
    if (second) second.name = "";
    serve(draft);
    await show();
    expect(
      await screen.findByText("Falta la ubicación: quítala o vuelve a cargar desde el viaje"),
    ).toBeOnTheScreen();
    expect(
      screen.getByText("Falta el nombre: quítala o vuelve a cargar desde el viaje"),
    ).toBeOnTheScreen();
  });

  it("the drag handle reaches 44 px wide", async () => {
    serve();
    await show();
    const handle = await screen.findByRole("button", { name: "Reordenar Desayuno en Nishiki" });
    expect(handle.props["hitSlop"]).toEqual({ left: 8, right: 8 });
  });

  it("going back saves what was edited", async () => {
    const calls = serve();
    const view = await show();
    const list = await screen.findByTestId("draggable-list");
    await fireEvent(list, "dragEnd", { from: 1, to: 0 });
    await view.unmount();
    await waitFor(() => {
      expect(saved(calls)).toBeDefined();
    });
    expect(saved(calls).step).toBe(3);
  });

  it("marks the stops that still need something to be sent", async () => {
    const draft = draftFixture({ step: 3 });
    const first = draft.itinerary[0]?.stops[0];
    if (first) {
      first.time = null;
      first.priceLevel = null;
    }
    serve(draft);
    await show();
    expect(await screen.findByText("Falta la hora y el nivel de precio")).toBeOnTheScreen();
  });
});

describe("Publicar 3: fotos de cada parada", () => {
  it("says how many are chosen and opens the stop album after saving", async () => {
    const calls = serve(
      draftFixture({
        step: 3,
        selection: [
          {
            stopId: stopId(1),
            source: { kind: "trip", mediaId: "f3000000-0000-4000-8000-000000000001" },
            position: 0,
            people: "none",
          },
        ],
      }),
    );
    await show();
    expect(await screen.findByText("Fotos y vídeo · 1")).toBeOnTheScreen();
    await press("Fotos y vídeo de Santuario Yasaka");
    await waitFor(() => {
      expect(mockRouter.push).toHaveBeenCalledWith(`/publicar/${PLAN}/parada/${stopId(2)}`);
    });
    expect(calls.map((c) => c.key)).toContain(`PUT ${BASE}`);
  });
});
