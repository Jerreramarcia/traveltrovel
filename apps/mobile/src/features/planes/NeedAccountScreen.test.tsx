import { fireEvent, screen } from "@testing-library/react-native";
import "../../lib/i18n";
import { installFakeApi, reply } from "../../lib/testing";
import { takePostLoginTarget } from "../identidad";
import { NeedAccountScreen } from "./NeedAccountScreen";
import { planFixture, planId, renderApp } from "./testing";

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
};
jest.mock("expo-router", () => ({ useRouter: () => mockRouter }));

beforeEach(() => {
  jest.clearAllMocks();
  takePostLoginTarget();
});

function serve() {
  installFakeApi({
    [`GET /v1/planes/${planId(1)}`]: () =>
      reply(200, {
        ...planFixture(1, {
          title: "Lisboa a pie, 1 día",
          author: { kind: "profile", name: "Rui P.", profileLink: null },
        }),
        version: 1,
      }),
  });
}

describe("NeedAccountScreen", () => {
  it("for saving: «Crea tu cuenta para guardarlo», the plan and its author", async () => {
    serve();
    await renderApp(<NeedAccountScreen planId={planId(1)} action="guardar" />);
    expect(screen.getByText("Crea tu cuenta para guardarlo")).toBeTruthy();
    expect(screen.getByText("Guardar")).toBeTruthy();
    expect(
      screen.getByText(
        "Leer los planes gratis es libre. Para guardarlos o usarlos en un viaje necesitas una cuenta.",
      ),
    ).toBeTruthy();
    expect(await screen.findByText("Lisboa a pie, 1 día")).toBeTruthy();
    expect(screen.getByText("Plan de Rui P.")).toBeTruthy();
  });

  it("for using it in a trip the title says so", async () => {
    serve();
    await renderApp(<NeedAccountScreen planId={planId(1)} action="usar" />);
    expect(screen.getByText("Crea tu cuenta para usarlo en un viaje")).toBeTruthy();
  });

  it("an unknown action is treated as saving", async () => {
    serve();
    await renderApp(<NeedAccountScreen planId={planId(1)} action="otra-cosa" />);
    expect(screen.getByText("Crea tu cuenta para guardarlo")).toBeTruthy();
  });

  it("«Crear cuenta» and «Ya tengo cuenta» lead to the account screens", async () => {
    serve();
    await renderApp(<NeedAccountScreen planId={planId(1)} action="guardar" />);
    await fireEvent.press(screen.getByRole("button", { name: "Crear cuenta" }));
    expect(mockRouter.push).toHaveBeenCalledWith("/crear-cuenta");
    await fireEvent.press(screen.getByRole("button", { name: "Ya tengo cuenta" }));
    expect(mockRouter.push).toHaveBeenCalledWith("/entrar");
  });

  it("works without a plan id (the plan row is just left out)", async () => {
    installFakeApi({});
    await renderApp(<NeedAccountScreen planId={undefined} action="guardar" />);
    expect(screen.getByText("Crea tu cuenta para guardarlo")).toBeTruthy();
    expect(screen.queryByText(/^Plan de /)).toBeNull();
  });

  describe("after signing in it goes back to what was asked", () => {
    const press = async (name: string) => {
      await fireEvent.press(screen.getByRole("button", { name }));
    };

    it("saving: to the screen that saves that plan", async () => {
      serve();
      await renderApp(<NeedAccountScreen planId={planId(1)} action="guardar" />);
      await press("Ya tengo cuenta");
      expect(takePostLoginTarget()).toBe(`/planes/${planId(1)}/guardado`);
    });

    it("saving a place: the same screen with its stop", async () => {
      serve();
      await renderApp(<NeedAccountScreen planId={planId(1)} action="lugar" stopId={planId(7)} />);
      await press("Crear cuenta");
      expect(takePostLoginTarget()).toBe(`/planes/${planId(1)}/guardado?parada=${planId(7)}`);
    });

    it("using it: to the screen that uses that plan", async () => {
      serve();
      await renderApp(<NeedAccountScreen planId={planId(1)} action="usar" />);
      await press("Ya tengo cuenta");
      expect(takePostLoginTarget()).toBe(`/planes/${planId(1)}/usar`);
    });

    it("adding a stop to my day: its card, which then opens the sheet", async () => {
      serve();
      await renderApp(<NeedAccountScreen planId={planId(1)} action="usar" stopId={planId(7)} />);
      await press("Crear cuenta");
      expect(takePostLoginTarget()).toBe(`/planes/${planId(1)}/parada/${planId(7)}?anadir=1`);
    });

    it("what has no screen to go back to (publish) or has no plan leaves nothing", async () => {
      serve();
      const view = await renderApp(<NeedAccountScreen planId={planId(1)} action="publicar" />);
      await press("Ya tengo cuenta");
      expect(takePostLoginTarget()).toBeNull();
      await view.unmount();
      await renderApp(<NeedAccountScreen planId={undefined} action="guardar" />);
      await press("Ya tengo cuenta");
      expect(takePostLoginTarget()).toBeNull();
    });

    it("never builds a route from an ill-formed plan id", async () => {
      serve();
      await renderApp(<NeedAccountScreen planId="../../ajustes" action="guardar" />);
      await press("Ya tengo cuenta");
      expect(takePostLoginTarget()).toBeNull();
    });

    it("leaving by any other way (the back gesture) without signing in forgets it too", async () => {
      serve();
      const view = await renderApp(<NeedAccountScreen planId={planId(1)} action="guardar" />);
      await press("Ya tengo cuenta");
      await view.unmount();
      expect(takePostLoginTarget()).toBeNull();
    });

    it("going back without signing in forgets it", async () => {
      serve();
      await renderApp(<NeedAccountScreen planId={planId(1)} action="guardar" />);
      await press("Ya tengo cuenta");
      await press("Volver");
      expect(takePostLoginTarget()).toBeNull();
    });
  });
});
