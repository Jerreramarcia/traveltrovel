import { onlineManager } from "@tanstack/react-query";
import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import * as ImagePicker from "expo-image-picker";
import "../../lib/i18n";
import { setNetwork } from "../../lib/offlineTesting";
import { installFakeApi, reply } from "../../lib/testing";
import { RateScreen } from "./RateScreen";
import {
  PLAN_ID,
  permissionFixture,
  planReply,
  renderApp,
  reviewFixture,
  reviewId,
  reviewListFixture,
  TRIP_ID,
  tripPhotoFixture,
  tripPhotoId,
} from "./testing";

jest.mock("../../lib/api");
jest.mock("expo-secure-store", () =>
  jest
    .requireActual<typeof import("../../lib/secureStoreMock")>("../../lib/secureStoreMock")
    .secureStoreMock(),
);
// El disco falso no guarda imágenes de verdad: quitar metadatos se prueba en `preparePhoto`.
jest.mock("@app/shared", () => ({
  ...jest.requireActual<typeof import("@app/shared")>("@app/shared"),
  stripJpegMetadata: (bytes: Uint8Array) => bytes,
  inspectJpegMetadata: () => "none",
}));
const mockRouter = {
  push: jest.fn(),
  replace: jest.fn(),
  back: jest.fn(),
  dismissTo: jest.fn(),
  canGoBack: () => true,
};
// Lo que haría el navegador: con cambios sin guardar, «volver» no sale y avisa a quien lo frena.
const mockPrevent: { leave: ((event: { repeat: () => void }) => void) | null } = { leave: null };
jest.mock("expo-router", () => ({
  useRouter: () => mockRouter,
  usePreventRemove: (on: boolean, leave: (event: { repeat: () => void }) => void) => {
    mockPrevent.leave = on ? leave : null;
    return () => {
      mockPrevent.leave = null;
    };
  },
}));

beforeEach(async () => {
  jest.clearAllMocks();
  mockPrevent.leave = null;
  await setNetwork({ online: true });
  onlineManager.setOnline(true);
});

const REVIEWS = `/v1/planes/${PLAN_ID}/resenas`;
const allowed = permissionFixture({
  allowed: true,
  reason: null,
  trip: { tripId: TRIP_ID, startDate: "2026-10-14", endDate: "2026-10-17" },
  trips: [{ tripId: TRIP_ID, startDate: "2026-10-14", endDate: "2026-10-17" }],
});

function serve(overrides: Record<string, () => Response> = {}) {
  return installFakeApi({
    [`GET /v1/planes/${PLAN_ID}`]: () => reply(200, planReply()),
    [`GET ${REVIEWS}`]: () => reply(200, reviewListFixture([], { permission: allowed })),
    [`GET /v1/viajes/${TRIP_ID}/fotos`]: () =>
      reply(200, {
        photos: [tripPhotoFixture(1), tripPhotoFixture(2), tripPhotoFixture(3)],
        nextCursor: null,
      }),
    [`POST ${REVIEWS}/fotos`]: () => reply(201, { mediaId: reviewId(80) }),
    [`POST ${REVIEWS}`]: () => reply(201, reviewFixture(9, { mine: true })),
    ...overrides,
  });
}

/** Lo que devuelve la galería del móvil: fotos con su EXIF (que no se suben). */
function galleryReturns(count: number) {
  jest.mocked(ImagePicker.launchImageLibraryAsync).mockResolvedValueOnce({
    canceled: false,
    assets: Array.from({ length: count }, (_, n) => ({
      uri: `file:///galeria-${String(n + 1)}.jpg`,
      width: 3000,
      height: 2000,
      type: "image" as const,
      exif: { GPSLatitude: 35 },
    })),
  } as unknown as ImagePicker.ImagePickerResult);
}

const press = async (name: string | RegExp) => {
  await fireEvent.press(await screen.findByRole("button", { name }));
};
const publishButton = () => screen.getByRole("button", { name: "Publicar reseña" });

