import { fireEvent, screen } from "@testing-library/react-native";
import "../../../lib/i18n";
import { setNetwork } from "../../../lib/offlineTesting";
import { installFakeApi, reply } from "../../../lib/testing";
import { PLAN } from "../publish/testing";
import { planId, renderApp } from "../testing";
import { MyPlansScreen } from "./MyPlansScreen";
import { published, rejected, serveMine } from "./testing";
import { myPlan } from "../publish/testing";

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

const all = () => [
  published({ id: planId(2), title: "Madrid de tapas", days: 2, stops: 8 }),
  myPlan({ id: planId(3), title: "Lisboa en 4 días", status: "in_review", draftStep: null }),
  rejected({ id: planId(4) }),
  myPlan({ id: PLAN, title: "Sierra Nevada", draftStep: 2 }),
  published({
    id: planId(5),
    title: "Roma clásica",
    status: "hidden",
    hiddenAt: "2026-11-03T12:00:00.000Z",
  }),
];

describe("Mis planes publicados", () => {
  it("paints each plan with its state and its line, without sales", async () => {
    installFakeApi(serveMine(...all()));
    await renderApp(<MyPlansScreen />, { signedIn: true });
    for (const name of [
      "Madrid de tapas, 2 días · 8 paradas, Publicado",
      "Lisboa en 4 días, Esperando la revisión, En revisión",
      "Granada en un finde, Hay que corregir 2 cosas, Rechazado",
      "Sierra Nevada, Sin terminar · paso 2 de 4, Borrador",
      "Roma clásica, Lo despublicaste el 3 nov, Oculto",
    ]) {
      expect(await screen.findByRole("button", { name })).toBeTruthy();
    }
    expect(screen.queryByText(/venta/i)).toBeNull();
    expect(
      screen.getByText(
        "Un plan oculto no sale en Descubrir ni en Buscar, pero quien lo guardó sigue viéndolo.",
      ),
    ).toBeTruthy();
  });

  it("a removed plan says why and links to the rules", async () => {
    installFakeApi(
      serveMine(
        published({
          id: planId(6),
          title: "Oporto",
          status: "removed",
          removal: { reason: "photos", at: "2026-11-03T12:00:00.000Z" },
        }),
      ),
    );
    await renderApp(<MyPlansScreen />, { signedIn: true });
    expect(
      await screen.findByRole("button", {
        name: "Oporto, Lo retiramos por usar fotos que no son tuyas, Retirado",
      }),
    ).toBeTruthy();
    await press("Ver las normas de la comunidad");
    expect(mockRouter.push).toHaveBeenLastCalledWith("/mis-planes/normas");
  });

  it("a removed plan whose new version was rejected asks to fix it", async () => {
    installFakeApi(
      serveMine(
        published({
          id: planId(6),
          title: "Oporto",
          status: "removed",
          removal: { reason: "photos", at: "2026-11-03T12:00:00.000Z" },
          hasDraftVersion: true,
          draftStep: 4,
          rejection: rejected().rejection,
        }),
      ),
    );
    await renderApp(<MyPlansScreen />, { signedIn: true });
    expect(
      await screen.findByRole("button", { name: "Oporto, Hay que corregir 2 cosas, Revisar" }),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "Ver las normas de la comunidad" })).toBeTruthy();
  });

  it("says what happens to the new version of a published plan", async () => {
    installFakeApi(
      serveMine(
        published({ id: planId(2), title: "A", hasDraftVersion: true, draftStep: 3 }),
        published({ id: planId(3), title: "B", hasDraftVersion: true }),
        published({
          id: planId(4),
          title: "C",
          hasDraftVersion: true,
          draftStep: 4,
          rejection: rejected().rejection,
        }),
      ),
    );
    await renderApp(<MyPlansScreen />, { signedIn: true });
    for (const name of [
      "A, Versión nueva sin terminar · paso 3 de 4, Publicado",
      "B, Versión nueva en revisión, Publicado",
      "C, Hay que corregir 2 cosas, Revisar",
    ]) {
      expect(await screen.findByRole("button", { name })).toBeTruthy();
    }
  });

  it("resumes a draft at its step, opens the rest and creates a new plan", async () => {
    installFakeApi(serveMine(...all()));
    await renderApp(<MyPlansScreen />, { signedIn: true });
    await press(/^Sierra Nevada/);
    expect(mockRouter.push).toHaveBeenLastCalledWith(`/publicar/${PLAN}/detalles`);
    await press(/^Granada en un finde/);
    expect(mockRouter.push).toHaveBeenLastCalledWith(`/mis-planes/${planId(4)}`);
    await press("Crear un plan nuevo");
    expect(mockRouter.push).toHaveBeenLastCalledWith("/publicar");
  });

  it("deletes a draft after asking", async () => {
    const calls = installFakeApi({
      ...serveMine(myPlan({ title: "Sierra Nevada" })),
      [`DELETE /v1/mis-planes/${PLAN}`]: () => reply(204),
    });
    await renderApp(<MyPlansScreen />, { signedIn: true });
    await press("Eliminar el borrador Sierra Nevada");
    expect(calls.some((call) => call.key.startsWith("DELETE"))).toBe(false);
    await press("Eliminar");
    expect(calls.map((call) => call.key)).toContain(`DELETE /v1/mis-planes/${PLAN}`);
    // Se vuelve a pedir la lista.
    expect(calls.filter((call) => call.key === "GET /v1/mis-planes")).toHaveLength(2);
  });

  it("offline with nothing saved says so instead of loading for ever", async () => {
    // Sin red la petición falla: si el falso servidor contestara, el aviso solo se vería hasta que
    // llegase la respuesta, y con la máquina cargada el test no llegaba a verlo.
    installFakeApi({
      "GET /v1/mis-planes": () => {
        throw new TypeError("Network request failed");
      },
    });
    await setNetwork({ online: false });
    await renderApp(<MyPlansScreen />, { signedIn: true });
    expect(await screen.findByText("Sin conexión")).toBeTruthy();
  });

  it("says so when there are none yet", async () => {
    installFakeApi(serveMine());
    await renderApp(<MyPlansScreen />, { signedIn: true });
    expect(await screen.findByText("Aún no has creado ningún plan.")).toBeTruthy();
  });
});
