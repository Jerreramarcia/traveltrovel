import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import { File } from "expo-file-system";
import * as ImagePicker from "expo-image-picker";
import { Stack, useRouter } from "expo-router";
import { renderRouter } from "expo-router/testing-library";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { Pressable, Text } from "react-native";
import { apiBaseUrl } from "../../lib/api";
import "../../lib/i18n";
import { resetDisk, setNetwork } from "../../lib/offlineTesting";
import { sessionStore } from "../../lib/session";
import { installFakeApi, reply, sessionFixture } from "../../lib/testing";
import { ToastProvider } from "../../lib/toast";
import { SessionProvider } from "../identidad";
import type { Trip } from "../viajes";
import { peekPickedPhotos, setPickedPhotos } from "./pickedPhotos";
import { PickMediaScreen } from "./PickMediaScreen";
import { preparePhoto } from "./preparePhoto";
import { forgetUploadsMemory, listUploads } from "./queue/uploadQueue";
import { prepareVideoUpload } from "./stopMedia";
import { TRIP_ID, tripFixture } from "./testing";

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
jest.mock("./stopMedia", () => ({
  ...jest.requireActual<typeof import("./stopMedia")>("./stopMedia"),
  prepareVideoUpload: jest.fn(),
  videoPoster: jest.fn(() => Promise.reject(new Error("sin portada"))),
}));

type FakeKv = { clear(): Promise<void> };
const kv = (): FakeKv => jest.requireMock<{ Storage: FakeKv }>("expo-sqlite/kv-store").Storage;

const prepare = jest.mocked(preparePhoto);
const prepareVideo = jest.mocked(prepareVideoUpload);
const library = jest.mocked(ImagePicker.launchImageLibraryAsync);
const base = `/v1/viajes/${TRIP_ID}`;
const ME = sessionFixture().user.id;
const KINKAKU = "0190a000-0000-7000-8000-0000000000d1";

const asset = (name: string, date?: string) =>
  ({
    uri: `file:///${name}.jpg`,
    assetId: name,
    width: 4032,
    height: 3024,
    ...(date === undefined ? {} : { exif: { DateTimeOriginal: date } }),
  }) as ImagePicker.ImagePickerAsset;

// 3 en el día 1 y 2 fuera de las fechas del viaje.
const assets = [
  asset("a1", "2030:10:14 10:00:00"),
  asset("a2", "2030:10:14 18:00:00"),
  asset("a3", "2030:10:14 19:00:00"),
  asset("a4", "2030:10:20 12:00:00"),
  asset("a5"),
];

beforeEach(async () => {
  jest.clearAllMocks();
  await kv().clear();
  resetDisk();
  forgetUploadsMemory();
  jest.mocked(apiBaseUrl).mockReturnValue("http://api.test");
  prepare.mockImplementation((picked) => {
    const name = picked.assetId ?? "foto";
    const image = new File(`file:///cache/${name}-r.jpg`);
    const thumb = new File(`file:///cache/${name}-m.jpg`);
    image.create();
    thumb.create();
    return Promise.resolve({
      image: { uri: image.uri, width: 2048, height: 1536 },
      thumb: { uri: thumb.uri, width: 400, height: 300 },
    });
  });
});

function serve() {
  const trip: Trip = tripFixture();
  const days = trip.days.map((day) =>
    day.dayNumber === 2
      ? {
          ...day,
          stops: day.stops.map((stop) => ({
            ...stop,
            id: KINKAKU,
            place: { ...stop.place, name: "Kinkaku-ji" },
          })),
        }
      : day,
  );
  return installFakeApi({ [`GET ${base}`]: () => reply(200, { ...trip, days }) });
}

function Home() {
  const router = useRouter();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="abrir"
      onPress={() => {
        router.push("/elegir");
      }}
    >
      <Text>abrir</Text>
    </Pressable>
  );
}

/** Con el navegador de verdad: el diálogo de descartar se engancha a la retirada de la ruta. */
async function open(travelerCount: number | null = 4) {
  await sessionStore.clear();
  await sessionStore.save(sessionFixture());
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <ToastProvider>
        <SessionProvider>{children}</SessionProvider>
      </ToastProvider>
    </QueryClientProvider>
  );
  await renderRouter(
    {
      _layout: () => <Stack />,
      index: Home,
      elegir: () => <PickMediaScreen tripId={TRIP_ID} travelerCount={travelerCount} />,
    },
    { initialUrl: "/", wrapper },
  );
  await fireEvent.press(screen.getByRole("button", { name: "abrir" }));
}

