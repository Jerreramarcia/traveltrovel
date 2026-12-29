import { act, fireEvent, screen, waitFor, within } from "@testing-library/react-native";
import { File } from "expo-file-system";
import * as ImagePicker from "expo-image-picker";
import { apiBaseUrl } from "../../lib/api";
import "../../lib/i18n";
import { resetDisk, setNetwork } from "../../lib/offlineTesting";
import { installFakeApi, reply, sessionFixture } from "../../lib/testing";
import { AddSheet } from "./AddSheet";
import { preparePhoto } from "./preparePhoto";
import { photoUpload, videoUpload } from "./queue/testing";
import { enqueueUploads, failUpload, forgetUploadsMemory, listUploads } from "./queue/uploadQueue";
import { StopMediaSection } from "./StopMediaSection";
import {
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
jest.mock("./preparePhoto", () => ({
  ...jest.requireActual<typeof import("./preparePhoto")>("./preparePhoto"),
  preparePhoto: jest.fn(),
}));
const mockRouter = {
  push: jest.fn<undefined, [string]>(),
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

type FakeKv = { clear(): Promise<void> };
const kv = (): FakeKv => jest.requireMock<{ Storage: FakeKv }>("expo-sqlite/kv-store").Storage;
const camera = jest.mocked(ImagePicker.launchCameraAsync);
const permission = jest.mocked(ImagePicker.requestCameraPermissionsAsync);
const base = `/v1/viajes/${TRIP_ID}`;
const ME = sessionFixture().user.id;

beforeEach(async () => {
  jest.clearAllMocks();
  await kv().clear();
  resetDisk();
  forgetUploadsMemory();
  await setNetwork({ online: true });
  jest.mocked(apiBaseUrl).mockReturnValue("http://api.test");
  jest.mocked(preparePhoto).mockImplementation(() => {
    const image = new File("file:///cache/r.jpg");
    const thumb = new File("file:///cache/m.jpg");
    image.create();
    thumb.create();
    return Promise.resolve({
      image: { uri: image.uri, width: 2048, height: 1536 },
      thumb: { uri: thumb.uri, width: 400, height: 300 },
    });
  });
  permission.mockResolvedValue({ granted: true } as never);
  camera.mockResolvedValue({
    canceled: false,
    assets: [{ uri: "file:///a.jpg", assetId: "a", width: 4032, height: 3024 }],
  } as never);
});

const at = { dayNumber: 2, stopId: STOP_FUSHIMI };
const two = [
  photoFixture({ id: photoId(1), ...at, takenAt: "2030-10-15T09:00" }),
  photoFixture({ id: photoId(2), ...at, takenAt: "2030-10-15T10:00", mine: true, private: true }),
  // De otra parada: no sale.
  photoFixture({ id: photoId(3), stopId: STOP_GION }),
];

const serve = ({
  photos = two,
  videos = [videoFixture()],
  role = "organizer",
}: {
  photos?: ReturnType<typeof photoFixture>[];
  videos?: ReturnType<typeof videoFixture>[];
  role?: "organizer" | "viewer";
} = {}) =>
  installFakeApi({
    [`GET ${base}`]: () => reply(200, tripFixture({ myRole: role })),
    [`GET ${base}/fotos`]: () => reply(200, { photos, nextCursor: null }),
    [`GET ${base}/videos`]: () => reply(200, { videos, nextCursor: null }),
  });

const section = (travelerCount: number | null = 4) =>
  renderApp(
    <StopMediaSection
      tripId={TRIP_ID}
      dayNumber={2}
      stopId={STOP_FUSHIMI}
      travelerCount={travelerCount}
    />,
  );

describe("StopMediaSection", () => {
  it("shows the photos and videos of the stop in a carousel and opens the viewer on one", async () => {
    serve();
    await section();
    expect(await screen.findByText("1 / 3")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Añadir foto aquí" })).toBeTruthy();
    expect(screen.getByText("Las verán los 4 viajeros")).toBeTruthy();
    expect(screen.queryByText("+ Añadir fotos aquí")).toBeNull();
    // La miniatura del vídeo, el último del día.
    await fireEvent.press(screen.getByTestId(`stop-thumb-${videoFixture().id}`));
    expect(mockRouter.push).toHaveBeenCalledWith(`/viajes/${TRIP_ID}/fotos/${videoFixture().id}`);
    const items = within(screen.getByTestId("stop-carousel")).getAllByRole("imagebutton");
    const [first] = items;
    if (first === undefined) throw new Error("sin fotos en el carrusel");
    await fireEvent.press(first);
    expect(mockRouter.push).toHaveBeenLastCalledWith(`/viajes/${TRIP_ID}/fotos/${photoId(1)}`);
  });

  it("marks your own private one with «Solo tú»", async () => {
    serve({ photos: two.slice(1), videos: [] });
    await section();
    expect(await screen.findByText("Solo tú")).toBeTruthy();
  });

  it("without media shows the compact slot, which opens the sheet of the stop", async () => {
    serve({ photos: [], videos: [] });
    await section();
    expect(await screen.findByText("Aún no hay fotos de esta parada")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Añadir foto aquí" })).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: /^\+ Añadir fotos aquí/ }));
    expect(mockRouter.push).toHaveBeenCalledWith(
      `/viajes/${TRIP_ID}/anadir?dayNumber=2&stopId=${STOP_FUSHIMI}`,
    );
  });

  it("without the lists it does not claim there are no photos, but still lets you add", async () => {
    installFakeApi({ [`GET ${base}`]: () => reply(200, tripFixture()) });
    await section();
    expect(await screen.findByRole("button", { name: /^\+ Añadir fotos aquí/ })).toBeTruthy();
    expect(screen.queryByText("Aún no hay fotos de esta parada")).toBeNull();
  });

  it("someone who only looks cannot add", async () => {
    serve({ photos: [], videos: [], role: "viewer" });
    const { client } = await section();
    await waitFor(() => {
      expect(client.isFetching()).toBe(0);
    });
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("3 taps: «Añadir foto aquí», «Hacer foto» and accepting queue it with its day and stop", async () => {
    serve();
    const view = await section();
    await fireEvent.press(await screen.findByRole("button", { name: "Añadir foto aquí" }));
    const url = new URL(mockRouter.push.mock.calls[0]?.[0] ?? "", "http://app");
    expect(url.pathname).toBe(`/viajes/${TRIP_ID}/anadir`);
    await view.unmount();
    // La hoja que abre esa dirección; «aceptar la foto» es la respuesta de la cámara.
    await renderApp(
      <AddSheet
        tripId={TRIP_ID}
        dayNumber={Number(url.searchParams.get("dayNumber"))}
        stopId={url.searchParams.get("stopId") ?? undefined}
        travelerCount={4}
      />,
    );
    await fireEvent.press(await screen.findByRole("button", { name: /^Hacer foto/ }));
    await waitFor(async () => {
      expect(
        (await listUploads(ME)).map((entry) =>
          entry.target.kind === "tripPhoto" ? [entry.target.dayNumber, entry.target.stopId] : null,
        ),
      ).toEqual([[2, STOP_FUSHIMI]]);
    });
  });
});

describe("StopMediaSection · lo que aún no se ha subido", () => {
  const nothing = { photos: [], videos: [] };

  it("shows a queued photo at once, before anything else, without saying there are none", async () => {
    serve(nothing);
    await section();
    expect(await screen.findByText("Aún no hay fotos de esta parada")).toBeTruthy();
    await act(() =>
      enqueueUploads(ME, [photoUpload("p1", STOP_FUSHIMI), photoUpload("otra", STOP_GION)]),
    );
    expect(screen.getByTestId("stop-pending-p1")).toBeTruthy();
    expect(screen.queryByTestId("stop-pending-otra")).toBeNull();
    expect(screen.getByText("En cola")).toBeTruthy();
    expect(screen.queryByText("Aún no hay fotos de esta parada")).toBeNull();
    expect(screen.queryByText("+ Añadir fotos aquí")).toBeNull();
    expect(screen.getByRole("button", { name: "Añadir foto aquí" })).toBeTruthy();
    expect(screen.queryByText(/al volver la conexión/)).toBeNull();
    // No abre el visor: aún no está en el viaje.
    await fireEvent.press(screen.getByTestId("stop-pending-p1"));
    expect(mockRouter.push).not.toHaveBeenCalled();
  });

  it("puts the pending ones before the uploaded ones", async () => {
    await enqueueUploads(ME, [videoUpload("v1")]);
    serve();
    await section();
    await screen.findByText("1 / 3");
    const ids = screen
      .getAllByTestId(/^stop-(pending|thumb)-/)
      .map((node) => node.props["testID"] as string);
    expect(ids[0]).toBe("stop-pending-v1");
    expect(ids).toHaveLength(4);
  });

  it("a failed one says so and opens the uploads sheet", async () => {
    await enqueueUploads(ME, [photoUpload("p1", STOP_FUSHIMI)]);
    await failUpload(ME, "p1", { error: "No se pudo subir." }, "");
    serve(nothing);
    await section();
    expect(await screen.findByText("Sin subir")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Foto sin subir. Ver subidas" }));
    expect(mockRouter.push).toHaveBeenCalledWith(`/viajes/${TRIP_ID}/subidas`);
    expect(screen.queryByText("Aún no hay fotos de esta parada")).toBeNull();
  });

  it("offline it says when it will be uploaded, in singular or plural", async () => {
    await setNetwork({ online: false });
    await enqueueUploads(ME, [photoUpload("p1", STOP_FUSHIMI)]);
    serve(nothing);
    await section();
    expect(await screen.findByText("Se subirá al volver la conexión")).toBeTruthy();
    await act(() => enqueueUploads(ME, [photoUpload("p2", STOP_FUSHIMI)]));
    expect(screen.getByText("Se subirán al volver la conexión")).toBeTruthy();
  });
});
