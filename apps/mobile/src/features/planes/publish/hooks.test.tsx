import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import { useState } from "react";
import { Pressable, Text } from "react-native";
import "../../../lib/i18n";
import { setNetwork } from "../../../lib/offlineTesting";
import { installFakeApi, reply } from "../../../lib/testing";
import { renderApp, stopId } from "../testing";
import { DetailsScreen } from "./DetailsScreen";
import { StopsScreen } from "./StopsScreen";
import { draftFixture, PLAN } from "./testing";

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
jest.mock("expo-router", () => ({
  useRouter: () => mockRouter,
  usePreventRemove: () => jest.fn(),
}));

const BASE = `/v1/mis-planes/${PLAN}/borrador`;

beforeEach(async () => {
  jest.clearAllMocks();
  await setNetwork({ online: true });
});

/** De las paradas se vuelve a los detalles con la misma caché, como en la pila. */
function Wizard() {
  const [step, setStep] = useState(3);
  return step === 3 ? (
    <>
      <StopsScreen planId={PLAN} />
      <Pressable
        accessibilityRole="button"
        onPress={() => {
          setStep(2);
        }}
      >
        <Text>atrás</Text>
      </Pressable>
    </>
  ) : (
    <DetailsScreen planId={PLAN} missing={undefined} />
  );
}

describe("guardado del borrador", () => {
  it("waits for the save in flight and does not send back what it replaced", async () => {
    const base = draftFixture({ step: 3 });
    // Con los detalles completos: «Continuar» no deja pasar si falta algo.
    const draft = {
      ...base,
      details: {
        ...base.details,
        summary: "Tres días andando por Kioto, sin prisa.",
        categories: ["cultura" as const],
        tips: ["Uno.", "Dos.", "Tres."],
      },
    };
    const sent: { itinerary: { stops: { id: string }[] }[]; step: number }[] = [];
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    let calls: ReturnType<typeof installFakeApi> = [];
    let stored = draft;
    calls = installFakeApi({
      [`GET ${BASE}`]: () => reply(200, stored),
      [`GET ${BASE}/presupuesto`]: () => reply(200, { perPersonPerDayEur: null }),
      [`PUT ${BASE}`]: async () => {
        const body = calls.at(-1)?.body as (typeof sent)[number];
        sent.push(body);
        if (sent.length === 1) await held;
        stored = { ...stored, ...(body as object) };
        return reply(200, stored);
      },
    });
    await renderApp(<Wizard />, { signedIn: true });

    await fireEvent(await screen.findByTestId("draggable-list"), "dragEnd", { from: 1, to: 0 });
    await fireEvent.press(screen.getByRole("button", { name: "atrás" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Continuar" }));
    await waitFor(() => {
      expect(sent).toHaveLength(1);
    });
    expect(mockRouter.push).not.toHaveBeenCalled();

    release();
    await waitFor(() => {
      expect(mockRouter.push).toHaveBeenCalledWith(`/publicar/${PLAN}/paradas`);
    });
    expect(sent).toHaveLength(2);
    expect(sent[1]?.itinerary[0]?.stops.map((s) => s.id)).toEqual([stopId(2), stopId(1)]);
    expect(sent[1]?.step).toBe(3);
  });

  it("quitar la insignia la quita en el servidor aunque falle el primer guardado", async () => {
    const base = draftFixture({ step: 2, badgeRequested: true });
    const draft = {
      ...base,
      details: {
        ...base.details,
        summary: "Tres días andando por Kioto, sin prisa.",
        categories: ["cultura" as const],
        tips: ["Uno.", "Dos.", "Tres."],
      },
    };
    const sent: Record<string, unknown>[] = [];
    let calls: ReturnType<typeof installFakeApi> = [];
    // Como la API: lo que no llega en el cuerpo se queda como estaba.
    let stored = draft;
    calls = installFakeApi({
      [`GET ${BASE}`]: () => reply(200, stored),
      [`GET ${BASE}/presupuesto`]: () => reply(200, { perPersonPerDayEur: null }),
      // El primer guardado (el de la casilla) no llega: queda en la copia del móvil.
      [`PUT ${BASE}`]: () => {
        const body = calls.at(-1)?.body as Record<string, unknown>;
        sent.push(body);
        if (sent.length === 1) return reply(503, {});
        stored = { ...stored, ...body };
        return reply(200, stored);
      },
    });
    function Steps() {
      const [step, setStep] = useState(2);
      return step === 2 ? (
        <>
          <DetailsScreen planId={PLAN} missing={undefined} />
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              setStep(3);
            }}
          >
            <Text>adelante</Text>
          </Pressable>
        </>
      ) : step === 3 ? (
        <>
          <StopsScreen planId={PLAN} />
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              setStep(4);
            }}
          >
            <Text>fuera</Text>
          </Pressable>
        </>
      ) : null;
    }
    await renderApp(<Steps />, { signedIn: true });
    await fireEvent.press(
      await screen.findByRole("checkbox", { name: 'Solicitar la insignia "Plan probado"' }),
    );
    await fireEvent.press(screen.getByRole("button", { name: "adelante" }));
    await waitFor(() => {
      expect(sent.length).toBeGreaterThanOrEqual(1);
    });
    expect(sent[0]).toMatchObject({ badgeRequested: false });
    await fireEvent(await screen.findByTestId("draggable-list"), "dragEnd", { from: 1, to: 0 });
    await fireEvent.press(screen.getByRole("button", { name: "fuera" }));
    // Lo que queda en el servidor tras guardar las paradas: sin la insignia.
    await waitFor(() => {
      expect(stored.itinerary[0]?.stops[0]?.id).toBe(stopId(2));
    });
    expect(stored.badgeRequested).toBe(false);
  });
});