const button = (name: string) => screen.getByRole("button", { name });
const press = async (name: string) => {
  await fireEvent.press(await screen.findByRole("button", { name }));
};
const placements = async () =>
  (await listUploads(ME)).map((entry) =>
    entry.target.kind === "tripPhoto" || entry.target.kind === "tripVideo"
      ? [entry.target.dayNumber, entry.target.stopId]
      : null,
  );

describe("PickMediaScreen", () => {
  it("everything chosen in the gallery comes selected, grouped by day", async () => {
    serve();
    setPickedPhotos(TRIP_ID, assets);
    await open();
    expect(await screen.findByRole("button", { name: "Añadir 5 fotos" })).toBeTruthy();
    for (const n of [1, 2, 3, 4, 5]) expect(button(`Foto ${String(n)}, elegida`)).toBeTruthy();
    expect(screen.getByText("Día 1 · Lun 14")).toBeTruthy();
    expect(screen.getByText("Las verán los 4 viajeros")).toBeTruthy();
  });

  it("what is outside the trip dates goes to «Otras fechas» and is queued without a day", async () => {
    serve();
    setPickedPhotos(TRIP_ID, assets);
    await open();
    expect(await screen.findByText("Otras fechas")).toBeTruthy();
    expect(screen.getByText("Se añadirán sin día")).toBeTruthy();
    await press("Añadir 5 fotos");
    await waitFor(async () => {
      expect(await listUploads(ME)).toHaveLength(5);
    });
    expect((await placements()).map((place) => place?.[0])).toEqual([1, 1, 1, null, null]);
    // Sin diálogo al volver tras encolar, y nada de lo elegido se queda en memoria.
    expect(await screen.findByRole("button", { name: "abrir" })).toBeTruthy();
    expect(screen.queryByText("¿Descartar la selección?")).toBeNull();
    expect(peekPickedPhotos(TRIP_ID)).toEqual([]);
    expect(new File("file:///cache/a1-r.jpg").exists).toBe(false);
  });

  it("«+» adds more without losing the selection", async () => {
    serve();
    setPickedPhotos(TRIP_ID, assets);
    library.mockResolvedValueOnce({
      canceled: false,
      assets: [assets[0], asset("b1", "2030:10:15 10:00:00"), asset("b2")],
    } as never);
    await open();
    await press("Elegir más fotos y vídeos");
    expect(await screen.findByRole("button", { name: "Añadir 7 fotos" })).toBeTruthy();
    expect(library).toHaveBeenCalledWith(
      expect.objectContaining({ mediaTypes: ["images", "videos"] }),
    );
  });

  it("«+» does not repeat a photo without assetId that comes back with another uri (Android)", async () => {
    serve();
    const android = (uri: string, fileName: string, fileSize: number) =>
      ({
        ...asset("x", "2030:10:14 10:00:00"),
        uri,
        assetId: null,
        fileName,
        fileSize,
      }) as ImagePicker.ImagePickerAsset;
    setPickedPhotos(TRIP_ID, [android("file:///cache/r1.jpg", "1000.jpg", 111)]);
    library.mockResolvedValueOnce({
      canceled: false,
      assets: [
        android("file:///cache/r2.jpg", "1000.jpg", 111),
        android("file:///cache/r3.jpg", "1001.jpg", 222),
      ],
    } as never);
    await open();
    await press("Elegir más fotos y vídeos");
    expect(await screen.findByRole("button", { name: "Añadir 2 fotos" })).toBeTruthy();
  });

  it("while the gallery is still working nothing can be added", async () => {
    serve();
    setPickedPhotos(TRIP_ID, assets);
    let answer: (value: never) => void = () => undefined;
    library.mockReturnValueOnce(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    await open();
    await press("Elegir más fotos y vídeos");
    expect(button("Añadir 5 fotos")).toBeDisabled();
    expect(button("Elegir más fotos y vídeos")).toBeDisabled();
    await act(() => {
      answer({ canceled: true, assets: null } as never);
    });
    expect(button("Añadir 5 fotos")).toBeEnabled();
    expect(button("Elegir más fotos y vídeos")).toBeEnabled();
  });

  it("says so when the gallery fails", async () => {
    serve();
    setPickedPhotos(TRIP_ID, assets);
    library.mockRejectedValueOnce(new Error("roto"));
    await open();
    await press("Elegir más fotos y vídeos");
    expect(await screen.findByText("No pudimos abrir la galería.")).toBeTruthy();
    expect(button("Añadir 5 fotos")).toBeEnabled();
  });

  /** Deja la preparación de la primera foto a medias; devuelve cómo terminarla. */
  function holdPreparation() {
    let finish: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      finish = resolve;
    });
    const normal = prepare.getMockImplementation() as typeof preparePhoto;
    prepare.mockImplementationOnce(async (picked) => {
      await gate;
      return await normal(picked);
    });
    return async () => {
      await act(() => {
        finish();
      });
    };
  }

  it("once adding has started, going back is ignored and nothing is discarded", async () => {
    serve();
    setPickedPhotos(TRIP_ID, assets);
    const finish = holdPreparation();
    await open();
    await press("Añadir 5 fotos");
    await press("Volver");
    expect(screen.queryByText("¿Descartar la selección?")).toBeNull();
    expect(screen.queryByRole("button", { name: "abrir" })).toBeNull();
    await finish();
    expect(await screen.findByRole("button", { name: "abrir" })).toBeTruthy();
    expect(await listUploads(ME)).toHaveLength(5);
  });

  it("if the screen goes away while preparing, nothing is queued afterwards", async () => {
    serve();
    setPickedPhotos(TRIP_ID, assets);
    const finish = holdPreparation();
    await open();
    await press("Añadir 5 fotos");
    await screen.unmount();
    await finish();
    // `renderRouter` usa relojes falsos: se avanza para que acabe lo que quedara.
    await act(() => jest.advanceTimersByTimeAsync(1000));
    // La que estaba a medias se prepara y sus temporales se borran; las demás ni se empiezan.
    expect(prepare).toHaveBeenCalledTimes(1);
    expect(new File("file:///cache/a1-r.jpg").exists).toBe(false);
    expect(await listUploads(ME)).toHaveLength(0);
    expect(new File("file:///cache/a1-r.jpg").exists).toBe(false);
  });

  it("«Cambiar día o parada» moves the whole group", async () => {
    serve();
    setPickedPhotos(TRIP_ID, assets.slice(0, 3));
    await open();
    await press("Cambiar día o parada");
    await fireEvent.press(screen.getByRole("radio", { name: "Día 2 · 15 oct" }));
    await fireEvent.press(screen.getByRole("radio", { name: "Kinkaku-ji" }));
    await press("Poner aquí");
    expect(await screen.findByText("Día 2 · Mar 15")).toBeTruthy();
    expect(screen.queryByText("Día 1 · Lun 14")).toBeNull();
    await press("Añadir 3 fotos");
    await waitFor(async () => {
      expect(await placements()).toEqual([
        [2, KINKAKU],
        [2, KINKAKU],
        [2, KINKAKU],
      ]);
    });
  });

  const placedBy = async () =>
    (await listUploads(ME)).map((entry) =>
      entry.target.kind === "tripPhoto" ? entry.target.placedBy : null,
    );

  it("each photo says how it was placed; changing its stop makes it «manual»", async () => {
    serve();
    setPickedPhotos(TRIP_ID, assets.slice(0, 3));
    await open();
    await press("Cambiar día o parada");
    await fireEvent.press(screen.getByRole("radio", { name: "Día 2 · 15 oct" }));
    await fireEvent.press(screen.getByRole("radio", { name: "Kinkaku-ji" }));
    await press("Poner aquí");
    await press("Añadir 3 fotos");
    await waitFor(async () => {
      expect(await placedBy()).toEqual(["manual", "manual", "manual"]);
    });
  });

  it("an untouched proposal keeps «time» for a photo with date and no location", async () => {
    serve();
    setPickedPhotos(TRIP_ID, assets.slice(0, 1));
    await open();
    await press("Añadir 1 foto");
    await waitFor(async () => {
      expect(await placedBy()).toEqual(["time"]);
    });
  });

  it("with nothing chosen the button is off and says why", async () => {
    serve();
    setPickedPhotos(TRIP_ID, assets.slice(0, 1));
    await open();
    await press("Foto 1, elegida");
    expect(button("Añadir fotos")).toBeDisabled();
    expect(screen.getByText("Elige al menos una")).toBeTruthy();
  });

  it("going back with a selection asks first", async () => {
    serve();
    setPickedPhotos(TRIP_ID, assets);
    await open();
    await press("Volver");
    expect(await screen.findByText("¿Descartar la selección?")).toBeTruthy();
    await press("Seguir editando");
    expect(button("Añadir 5 fotos")).toBeTruthy();
    await press("Volver");
    await press("Descartar");
    expect(await screen.findByRole("button", { name: "abrir" })).toBeTruthy();
  });

  it("videos are queued as videos and counted apart", async () => {
    serve();
    new File("file:///v.mp4").create();
    prepareVideo.mockImplementation((tripId, video, id, place) => {
      const poster = new File("file:///cache/p.jpg");
      poster.create();
      return Promise.resolve({
        ok: true,
        prepared: {
          upload: {
            target: {
              kind: "tripVideo",
              tripId,
              videoId: id,
              dayNumber: place.dayNumber,
              stopId: place.stopId,
              memoryId: null,
              durationSeconds: video.durationSeconds,
              width: video.width,
              height: video.height,
              posterUri: poster.uri,
            },
            file: video.uri,
            thumb: null,
          },
          temporary: [poster.uri],
        },
      });
    });
    const video = { ...asset("v"), uri: "file:///v.mp4", type: "video", duration: 18000 };
    setPickedPhotos(TRIP_ID, [asset("a1", "2030:10:14 10:00:00"), video as never]);
    await open();
    expect(await screen.findByRole("button", { name: "Vídeo 2, elegido" })).toBeTruthy();
    await press("Añadir 1 foto y 1 vídeo");
    await waitFor(async () => {
      expect((await listUploads(ME)).map((entry) => entry.target.kind)).toEqual([
        "tripPhoto",
        "tripVideo",
      ]);
    });
  });

  it("a video longer than the maximum stays with its reason; the rest are queued", async () => {
    serve();
    new File("file:///v.mp4").create();
    const video = { ...asset("v"), uri: "file:///v.mp4", type: "video", duration: 45000 };
    setPickedPhotos(TRIP_ID, [asset("a1", "2030:10:14 10:00:00"), video as never]);
    await open();
    await press("Añadir 1 foto y 1 vídeo");
    expect(await screen.findByText("El vídeo dura más de 30 segundos.")).toBeTruthy();
    expect(await listUploads(ME)).toHaveLength(1);
    expect(button("Vídeo 1")).toBeTruthy();
    expect(prepareVideo).not.toHaveBeenCalled();
  });

  it("a photo that cannot be prepared stays with its reason", async () => {
    serve();
    setPickedPhotos(TRIP_ID, assets.slice(0, 3));
    prepare.mockRejectedValueOnce(new Error("roto"));
    await open();
    await press("Añadir 3 fotos");
    expect(await screen.findByText("No se pudo leer 1 foto. Quítala y elige otra.")).toBeTruthy();
    expect(await listUploads(ME)).toHaveLength(2);
    expect(screen.queryByRole("button", { name: "Foto 2" })).toBeNull();
    expect(button("Foto 1")).toBeTruthy();
  });

  it("with nothing picked it offers to open the gallery", async () => {
    serve();
    await open();
    library.mockResolvedValueOnce({ canceled: false, assets: [assets[0]] } as never);
    await press("Abrir la galería");
    expect(await screen.findByRole("button", { name: "Añadir 1 foto" })).toBeTruthy();
  });

  it("offline, the button stays on and says they go when the connection is back", async () => {
    serve();
    await setNetwork({ online: true });
    setPickedPhotos(TRIP_ID, assets);
    await open();
    await screen.findByRole("button", { name: "Añadir 5 fotos" });
    await setNetwork({ online: false });
    await press("Se subirán al volver la conexión");
    await waitFor(async () => {
      expect(await listUploads(ME)).toHaveLength(5);
    });
  });
});
