import { fireEvent, screen } from "@testing-library/react-native";
import "../../lib/i18n";
import { installFakeApi, reply } from "../../lib/testing";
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
});

function serve() {
  installFakeApi({
    [`GET /v1/planes/${planId(1)}`]: () =>
      reply(200, {
        ...planFixture(1, {
          title: "Lisboa a pie, 1 día",
          author: { kind: "profile", name: "Rui P." },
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
});
