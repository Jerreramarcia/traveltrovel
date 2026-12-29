import { fireEvent, screen } from "@testing-library/react-native";
import { apiBaseUrl } from "../../lib/api";
import "../../lib/i18n";
import { setNetwork } from "../../lib/offlineTesting";
import { installFakeApi, reply } from "../../lib/testing";
import { DiaryRow } from "./DiaryRow";
import { DiaryScreen } from "./DiaryScreen";
import {
  entryFixture,
  photoFixture,
  photoId,
  renderApp,
  STOP_FUSHIMI,
  STOP_GION,
  TRIP_ID,
  tripFixture,
  videoFixture,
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
  useFocusEffect: () => undefined,
}));

const base = `/v1/viajes/${TRIP_ID}`;

const memory = entryFixture({
  id: "m1",
  mine: true,
  author: "Juanma",
  note: "La sala del fondo, tal como decía Marta.",
  stopId: STOP_GION,
  media: [
    { kind: "photo", photo: photoFixture({ id: photoId(1), takenAt: "2030-10-14T16:02" }) },
    { kind: "photo", photo: photoFixture({ id: photoId(2), takenAt: "2030-10-14T16:03" }) },
  ],
});
const video = entryFixture({
  id: "m2",
  author: "Ana",
  dayNumber: 2,
  stopId: STOP_FUSHIMI,
  media: [{ kind: "video", video: videoFixture({ takenAt: "2030-10-15T11:40" }) }],
});

beforeEach(async () => {
  jest.clearAllMocks();
  jest.mocked(apiBaseUrl).mockReturnValue("http://api.test");
  await setNetwork({ online: true });
});

function serve(
  role: "organizer" | "viewer" = "organizer",
  pages: unknown[] = [{ entries: [memory, video], nextCursor: null }],
) {
  let page = 0;
  return installFakeApi({
    [`GET ${base}`]: () => reply(200, tripFixture({ myRole: role })),
    [`GET ${base}/diario`]: () => reply(200, pages[page++] ?? pages[pages.length - 1]),
  });
}

describe("DiaryScreen", () => {
  it("groups the entries by day with author, time, stop and note", async () => {
    serve();
    await renderApp(<DiaryScreen tripId={TRIP_ID} />);
    expect(await screen.findByText("Día 1 · lun 14 oct")).toBeTruthy();
    expect(screen.getByText("Día 2 · mar 15 oct")).toBeTruthy();
    expect(screen.getByText("Kioto · 14–17 oct")).toBeTruthy();
    expect(screen.getByText("Tú · 16:02")).toBeTruthy();
    expect(screen.getByText("Ana · 11:40")).toBeTruthy();
    expect(screen.getByText("Gion")).toBeTruthy();
    expect(screen.getByText("Fushimi Inari")).toBeTruthy();
    expect(screen.getByText("La sala del fondo, tal como decía Marta.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Reproducir vídeo" })).toBeTruthy();
  });

  it("follows the cursor until the last page, even if a page is short", async () => {
    const calls = serve("organizer", [
      { entries: [memory], nextCursor: "c1" },
      { entries: [video], nextCursor: null },
    ]);
    await renderApp(<DiaryScreen tripId={TRIP_ID} />);
    expect(await screen.findByText("Ana · 11:40")).toBeTruthy();
    expect(calls.filter((call) => call.key === `GET ${base}/diario`).map((c) => c.search)).toEqual([
      "",
      "?cursor=c1",
    ]);
  });

  it("filters by day", async () => {
    serve();
    await renderApp(<DiaryScreen tripId={TRIP_ID} />);
    await fireEvent.press(await screen.findByRole("tab", { name: "Día 2" }));
    expect(screen.queryByText("Tú · 16:02")).toBeNull();
    expect(screen.getByText("Ana · 11:40")).toBeTruthy();
    await fireEvent.press(screen.getByRole("tab", { name: "Todo" }));
    expect(screen.getByText("Tú · 16:02")).toBeTruthy();
  });

  it("opens «Añadir recuerdo»; «Solo ver» does not have it", async () => {
    serve();
    await renderApp(<DiaryScreen tripId={TRIP_ID} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Añadir recuerdo" }));
    expect(mockRouter.push).toHaveBeenCalledWith(`/viajes/${TRIP_ID}/diario/nuevo`);
  });

  it("does not offer to add to a viewer", async () => {
    serve("viewer");
    await renderApp(<DiaryScreen tripId={TRIP_ID} />);
    expect(await screen.findByText("Tú · 16:02")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Añadir recuerdo" })).toBeNull();
  });

  it("says when there is nothing yet", async () => {
    serve("organizer", [{ entries: [], nextCursor: null }]);
    await renderApp(<DiaryScreen tripId={TRIP_ID} />);
    expect(await screen.findByText("Aún no hay recuerdos.")).toBeTruthy();
  });
});

describe("DiaryRow", () => {
  it("counts the group photos and videos, without private memories, and opens the diary", async () => {
    const secret = entryFixture({
      id: "m3",
      mine: true,
      visibility: "private",
      media: [{ kind: "photo", photo: photoFixture({ id: photoId(9) }) }],
    });
    serve("organizer", [{ entries: [memory, video, secret], nextCursor: null }]);
    await renderApp(<DiaryRow tripId={TRIP_ID} />);
    await fireEvent.press(
      await screen.findByRole("button", {
        name: "Diario del viaje, 2 fotos y 1 vídeo del grupo",
      }),
    );
    expect(mockRouter.push).toHaveBeenCalledWith(`/viajes/${TRIP_ID}/diario`);
  });
});

describe("diary with a later page that fails", () => {
  function serveBroken() {
    let broken = true;
    let calls = 0;
    installFakeApi({
      [`GET ${base}`]: () => reply(200, tripFixture()),
      [`GET ${base}/diario`]: () => {
        calls += 1;
        if (calls === 1) return reply(200, { entries: [memory], nextCursor: "c1" });
        if (broken) return reply(500, { error: { code: "INTERNAL_ERROR", message: "" } });
        return reply(200, { entries: [video], nextCursor: null });
      },
    });
    return () => {
      broken = false;
    };
  }

  it("with entries already on screen, the failure is one banner over the list; it retries", async () => {
    const mend = serveBroken();
    await renderApp(<DiaryScreen tripId={TRIP_ID} />);
    const stale = "No hemos podido actualizar el diario; puede faltar algo.";
    expect(await screen.findByText(stale)).toBeTruthy();
    expect(screen.getAllByText(stale)).toHaveLength(1);
    expect(screen.queryByText("No pudimos cargar el diario.")).toBeNull();
    expect(screen.getByText("Tú · 16:02")).toBeTruthy();
    mend();
    await fireEvent.press(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText("Ana · 11:40")).toBeTruthy();
    expect(screen.queryByText(stale)).toBeNull();
  });

  it("the row does not show a partial count", async () => {
    serveBroken();
    await renderApp(<DiaryRow tripId={TRIP_ID} />);
    expect(
      await screen.findByRole("button", {
        name: "Diario del viaje, No pudimos cargar el diario.",
      }),
    ).toBeTruthy();
  });
});
