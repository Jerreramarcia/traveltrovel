import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import Storage from "expo-sqlite/kv-store";
import { useState } from "react";
import { AppState, type AppStateStatus, Pressable, Text } from "react-native";
import "../../../lib/i18n";
import { setNetwork } from "../../../lib/offlineTesting";
import { apiError, installFakeApi, reply, sessionFixture } from "../../../lib/testing";
import { accountSignedOut } from "../../sinconexion";
import { renderApp } from "../testing";
import { DetailsScreen } from "./DetailsScreen";
import { draftCopyKey, updateOf, writeDraftCopy } from "./draftCopy";
import { StopsScreen } from "./StopsScreen";
import { draftFixture as emptyDraft, PLAN } from "./testing";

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
  canGoBack: () => true,
};
jest.mock("expo-router", () => ({
  useRouter: () => mockRouter,
  usePreventRemove: () => jest.fn(),
}));

const BASE = `/v1/mis-planes/${PLAN}/borrador`;
const PROFILE = sessionFixture().user.id;

beforeEach(async () => {
  jest.clearAllMocks();
  await Storage.clear();
  await setNetwork({ online: true });
});

/** Con el resumen ya escrito: así abrir la pantalla no propone nada que haya que guardar. */
function draftFixture(overrides: Parameters<typeof emptyDraft>[0] = {}) {
  const draft = emptyDraft(overrides);
  return { ...draft, details: { ...draft.details, summary: "Tres días andando por Kioto." } };
}

/** El servidor falso guarda lo que se le manda; `fail` hace fallar los siguientes `PUT`. */
function serve(draft = draftFixture()) {
  const server = { draft, fail: null as number | null };
  const calls = installFakeApi({
    [`GET ${BASE}`]: () => reply(200, server.draft),
    [`GET ${BASE}/presupuesto`]: () => reply(200, { perPersonPerDayEur: null }),
    [`PUT ${BASE}`]: () => {
      if (server.fail !== null) return apiError(server.fail, "ID_CONFLICT");
      server.draft = { ...server.draft, ...(calls.at(-1)?.body as object) };
      return reply(200, server.draft);
    },
  });
  const puts = () => calls.filter((call) => call.key === `PUT ${BASE}`);
  return { server, puts };
}

const show = () => renderApp(<DetailsScreen planId={PLAN} />, { signedIn: true });
const title = () => screen.findByLabelText("Título del plan");
const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));
const sent = (body: unknown) => (body as { details: { title: string } }).details.title;

