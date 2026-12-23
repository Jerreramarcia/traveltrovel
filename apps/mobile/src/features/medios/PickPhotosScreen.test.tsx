import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import * as ImagePicker from "expo-image-picker";
import { apiBaseUrl } from "../../lib/api";
import "../../lib/i18n";
import { installFakeApi, reply } from "../../lib/testing";
import { peekPickedPhotos, setPickedPhotos } from "./pickedPhotos";
import { PickPhotosScreen } from "./PickPhotosScreen";
import { photoFixture, renderApp, TRIP_ID, tripFixture } from "./testing";
import { uploadPickedPhoto } from "./upload";

jest.mock("../../lib/api");
jest.mock("expo-secure-store", () =>
  jest
    .requireActual<typeof import("../../lib/secureStoreMock")>("../../lib/secureStoreMock")
    .secureStoreMock(),
);
jest.mock("./upload", () => ({
  ...jest.requireActual<typeof import("./upload")>("./upload"),
  uploadPickedPhoto: jest.fn(),
}));
const mockRouter = { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: () => true };
jest.mock("expo-router", () => ({
  useRouter: () => mockRouter,
  useFocusEffect: (effect: () => undefined) => {
    jest
      .requireActual<typeof import("../../lib/focusEffectMock")>("../../lib/focusEffectMock")
      .useFocusEffectMock(effect);
  },
}));

const upload = jest.mocked(uploadPickedPhoto);
const library = jest.mocked(ImagePicker.launchImageLibraryAsync);
const base = `/v1/viajes/${TRIP_ID}`;

const asset = (name: string, date?: string) =>
  ({
    uri: `file:///${name}.jpg`,
    assetId: name,
    width: 4032,
    height: 3024,
    ...(date === undefined ? {} : { exif: { DateTimeOriginal: date } }),
  }) as ImagePicker.ImagePickerAsset;

const assets = [
  asset("a1", "2030:10:14 10:00:00"),
  asset("a2", "2030:10:14 18:00:00"),
  asset("a3", "2030:10:15 09:00:00"),
  asset("a4", "2030:10:20 12:00:00"),
  asset("a5"),
];

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(apiBaseUrl).mockReturnValue("http://api.test");
  upload.mockResolvedValue({ ok: true, data: photoFixture() });
});

function serve(role: "organizer" | "viewer" = "organizer") {
  return installFakeApi({
    [`GET ${base}`]: () => reply(200, tripFixture({ myRole: role })),
    [`GET ${base}/fotos`]: () => reply(200, { photos: [], nextCursor: null }),
  });
}

const uploadedUris = () => upload.mock.calls.map(([, picked]) => picked.asset.uri);
const uploadedIds = () => upload.mock.calls.map(([, , id]) => id);