describe("RateScreen", () => {
  it("paints the plan, its author and the trip, and without stars «Publicar» is off with its reason", async () => {
    serve();
    await renderApp(<RateScreen planId={PLAN_ID} />, { signedIn: true });
    expect(await screen.findByText("¿Qué tal fue Kioto en 3 días?")).toBeTruthy();
    expect(screen.getByText("Marta R. · viaje del 14 al 17 oct")).toBeTruthy();
    expect(publishButton()).toBeDisabled();
    expect(screen.getByText("Elige cuántas estrellas le das")).toBeTruthy();
    await press("4 estrellas, Muy bueno");
    expect(screen.getByText("Muy bueno")).toBeTruthy();
    expect(publishButton()).toBeEnabled();
    expect(screen.queryByText("Elige cuántas estrellas le das")).toBeNull();
  });

  it("opened from «¿Qué tal fue?» of another trip, shows and sends that trip if it can be used", async () => {
    const LATER = "0190a000-0000-7000-8000-000000000002";
    const two = {
      ...allowed,
      trips: [...allowed.trips, { tripId: LATER, startDate: "2026-11-02", endDate: "2026-11-05" }],
    };
    const calls = serve({
      [`GET ${REVIEWS}`]: () => reply(200, reviewListFixture([], { permission: two })),
    });
    await renderApp(<RateScreen planId={PLAN_ID} tripId={LATER} />, { signedIn: true });
    expect(await screen.findByText("Marta R. · viaje del 2 al 5 nov")).toBeTruthy();
    await press("4 estrellas, Muy bueno");
    await fireEvent.press(publishButton());
    await waitFor(() => {
      expect(calls.find((call) => call.key === `POST ${REVIEWS}`)?.body).toMatchObject({
        tripId: LATER,
      });
    });
  });

  it("a trip that cannot be used falls back to the first one", async () => {
    serve();
    await renderApp(<RateScreen planId={PLAN_ID} tripId="0190a000-0000-7000-8000-000000000009" />, {
      signedIn: true,
    });
    expect(await screen.findByText("Marta R. · viaje del 14 al 17 oct")).toBeTruthy();
  });

  it("a photo whose people question is unanswered is not uploaded and does not count among the 6", async () => {
    const calls = serve();
    await renderApp(<RateScreen planId={PLAN_ID} />, { signedIn: true });
    await press("4 estrellas, Muy bueno");
    expect(screen.getByText("0 de 6 fotos")).toBeTruthy();
    galleryReturns(1);
    await press("Añadir fotos");
    await press(/De la galería/);
    expect(await screen.findByText("¿Sale alguien en estas fotos?")).toBeTruthy();
    expect(screen.getByText("0 de 6 fotos")).toBeTruthy();
    expect(calls.some((call) => call.key === `POST ${REVIEWS}/fotos`)).toBe(false);

    // «No publicar esta foto»: no entra.
    await fireEvent.press(screen.getByRole("checkbox", { name: /Foto 1: sale alguien/ }));
    await press("Continuar con 1 marcada");
    await fireEvent.press(screen.getByRole("radio", { name: /No publicar esta foto/ }));
    await press("No publicar");
    await waitFor(() => {
      expect(screen.queryByText("¿Sale alguien en estas fotos?")).toBeNull();
    });
    expect(screen.getByText("0 de 6 fotos")).toBeTruthy();
    await fireEvent.press(publishButton());
    await waitFor(() => {
      expect(calls.some((call) => call.key === `POST ${REVIEWS}`)).toBe(true);
    });
    expect(calls.some((call) => call.key === `POST ${REVIEWS}/fotos`)).toBe(false);
    expect(calls.find((call) => call.key === `POST ${REVIEWS}`)?.body).toMatchObject({
      media: [],
    });
  });

  it("publishing sends the trip, stars, tags, text and the photos in order, and goes back to the plan", async () => {
    const calls = serve();
    await renderApp(<RateScreen planId={PLAN_ID} />, { signedIn: true });
    await press("5 estrellas, Excelente");
    await press("Precios al día");
    await press("Horarios exactos");
    await fireEvent.changeText(
      screen.getByPlaceholderText("Qué te gustó y qué cambiarías"),
      "  Muy bien elegido todo.  ",
    );

    // Dos del álbum del viaje, en el orden en que se marcan.
    await press("Añadir fotos");
    await press(/Del álbum del viaje/);
    await fireEvent.press(await screen.findByRole("checkbox", { name: "Foto 2 del viaje" }));
    await fireEvent.press(screen.getByRole("checkbox", { name: "Foto 1 del viaje" }));
    await press("Añadir 2 fotos");
    await press("No sale nadie");
    expect(await screen.findByText("2 de 6 fotos")).toBeTruthy();

    // Y una de la galería, con permiso de quien sale.
    galleryReturns(1);
    await press("Añadir fotos");
    await press(/De la galería/);
    await fireEvent.press(await screen.findByRole("checkbox", { name: /Foto 1: sale alguien/ }));
    await press("Continuar con 1 marcada");
    await fireEvent.press(screen.getByRole("radio", { name: /Tengo su permiso/ }));
    await press("Continuar");
    expect(await screen.findByText("3 de 6 fotos")).toBeTruthy();

    await fireEvent.press(publishButton());
    await waitFor(() => {
      expect(calls.some((call) => call.key === `POST ${REVIEWS}`)).toBe(true);
    });
    const upload = calls.find((call) => call.key === `POST ${REVIEWS}/fotos`);
    expect(String(upload?.body)).toContain("permission");
    expect(calls.find((call) => call.key === `POST ${REVIEWS}`)?.body).toEqual({
      tripId: TRIP_ID,
      stars: 5,
      tags: ["exact_times", "current_prices"],
      text: "Muy bien elegido todo.",
      media: [
        { kind: "trip", photoId: tripPhotoId(2), people: "none" },
        { kind: "trip", photoId: tripPhotoId(1), people: "none" },
        { kind: "upload", mediaId: reviewId(80) },
      ],
    });
    await waitFor(() => {
      expect(mockRouter.dismissTo).toHaveBeenCalledWith(`/planes/${PLAN_ID}`);
    });
    expect(screen.getByText("Reseña publicada")).toBeTruthy();
  });

  it("a photo with people to blur goes to the blur step and only counts once blurred", async () => {
    serve();
    await renderApp(<RateScreen planId={PLAN_ID} />, { signedIn: true });
    await press("Añadir fotos");
    await press(/Del álbum del viaje/);
    await fireEvent.press(await screen.findByRole("checkbox", { name: "Foto 3 del viaje" }));
    await press("Añadir 1 foto");
    await fireEvent.press(await screen.findByRole("checkbox", { name: /Foto 1: sale alguien/ }));
    await press("Continuar con 1 marcada");
    await press("Difuminar");
    await waitFor(() => {
      expect(mockRouter.push).toHaveBeenCalledWith(
        expect.stringMatching(new RegExp(`^/planes/${PLAN_ID}/valorar-difuminar\\?foto=.+`)),
      );
    });
    expect(screen.getByText("0 de 6 fotos")).toBeTruthy();
  });

  it("no more than 6 photos: the album lets choose only what is left", async () => {
    serve({
      [`GET /v1/viajes/${TRIP_ID}/fotos`]: () =>
        reply(200, {
          photos: Array.from({ length: 8 }, (_, n) => tripPhotoFixture(n + 1)),
          nextCursor: null,
        }),
    });
    await renderApp(<RateScreen planId={PLAN_ID} />, { signedIn: true });
    await press("Añadir fotos");
    await press(/Del álbum del viaje/);
    for (let n = 1; n <= 7; n += 1) {
      await fireEvent.press(
        await screen.findByRole("checkbox", { name: `Foto ${String(n)} del viaje` }),
      );
    }
    expect(
      screen.getByRole("checkbox", { name: "Foto 7 del viaje" }).props.accessibilityState,
    ).toMatchObject({ checked: false });
    await press("Añadir 6 fotos");
    await press("No sale nadie");
    expect(await screen.findByText("6 de 6 fotos")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Añadir fotos" })).toBeNull();
  });

  it("leaving with changes asks before discarding them", async () => {
    serve();
    await renderApp(<RateScreen planId={PLAN_ID} />, { signedIn: true });
    await screen.findByText("¿Qué tal fue Kioto en 3 días?");
    expect(mockPrevent.leave).toBeNull();
    await press("3 estrellas, Bien");
    expect(mockPrevent.leave).not.toBeNull();
    const repeat = jest.fn();
    await act(() => {
      mockPrevent.leave?.({ repeat });
    });
    expect(await screen.findByText("¿Descartar la reseña?")).toBeTruthy();
    await press("Descartar");
    expect(repeat).toHaveBeenCalled();
  });

  it("editing my review starts from it and saves it with PATCH, keeping its photos", async () => {
    const mine = reviewFixture(4, {
      mine: true,
      stars: 4,
      tags: ["easy_to_follow"],
      text: "Fácil.",
      media: [{ id: reviewId(60), width: 800, height: 600 }],
    });
    const calls = serve({
      [`GET ${REVIEWS}`]: () =>
        reply(
          200,
          reviewListFixture([mine], {
            permission: permissionFixture({ reason: "already", myReviewId: mine.id }),
          }),
        ),
      [`PATCH /v1/resenas/${mine.id}`]: () => reply(200, mine),
    });
    await renderApp(<RateScreen planId={PLAN_ID} reviewId={mine.id} />, { signedIn: true });
    expect(await screen.findByText("Marta R. · viaje de oct 2026")).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Fácil de seguir" }).props.accessibilityState,
    ).toMatchObject({ selected: true });
    expect(screen.getByDisplayValue("Fácil.")).toBeTruthy();
    expect(screen.getByText("1 de 6 fotos")).toBeTruthy();
    await press("5 estrellas, Excelente");
    await press("Guardar cambios");
    await waitFor(() => {
      expect(calls.find((call) => call.key === `PATCH /v1/resenas/${mine.id}`)?.body).toEqual({
        stars: 5,
        tags: ["easy_to_follow"],
        text: "Fácil.",
        media: [{ kind: "upload", mediaId: reviewId(60) }],
      });
    });
    await waitFor(() => {
      expect(mockRouter.dismissTo).toHaveBeenCalledWith(`/planes/${PLAN_ID}`);
    });
    expect(screen.getByText("Reseña guardada")).toBeTruthy();
  });

  it("an error of the API stays on the screen with its text", async () => {
    serve({
      [`POST ${REVIEWS}`]: () => reply(409, { error: { code: "ALREADY_REVIEWED", message: "ya" } }),
    });
    await renderApp(<RateScreen planId={PLAN_ID} />, { signedIn: true });
    await press("4 estrellas, Muy bueno");
    await fireEvent.press(publishButton());
    expect(await screen.findByText("Ya has escrito una reseña de este plan.")).toBeTruthy();
    expect(mockRouter.dismissTo).not.toHaveBeenCalled();
  });

  it("editing my review, the blur step carries the review so that it comes back to it", async () => {
    const mine = reviewFixture(4, { mine: true, stars: 4 });
    serve({
      [`GET ${REVIEWS}`]: () =>
        reply(
          200,
          reviewListFixture([mine], {
            permission: permissionFixture({ reason: "already", myReviewId: mine.id }),
          }),
        ),
    });
    await renderApp(<RateScreen planId={PLAN_ID} reviewId={mine.id} />, { signedIn: true });
    galleryReturns(1);
    await press("Añadir fotos");
    await press(/De la galería/);
    await fireEvent.press(await screen.findByRole("checkbox", { name: /Foto 1: sale alguien/ }));
    await press("Continuar con 1 marcada");
    await press("Difuminar");
    await waitFor(() => {
      expect(mockRouter.push).toHaveBeenCalledWith(
        expect.stringMatching(
          new RegExp(`^/planes/${PLAN_ID}/valorar-difuminar\\?foto=[^&]+&resena=${mine.id}$`),
        ),
      );
    });
  });

  it("a photo the API no longer has is marked; the gallery one goes up again on the next try", async () => {
    let uploads = 0;
    let posts = 0;
    const calls = serve({
      [`POST ${REVIEWS}/fotos`]: () => {
        uploads += 1;
        return reply(201, { mediaId: reviewId(79 + uploads) });
      },
      [`POST ${REVIEWS}`]: () => {
        posts += 1;
        return posts === 1
          ? reply(409, {
              error: {
                code: "REVIEW_MEDIA_MISSING",
                message: "",
                details: { mediaIds: [tripPhotoId(1), reviewId(80)] },
              },
            })
          : reply(201, reviewFixture(9, { mine: true }));
      },
    });
    await renderApp(<RateScreen planId={PLAN_ID} />, { signedIn: true });
    await press("4 estrellas, Muy bueno");
    await press("Añadir fotos");
    await press(/Del álbum del viaje/);
    await fireEvent.press(await screen.findByRole("checkbox", { name: "Foto 1 del viaje" }));
    await press("Añadir 1 foto");
    await press("No sale nadie");
    galleryReturns(1);
    await press("Añadir fotos");
    await press(/De la galería/);
    await press("No sale nadie");
    expect(await screen.findByText("2 de 6 fotos")).toBeTruthy();

    await fireEvent.press(publishButton());
    const missing = "Alguna foto ya no está disponible; quítala o vuelve a elegirla";
    expect(await screen.findByText(missing)).toBeTruthy();
    expect(screen.getByLabelText("Foto 1: ya no está disponible")).toBeTruthy();
    expect(screen.queryByLabelText("Foto 2: ya no está disponible")).toBeNull();

    // Con la marcada dentro no se vuelve a mandar: fallaría otra vez.
    await fireEvent.press(publishButton());
    await waitFor(() => {
      expect(screen.getByText(missing)).toBeTruthy();
    });
    expect(posts).toBe(1);

    await press("Quitar la foto 1");
    await fireEvent.press(publishButton());
    await waitFor(() => {
      expect(posts).toBe(2);
    });
    const sent = calls.filter((call) => call.key === `POST ${REVIEWS}`);
    expect(sent[1]?.body).toMatchObject({ media: [{ kind: "upload", mediaId: reviewId(81) }] });
    const bodies = calls
      .filter((call) => call.key === `POST ${REVIEWS}/fotos`)
      .map((call) => String(call.body));
    expect(bodies).toHaveLength(2);
    expect(bodies[0]).not.toBe(bodies[1]);
  });

  it("too many reviews in a row, or a photo upload refused for it: the same neutral text", async () => {
    let posts = 0;
    serve({
      [`POST ${REVIEWS}/fotos`]: () => reply(429, { error: { code: "RATE_LIMITED", message: "" } }),
      [`POST ${REVIEWS}`]: () => {
        posts += 1;
        return reply(429, { error: { code: "RATE_LIMITED", message: "" } });
      },
    });
    const limited = "Has hecho muchas reseñas seguidas. Prueba más tarde.";
    await renderApp(<RateScreen planId={PLAN_ID} />, { signedIn: true });
    await press("4 estrellas, Muy bueno");
    await fireEvent.press(publishButton());
    expect(await screen.findByText(limited)).toBeTruthy();
    expect(posts).toBe(1);

    galleryReturns(1);
    await press("Añadir fotos");
    await press(/De la galería/);
    await press("No sale nadie");
    expect(await screen.findByText("1 de 6 fotos")).toBeTruthy();
    await fireEvent.press(publishButton());
    await waitFor(() => {
      expect(screen.getByText(limited)).toBeTruthy();
    });
    expect(screen.queryByText("No se ha podido subir una foto. Vuelve a intentarlo.")).toBeNull();
    expect(posts).toBe(1);
  });

  it("from the gallery, no more than what is left: the picker is told, and what stays out is said", async () => {
    serve();
    await renderApp(<RateScreen planId={PLAN_ID} />, { signedIn: true });
    galleryReturns(8);
    await press("Añadir fotos");
    await press(/De la galería/);
    expect(ImagePicker.launchImageLibraryAsync).toHaveBeenCalledWith(
      expect.objectContaining({ selectionLimit: 6 }),
    );
    expect(
      await screen.findByText("Se han quedado fuera 2 fotos: caben 6 por reseña."),
    ).toBeTruthy();
    await press("No sale nadie");
    expect(await screen.findByText("6 de 6 fotos")).toBeTruthy();
  });
});
