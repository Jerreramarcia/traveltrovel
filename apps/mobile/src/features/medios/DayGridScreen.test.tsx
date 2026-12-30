import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import { apiBaseUrl } from "../../lib/api";
import "../../lib/i18n";
import { setNetwork } from "../../lib/offlineTesting";
import { installFakeApi, reply } from "../../lib/testing";
import { DayGridScreen } from "./DayGridScreen";
import { photoFixture, photoId, renderApp, TRIP_ID, tripFixture } from "./testing";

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

beforeEach(async () => {
  jest.clearAllMocks();
  await setNetwork({ online: true });
  jest.mocked(apiBaseUrl).mockReturnValue("http://api.test");
});

const base = `/v1/viajes/${TRIP_ID}`;

function serve(role: "organizer" | "traveler" = "organizer") {
  const photos = [1, 2, 3, 4].map((n) =>
    photoFixture({
      id: photoId(n),
      takenAt: `2030-10-14T1${String(n)}:00`,
      mine: n === 1,
    }),
  );
  const routes: Parameters<typeof installFakeApi>[0] = {
    [`GET ${base}`]: () => reply(200, tripFixture({ myRole: role })),
    [`GET ${base}/fotos`]: () => reply(200, { photos: [...photos], nextCursor: null }),
    [`GET ${base}/videos`]: () => reply(200, { videos: [], nextCursor: null }),
  };
  for (const one of [...photos]) {
    routes[`DELETE ${base}/fotos/${one.id}`] = () => {
      photos.splice(
        photos.findIndex((other) => other.id === one.id),
        1,
      );
      return reply(204);
    };
  }
  return installFakeApi(routes);
}

const render = () => renderApp(<DayGridScreen tripId={TRIP_ID} dayNumber={1} />);
const press = async (role: "button" | "checkbox", name: string) => {
  await fireEvent.press(await screen.findByRole(role, { name }));
};
const deletes = (calls: { key: string }[]) => calls.filter((call) => call.key.startsWith("DELETE"));

describe("DayGridScreen", () => {
  it("shows every photo of the day, which opens the viewer", async () => {
    serve();
    await render();
    expect(await screen.findByRole("header", { name: "Día 1 · 14 oct" })).toBeTruthy();
    expect(await screen.findByText("4 elementos")).toBeTruthy();
    await press("button", "Foto 4");
    expect(mockRouter.push).toHaveBeenCalledWith(`/viajes/${TRIP_ID}/fotos/${photoId(4)}`);
  });

  it("«Seleccionar», choose 3 and «Borrar 3» asks first and deletes the 3", async () => {
    const calls = serve();
    await render();
    await press("button", "Seleccionar");
    for (const n of [1, 2, 3]) await press("checkbox", `Foto ${String(n)}`);
    expect(screen.getByText("3 seleccionadas de 4")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Mover 3" })).toBeEnabled();
    await press("button", "Borrar 3");
    expect(screen.getByText("¿Borrar 3 elementos?")).toBeTruthy();
    expect(deletes(calls)).toHaveLength(0);
    await press("button", "Borrar");
    await waitFor(() => {
      expect(deletes(calls).map((call) => call.key)).toEqual(
        [1, 2, 3].map((n) => `DELETE ${base}/fotos/${photoId(n)}`),
      );
    });
    expect(await screen.findByText("1 elemento")).toBeTruthy();
  });

  it("a traveler can only mark their own", async () => {
    serve("traveler");
    await render();
    await press("button", "Seleccionar");
    expect(screen.getByRole("checkbox", { name: "Foto 2" })).toBeDisabled();
    expect(screen.getByRole("checkbox", { name: "Foto 1" })).toBeEnabled();
    await press("button", "Cancelar");
    expect(screen.queryByRole("checkbox")).toBeNull();
  });
});

describe("DayGridScreen · motivo de «Mover» y «Borrar» apagados", () => {
  const hint = (name: string): unknown =>
    screen.getByRole("button", { name }).props["accessibilityHint"];

  it("sin nada marcado lo dicen", async () => {
    serve();
    await render();
    await press("button", "Seleccionar");
    expect(hint("Mover 0")).toBe("Elige al menos una");
    expect(hint("Borrar 0")).toBe("Elige al menos una");
    // Una sola línea bajo los dos botones.
    expect(screen.getAllByText("Elige al menos una")).toHaveLength(1);
  });

  it("sin red dicen «Necesita conexión»", async () => {
    serve();
    await render();
    await press("button", "Seleccionar");
    await press("checkbox", "Foto 1");
    await setNetwork({ online: false });
    expect(hint("Mover 1")).toBe("Necesita conexión");
    expect(hint("Borrar 1")).toBe("Necesita conexión");
    expect(screen.getAllByText("Necesita conexión")).toHaveLength(1);
  });
});