describe("PickPhotosScreen", () => {
  it("groups the chosen photos by trip day and proposes the ones from the trip dates", async () => {
    serve();
    setPickedPhotos(TRIP_ID, assets);
    await renderApp(<PickPhotosScreen tripId={TRIP_ID} />);
    expect(await screen.findByText("Te enseñamos las fotos del 14 al 17 oct")).toBeTruthy();
    expect(screen.getByText("Día 1 · Lun 14")).toBeTruthy();
    expect(screen.getByText("Día 2 · Mar 15")).toBeTruthy();
    expect(screen.getByText("Otras fechas")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Foto 1, elegida" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Foto 3, elegida" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Foto 4" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Añadir 3 fotos" })).toBeTruthy();
    expect(screen.queryByText("Google Fotos")).toBeNull();
    expect(screen.queryByText("iCloud")).toBeNull();
  });

  it("choosing and unchoosing changes the count", async () => {
    serve();
    setPickedPhotos(TRIP_ID, assets);
    await renderApp(<PickPhotosScreen tripId={TRIP_ID} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Foto 4" }));
    expect(screen.getByRole("button", { name: "Añadir 4 fotos" })).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Foto 1, elegida" }));
    await fireEvent.press(screen.getByRole("button", { name: "Foto 2, elegida" }));
    await fireEvent.press(screen.getByRole("button", { name: "Foto 3, elegida" }));
    await fireEvent.press(screen.getByRole("button", { name: "Foto 4, elegida" }));
    expect(
      screen.getByRole("button", { name: "Añadir 0 fotos" }).props.accessibilityState,
    ).toMatchObject({ disabled: true });
  });

  it("uploads the chosen photos one by one and goes back to the album", async () => {
    serve();
    setPickedPhotos(TRIP_ID, assets);
    await renderApp(<PickPhotosScreen tripId={TRIP_ID} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Añadir 3 fotos" }));
    await waitFor(() => {
      expect(mockRouter.back).toHaveBeenCalled();
    });
    expect(uploadedUris()).toEqual(["file:///a1.jpg", "file:///a2.jpg", "file:///a3.jpg"]);
    // Cada foto lleva su id UUID v7 del móvil.
    for (const id of uploadedIds()) expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7/);
    expect(new Set(uploadedIds()).size).toBe(3);
    // Lo elegido no se queda en memoria.
    expect(peekPickedPhotos(TRIP_ID)).toEqual([]);
  });

  it("if an upload fails it can retry just that one with the same id", async () => {
    serve();
    setPickedPhotos(TRIP_ID, assets);
    upload
      .mockResolvedValueOnce({ ok: true, data: photoFixture() })
      .mockResolvedValueOnce({ ok: false, status: 0 })
      .mockResolvedValueOnce({ ok: true, data: photoFixture() });
    await renderApp(<PickPhotosScreen tripId={TRIP_ID} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Añadir 3 fotos" }));
    expect(
      await screen.findByText("No se pudo subir 1 foto. Revisa la conexión y vuelve a intentarlo."),
    ).toBeTruthy();
    expect(mockRouter.back).not.toHaveBeenCalled();
    const failedId = uploadedIds()[1];
    await fireEvent.press(screen.getByRole("button", { name: "Reintentar" }));
    await waitFor(() => {
      expect(mockRouter.back).toHaveBeenCalled();
    });
    expect(uploadedUris()).toEqual([
      "file:///a1.jpg",
      "file:///a2.jpg",
      "file:///a3.jpg",
      "file:///a2.jpg",
    ]);
    expect(uploadedIds()[3]).toBe(failedId);
  });

  it("leaving mid-upload finishes the uploads but neither navigates nor touches the screen", async () => {
    serve();
    setPickedPhotos(TRIP_ID, assets);
    type Uploaded = Awaited<ReturnType<typeof uploadPickedPhoto>>;
    let finishFirst: (value: Uploaded) => void = () => {};
    upload.mockImplementationOnce(
      async () =>
        await new Promise<Uploaded>((resolve) => {
          finishFirst = resolve;
        }),
    );
    const errors = jest.spyOn(console, "error");
    const { unmount, client } = await renderApp(<PickPhotosScreen tripId={TRIP_ID} />);
    client.setQueryData(["fotos", TRIP_ID], { pages: [], pageParams: [] });
    await fireEvent.press(await screen.findByRole("button", { name: "Añadir 3 fotos" }));
    await waitFor(() => {
      expect(upload).toHaveBeenCalledTimes(1);
    });
    await unmount();
    await act(async () => {
      finishFirst({ ok: true, data: photoFixture() });
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
    });
    // Las subidas en marcha terminan (todas, con sus ids)…
    expect(uploadedUris()).toEqual(["file:///a1.jpg", "file:///a2.jpg", "file:///a3.jpg"]);
    // …pero la pantalla ya no está: no se vuelve atrás otra vez ni se toca su estado.
    expect(mockRouter.back).not.toHaveBeenCalled();
    expect(mockRouter.replace).not.toHaveBeenCalled();
    expect(errors).not.toHaveBeenCalled();
    errors.mockRestore();
    // El álbum se vuelve a pedir y las enseñará.
    expect(client.getQueryState(["fotos", TRIP_ID])?.isInvalidated).toBe(true);
  });

  it("stops at the photo limit of the trip", async () => {
    serve();
    setPickedPhotos(TRIP_ID, assets);
    upload.mockResolvedValueOnce({ ok: false, status: 422, code: "TOO_MANY_PHOTOS" });
    await renderApp(<PickPhotosScreen tripId={TRIP_ID} />);
    await fireEvent.press(await screen.findByRole("button", { name: "Añadir 3 fotos" }));
    expect(await screen.findByText("El viaje ya tiene 1.000 fotos, el máximo.")).toBeTruthy();
    expect(upload).toHaveBeenCalledTimes(1);
  });

  it("with nothing chosen it offers to open the gallery", async () => {
    serve();
    await renderApp(<PickPhotosScreen tripId={TRIP_ID} />);
    library.mockResolvedValueOnce({ canceled: false, assets: [assets[0]] } as never);
    await fireEvent.press(await screen.findByRole("button", { name: "Abrir la galería" }));
    expect(await screen.findByRole("button", { name: "Añadir 1 foto" })).toBeTruthy();
  });

  describe("with the API rate limit", () => {
    const limited = { ok: false, status: 429, code: "RATE_LIMITED" } as const;
    const flush = async (ms: number) => {
      await act(async () => {
        await jest.advanceTimersByTimeAsync(ms);
      });
    };
    beforeEach(() => {
      jest.useFakeTimers();
    });
    afterEach(() => {
      jest.useRealTimers();
    });

    it("waits, retries the same photo with the same id and finishes the batch", async () => {
      serve();
      setPickedPhotos(TRIP_ID, assets);
      upload
        .mockResolvedValueOnce({ ok: true, data: photoFixture() })
        .mockResolvedValueOnce(limited)
        .mockResolvedValue({ ok: true, data: photoFixture() });
      await renderApp(<PickPhotosScreen tripId={TRIP_ID} />);
      await fireEvent.press(await screen.findByRole("button", { name: "Añadir 3 fotos" }));
      expect(
        await screen.findByText("Has subido muchas fotos seguidas. Seguimos en unos segundos…"),
      ).toBeTruthy();
      // El progreso sigue a la vista y no se llama hasta que pase la espera.
      expect(screen.getByRole("button", { name: "Subiendo 2 de 3…" })).toBeTruthy();
      expect(upload).toHaveBeenCalledTimes(2);
      await flush(59_000);
      expect(upload).toHaveBeenCalledTimes(2);
      await flush(1_000);
      await waitFor(() => {
        expect(mockRouter.back).toHaveBeenCalled();
      });
      expect(uploadedUris()).toEqual([
        "file:///a1.jpg",
        "file:///a2.jpg",
        "file:///a2.jpg",
        "file:///a3.jpg",
      ]);
      expect(uploadedIds()[2]).toBe(uploadedIds()[1]);
      expect(
        screen.queryByText("Has subido muchas fotos seguidas. Seguimos en unos segundos…"),
      ).toBeNull();
    });

    it("uses Retry-After when it arrives", async () => {
      serve();
      setPickedPhotos(TRIP_ID, assets);
      upload
        .mockResolvedValueOnce({ ...limited, retryAfter: 5 })
        .mockResolvedValue({ ok: true, data: photoFixture() });
      await renderApp(<PickPhotosScreen tripId={TRIP_ID} />);
      await fireEvent.press(await screen.findByRole("button", { name: "Añadir 3 fotos" }));
      await screen.findByText("Has subido muchas fotos seguidas. Seguimos en unos segundos…");
      await flush(4_900);
      expect(upload).toHaveBeenCalledTimes(1);
      await flush(100);
      await waitFor(() => {
        expect(upload).toHaveBeenCalledTimes(4);
      });
    });

    it("gives up on a photo that keeps being limited and carries on with the rest", async () => {
      serve();
      setPickedPhotos(TRIP_ID, assets);
      upload.mockImplementation((_trip, picked) =>
        Promise.resolve(
          picked.asset.uri === "file:///a2.jpg"
            ? limited
            : { ok: true as const, data: photoFixture() },
        ),
      );
      await renderApp(<PickPhotosScreen tripId={TRIP_ID} />);
      await fireEvent.press(await screen.findByRole("button", { name: "Añadir 3 fotos" }));
      for (let i = 0; i < 3; i += 1) await flush(60_000);
      expect(
        await screen.findByText(
          "No se pudo subir 1 foto: has superado el límite de subidas. Espera un minuto y vuelve a intentarlo.",
        ),
      ).toBeTruthy();
      // 1 + 4 intentos de la segunda (el primero y 3 reintentos) + la tercera.
      expect(uploadedUris()).toEqual([
        "file:///a1.jpg",
        "file:///a2.jpg",
        "file:///a2.jpg",
        "file:///a2.jpg",
        "file:///a2.jpg",
        "file:///a3.jpg",
      ]);
      expect(mockRouter.back).not.toHaveBeenCalled();
      expect(screen.getByRole("button", { name: "Reintentar" })).toBeTruthy();
    });

    it("leaving while it waits cancels the wait: no more calls and no navigation", async () => {
      serve();
      setPickedPhotos(TRIP_ID, assets);
      upload.mockResolvedValueOnce(limited);
      const errors = jest.spyOn(console, "error");
      const { unmount } = await renderApp(<PickPhotosScreen tripId={TRIP_ID} />);
      await fireEvent.press(await screen.findByRole("button", { name: "Añadir 3 fotos" }));
      await screen.findByText("Has subido muchas fotos seguidas. Seguimos en unos segundos…");
      await unmount();
      await flush(300_000);
      expect(upload).toHaveBeenCalledTimes(1);
      expect(mockRouter.back).not.toHaveBeenCalled();
      expect(mockRouter.replace).not.toHaveBeenCalled();
      expect(errors).not.toHaveBeenCalled();
      errors.mockRestore();
      expect(jest.getTimerCount()).toBe(0);
    });
  });

  describe("fix round 1", () => {
    beforeEach(() => {
      jest.useFakeTimers();
    });
    afterEach(() => {
      jest.useRealTimers();
    });

    it("leaving while the limited upload is still in flight starts no wait and no retry", async () => {
      serve();
      setPickedPhotos(TRIP_ID, assets);
      type Uploaded = Awaited<ReturnType<typeof uploadPickedPhoto>>;
      let finishFirst: (value: Uploaded) => void = () => {};
      upload.mockImplementationOnce(
        async () =>
          await new Promise<Uploaded>((resolve) => {
            finishFirst = resolve;
          }),
      );
      const { unmount } = await renderApp(<PickPhotosScreen tripId={TRIP_ID} />);
      await fireEvent.press(await screen.findByRole("button", { name: "Añadir 3 fotos" }));
      await waitFor(() => {
        expect(upload).toHaveBeenCalledTimes(1);
      });
      await unmount();
      await act(async () => {
        finishFirst({ ok: false, status: 429, code: "RATE_LIMITED" });
        await jest.advanceTimersByTimeAsync(300_000);
      });
      expect(upload).toHaveBeenCalledTimes(1);
      expect(jest.getTimerCount()).toBe(0);
      expect(mockRouter.back).not.toHaveBeenCalled();
    });

    it("rate-limit message agrees in number", async () => {
      serve();
      setPickedPhotos(TRIP_ID, assets);
      upload.mockImplementation(() =>
        Promise.resolve({ ok: false as const, status: 429, code: "RATE_LIMITED" }),
      );
      await renderApp(<PickPhotosScreen tripId={TRIP_ID} />);
      await fireEvent.press(await screen.findByRole("button", { name: "Añadir 3 fotos" }));
      for (let i = 0; i < 40; i += 1)
        await act(async () => {
          await jest.advanceTimersByTimeAsync(60_000);
        });
      expect(
        await screen.findByText(
          "No se pudieron subir 3 fotos: has superado el límite de subidas. Espera un minuto y vuelve a intentarlo.",
        ),
      ).toBeTruthy();
    });

    it("counts only the failures of the reason it names", async () => {
      serve();
      setPickedPhotos(TRIP_ID, assets);
      upload
        .mockResolvedValueOnce({ ok: false, status: 422, code: "PHOTO_UNREADABLE" })
        .mockResolvedValueOnce({ ok: false, status: 0 })
        .mockResolvedValueOnce({ ok: false, status: 0 });
      await renderApp(<PickPhotosScreen tripId={TRIP_ID} />);
      await fireEvent.press(await screen.findByRole("button", { name: "Añadir 3 fotos" }));
      expect(await screen.findByText("No se pudo leer 1 foto. Quítala y elige otra.")).toBeTruthy();
    });

    it("an unsupported file type is permanent: own message and not chosen again", async () => {
      serve();
      setPickedPhotos(TRIP_ID, assets);
      upload
        .mockResolvedValueOnce({ ok: false, status: 415, code: "UNSUPPORTED_FILE_TYPE" })
        .mockResolvedValue({ ok: true, data: photoFixture() });
      await renderApp(<PickPhotosScreen tripId={TRIP_ID} />);
      await fireEvent.press(await screen.findByRole("button", { name: "Añadir 3 fotos" }));
      expect(
        await screen.findByText("1 foto no es un JPEG y no se subió. Quítala y elige otra."),
      ).toBeTruthy();
      expect(screen.getByRole("button", { name: "Foto 1" })).toBeTruthy();
    });
  });

  describe("permanent errors", () => {
    it.each([
      [
        "413",
        { ok: false, status: 413, code: "FILE_TOO_LARGE" } as const,
        "Una de las fotos pesa demasiado incluso reducida. Quítala y vuelve a intentarlo.",
      ],
      [
        "unreadable",
        { ok: false, status: 422, code: "PHOTO_UNREADABLE" } as const,
        "No se pudo leer 1 foto. Quítala y elige otra.",
      ],
      [
        "metadata",
        { ok: false, status: 422, code: "PHOTO_HAS_METADATA" } as const,
        "1 foto aún lleva datos de ubicación y no se subió. Quítala y elige otra.",
      ],
      [
        "server",
        { ok: false, status: 500 } as const,
        "No se pudo subir 1 foto por un problema del servidor. Inténtalo de nuevo más tarde.",
      ],
    ])("%s has its own message, not the connection one", async (_name, failure, text) => {
      serve();
      setPickedPhotos(TRIP_ID, assets);
      upload
        .mockResolvedValueOnce({ ok: true, data: photoFixture() })
        .mockResolvedValueOnce(failure)
        .mockResolvedValueOnce({ ok: true, data: photoFixture() });
      await renderApp(<PickPhotosScreen tripId={TRIP_ID} />);
      await fireEvent.press(await screen.findByRole("button", { name: "Añadir 3 fotos" }));
      expect(await screen.findByText(text)).toBeTruthy();
      expect(screen.queryByText(/Revisa la conexión/)).toBeNull();
      // El resto del lote sigue.
      expect(upload).toHaveBeenCalledTimes(3);
    });
  });
});