describe("autoguardado", () => {
  it("2000 ms después de escribir hace un PUT, y uno solo tras dos cambios seguidos", async () => {
    const { puts } = serve();
    await show();
    await fireEvent.changeText(await title(), "Kioto a pie");
    await wait(1000);
    await fireEvent.changeText(await title(), "Kioto a pie y en tren");
    await wait(1500);
    expect(puts()).toHaveLength(0);
    await waitFor(() => {
      expect(puts()).toHaveLength(1);
    });
    expect(sent(puts()[0]?.body)).toBe("Kioto a pie y en tren");
    await wait(2200);
    expect(puts()).toHaveLength(1);
  }, 15000);

  it("abrir sin cambiar nada no guarda", async () => {
    const { puts } = serve();
    const view = await show();
    await title();
    await wait(2200);
    await view.unmount();
    expect(puts()).toHaveLength(0);
  }, 10000);

  it("un PUT fallido dice «Sin guardar · Reintentar», y «Reintentar» lo repite", async () => {
    const { server, puts } = serve();
    server.fail = 500;
    await show();
    await fireEvent.changeText(await title(), "Kioto a pie");
    const retry = await screen.findByRole(
      "button",
      { name: "Sin guardar · Reintentar" },
      { timeout: 4000 },
    );
    server.fail = null;
    await fireEvent.press(retry);
    await waitFor(() => {
      expect(puts()).toHaveLength(2);
    });
    await waitFor(() => {
      expect(screen.queryByText("Sin guardar · Reintentar")).toBeNull();
    });
    expect(sent(puts()[1]?.body)).toBe("Kioto a pie");
  }, 10000);

  it("cada PUT lleva If-Match con el updatedAt del último borrador guardado", async () => {
    let saves = 0;
    let stored = draftFixture({ updatedAt: "2026-12-30T10:00:00.000Z" });
    const calls = installFakeApi({
      [`GET ${BASE}`]: () => reply(200, stored),
      [`GET ${BASE}/presupuesto`]: () => reply(200, { perPersonPerDayEur: null }),
      [`PUT ${BASE}`]: () => {
        saves += 1;
        stored = {
          ...stored,
          ...(calls.at(-1)?.body as object),
          updatedAt: `2026-12-30T10:00:0${String(saves)}.000Z`,
        };
        return reply(200, stored);
      },
    });
    const puts = () => calls.filter((call) => call.key === `PUT ${BASE}`);
    await show();
    await fireEvent.changeText(await title(), "Kioto a pie");
    await waitFor(
      () => {
        expect(puts()).toHaveLength(1);
      },
      { timeout: 4000 },
    );
    await fireEvent.changeText(await title(), "Kioto a pie y en tren");
    await waitFor(
      () => {
        expect(puts()).toHaveLength(2);
      },
      { timeout: 4000 },
    );
    expect(puts().map((call) => call.ifMatch)).toEqual([
      "2026-12-30T10:00:00.000Z",
      "2026-12-30T10:00:01.000Z",
    ]);
  }, 15000);

  it("si otro dispositivo guardó después (412), recarga el borrador, lo enseña y avisa", async () => {
    let stored = draftFixture({ updatedAt: "2026-12-30T10:00:00.000Z" });
    const calls = installFakeApi({
      [`GET ${BASE}`]: () => reply(200, stored),
      [`GET ${BASE}/presupuesto`]: () => reply(200, { perPersonPerDayEur: null }),
      [`PUT ${BASE}`]: () => apiError(412, "PRECONDITION_FAILED"),
    });
    const puts = () => calls.filter((call) => call.key === `PUT ${BASE}`);
    await show();
    await title();
    // Mientras, la tableta guarda otro título.
    stored = {
      ...stored,
      details: { ...stored.details, title: "Desde la tableta" },
      updatedAt: "2026-12-30T10:05:00.000Z",
    };
    await fireEvent.changeText(await title(), "Desde el móvil");
    expect(
      await screen.findByText(
        "Este borrador ha cambiado en otro dispositivo. Te enseñamos lo último que se guardó.",
        undefined,
        { timeout: 4000 },
      ),
    ).toBeOnTheScreen();
    expect(await screen.findByDisplayValue("Desde la tableta")).toBeOnTheScreen();
    expect(await Storage.getItem(draftCopyKey(PROFILE, PLAN))).toBeNull();
    await wait(2200);
    expect(puts()).toHaveLength(1);
  }, 15000);

  it("antes del PUT deja una copia local, que se borra al guardar", async () => {
    const { server } = serve();
    server.fail = 500;
    await show();
    await fireEvent.changeText(await title(), "Kioto a pie");
    await screen.findByText("Sin guardar · Reintentar", undefined, { timeout: 4000 });
    const key = draftCopyKey(PROFILE, PLAN);
    expect(key).toBe(`draft.${PROFILE}.${PLAN}.v1`);
    expect(await Storage.getItem(key)).toContain("Kioto a pie");
    server.fail = null;
    await fireEvent.press(screen.getByRole("button", { name: "Sin guardar · Reintentar" }));
    await waitFor(async () => {
      expect(await Storage.getItem(key)).toBeNull();
    });
  }, 10000);

  it("con una copia local más nueva que la del servidor se abre la copia, y se guarda", async () => {
    const draft = draftFixture();
    const { puts } = serve(draft);
    await writeDraftCopy(PROFILE, PLAN, updateOf(draft), {
      ...updateOf(draft),
      details: { ...draft.details, title: "Lo que escribí" },
    });
    await show();
    expect(await screen.findByDisplayValue("Lo que escribí")).toBeOnTheScreen();
    await waitFor(() => {
      expect(puts()).toHaveLength(1);
    });
    expect(sent(puts()[0]?.body)).toBe("Lo que escribí");
  });

  it("si el servidor cambió después de la copia, manda el servidor y la copia se borra", async () => {
    const draft = draftFixture();
    const { puts } = serve(draft);
    const before = { ...updateOf(draft), details: { ...draft.details, title: "Muy vieja" } };
    await writeDraftCopy(PROFILE, PLAN, before, {
      ...before,
      details: { ...draft.details, title: "Lo que escribí" },
    });
    await show();
    expect(await screen.findByDisplayValue("Kioto en 3 días")).toBeOnTheScreen();
    expect(puts()).toHaveLength(0);
    expect(await Storage.getItem(draftCopyKey(PROFILE, PLAN))).toBeNull();
  });

  it("al cerrar la sesión la copia se borra", async () => {
    const draft = draftFixture();
    await writeDraftCopy(PROFILE, PLAN, updateOf(draft), updateOf(draft));
    await accountSignedOut(PROFILE, "signOut");
    expect(await Storage.getItem(draftCopyKey(PROFILE, PLAN))).toBeNull();
  });
});

/** De las paradas se va a los detalles y se vuelve, con la misma caché. */
function Wizard() {
  const [step, setStep] = useState(3);
  return (
    <>
      <Pressable
        accessibilityRole="button"
        onPress={() => {
          setStep((now) => (now === 3 ? 2 : 3));
        }}
      >
        <Text>cambiar de paso</Text>
      </Pressable>
      {step === 3 ? <StopsScreen planId={PLAN} /> : <DetailsScreen planId={PLAN} />}
    </>
  );
}

describe("lo escrito no se pierde ni se pisa", () => {
  const change = () => fireEvent.press(screen.getByRole("button", { name: "cambiar de paso" }));
  type Body = { itinerary: { stops: { name: string }[] }[]; details: { categories: string[] } };
  const names = (body: unknown) => (body as Body).itinerary[0]?.stops.map((stop) => stop.name);

  it("al volver a un paso tras un guardado fallido se ve lo pendiente y no se pisa", async () => {
    const { server, puts } = serve(draftFixture({ step: 3 }));
    server.fail = 500;
    await renderApp(<Wizard />, { signedIn: true });
    await fireEvent(await screen.findByTestId("draggable-list"), "dragEnd", { from: 1, to: 0 });
    await change();
    await screen.findByText("Paso 2 de 4 · Detalles");
    await waitFor(() => {
      expect(puts().length).toBeGreaterThan(0);
    });
    await change();
    await screen.findByTestId("draggable-list");
    const shown = screen.getAllByRole("button", { name: /^Editar / });
    expect(shown[0]?.props["accessibilityLabel"]).toBe("Editar Santuario Yasaka");
    server.fail = null;
    const sent = puts().length;
    await fireEvent.press(screen.getByRole("button", { name: "Editar Desayuno en Nishiki" }));
    await fireEvent.changeText(screen.getByLabelText("Tu consejo"), "Otro consejo.");
    await fireEvent.press(screen.getByRole("button", { name: "Guardar parada" }));
    await waitFor(
      () => {
        expect(puts().length).toBeGreaterThan(sent);
      },
      { timeout: 4000 },
    );
    expect(names(puts().at(-1)?.body)).toEqual(["Santuario Yasaka", "Desayuno en Nishiki"]);
  }, 15000);

  it("deshacer un cambio mientras se está guardando también se guarda", async () => {
    const draft = draftFixture();
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    const bodies: Body[] = [];
    const calls = installFakeApi({
      [`GET ${BASE}`]: () => reply(200, draft),
      [`GET ${BASE}/presupuesto`]: () => reply(200, { perPersonPerDayEur: null }),
      [`PUT ${BASE}`]: async () => {
        const body = calls.at(-1)?.body as Body;
        bodies.push(body);
        if (bodies.length === 1) await held;
        return reply(200, { ...draft, ...body });
      },
    });
    await show();
    await title();
    await fireEvent.press(screen.getByRole("button", { name: "Cultura" }));
    await waitFor(
      () => {
        expect(bodies).toHaveLength(1);
      },
      { timeout: 4000 },
    );
    await fireEvent.press(screen.getByRole("button", { name: "Cultura" }));
    await wait(2200);
    await act(async () => {
      release();
      await held;
    });
    await waitFor(() => {
      expect(bodies).toHaveLength(2);
    });
    expect(bodies[1]?.details.categories).toEqual([]);
  }, 15000);

  it("cada cambio deja la copia en el móvil sin esperar al PUT", async () => {
    const { puts } = serve();
    await show();
    await fireEvent.changeText(await title(), "Kioto a pie");
    await waitFor(async () => {
      expect(await Storage.getItem(draftCopyKey(PROFILE, PLAN))).toContain("Kioto a pie");
    });
    expect(puts()).toHaveLength(0);
  });

  it("al salir la app de primer plano guarda ya", async () => {
    const listeners: ((state: AppStateStatus) => void)[] = [];
    const spy = jest.spyOn(AppState, "addEventListener").mockImplementation((_type, listener) => {
      listeners.push(listener);
      return { remove: jest.fn() };
    });
    const { puts } = serve();
    await show();
    await fireEvent.changeText(await title(), "Kioto a pie");
    await act(() => {
      for (const listener of listeners) listener("background");
    });
    await waitFor(
      () => {
        expect(puts()).toHaveLength(1);
      },
      { timeout: 1000 },
    );
    spy.mockRestore();
  });
});
