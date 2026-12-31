import { act, waitFor } from "@testing-library/react-native";
import "../../lib/i18n";
import { installFakeApi, reply } from "../../lib/testing";
import type { BlurredPhoto } from "../medios";
import { RateBlurScreen } from "./RateBlurScreen";
import { clearDraftPhotos, type DraftPhoto, draftPhotos, setDraftPhotos } from "./reviewDraft";
import { PLAN_ID, renderApp, reviewId, TRIP_ID, tripPhotoId } from "./testing";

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
  dismissTo: jest.fn(),
  canGoBack: () => true,
};
jest.mock("expo-router", () => ({ useRouter: () => mockRouter }));
// La herramienta de difuminar se prueba en `medios`: aquí, lo que recibe y lo que hace con la foto.
type BlurProps = {
  mediaId: string;
  url: string;
  onBlurred: (photo: BlurredPhoto) => Promise<string | null>;
  onDone: () => void;
  onBack: () => void;
};
const mockBlur: { props: BlurProps | null } = { props: null };
jest.mock("../medios", () => ({
  ...jest.requireActual<typeof import("../medios")>("../medios"),
  BlurScreen: (props: BlurProps) => {
    mockBlur.props = props;
    return null;
  },
}));

beforeEach(() => {
  jest.clearAllMocks();
  mockBlur.props = null;
  clearDraftPhotos(PLAN_ID);
});

const tripPhoto = (key: string, n: number): DraftPhoto => ({
  key,
  stage: "blur",
  source: { kind: "trip", tripId: TRIP_ID, photoId: tripPhotoId(n) },
  people: "blurred",
  preview: null,
  private: false,
  uploaded: null,
});
const blurred: BlurredPhoto = {
  image: { uri: "file:///difuminada.jpg", width: 1600, height: 1200 },
  thumb: { uri: "file:///difuminada-mini.jpg" },
};

describe("RateBlurScreen", () => {
  it("blurs the trip photo, uploads the copy as «blurred» and lets it in; then the next one", async () => {
    setDraftPhotos(PLAN_ID, [tripPhoto("a", 1), tripPhoto("b", 2)]);
    const calls = installFakeApi({
      [`POST /v1/planes/${PLAN_ID}/resenas/fotos`]: () => reply(201, { mediaId: reviewId(81) }),
    });
    await renderApp(<RateBlurScreen planId={PLAN_ID} photoKey="a" />, { signedIn: true });
    await waitFor(() => {
      expect(mockBlur.props).not.toBeNull();
    });
    expect(mockBlur.props?.url).toContain(`/v1/viajes/${TRIP_ID}/fotos/${tripPhotoId(1)}/imagen`);
    let failure: string | null = "sin llamar";
    await act(async () => {
      failure = (await mockBlur.props?.onBlurred(blurred)) ?? null;
    });
    expect(failure).toBeNull();
    const upload = calls.find((call) => call.key === `POST /v1/planes/${PLAN_ID}/resenas/fotos`);
    expect(String(upload?.body)).toContain("blurred");
    // Lleva la foto del álbum de la que sale: si su dueña borra la cuenta, la copia se va con ella.
    expect(String(upload?.body)).toMatch(
      new RegExp(`name="blurredFrom"\\r?\\n\\r?\\n${tripPhotoId(1)}`),
    );
    expect(draftPhotos(PLAN_ID)[0]).toMatchObject({
      key: "a",
      stage: "ready",
      uploaded: reviewId(81),
    });
    await act(() => {
      mockBlur.props?.onDone();
    });
    expect(mockRouter.replace).toHaveBeenCalledWith(`/planes/${PLAN_ID}/valorar-difuminar?foto=b`);
  });

  it("going back drops the photo: it never enters without its blur", async () => {
    setDraftPhotos(PLAN_ID, [tripPhoto("a", 1)]);
    installFakeApi({});
    await renderApp(<RateBlurScreen planId={PLAN_ID} photoKey="a" />, { signedIn: true });
    await waitFor(() => {
      expect(mockBlur.props).not.toBeNull();
    });
    await act(() => {
      mockBlur.props?.onBack();
    });
    expect(draftPhotos(PLAN_ID)).toEqual([]);
    expect(mockRouter.dismissTo).toHaveBeenCalledWith(`/planes/${PLAN_ID}/valorar`);
  });

  it("a failed upload returns its text and keeps the photo waiting", async () => {
    setDraftPhotos(PLAN_ID, [tripPhoto("a", 1)]);
    installFakeApi({
      [`POST /v1/planes/${PLAN_ID}/resenas/fotos`]: () =>
        reply(500, { error: { code: "INTERNAL_ERROR", message: "" } }),
    });
    await renderApp(<RateBlurScreen planId={PLAN_ID} photoKey="a" />, { signedIn: true });
    await waitFor(() => {
      expect(mockBlur.props).not.toBeNull();
    });
    let failure: string | null = null;
    await act(async () => {
      failure = (await mockBlur.props?.onBlurred(blurred)) ?? null;
    });
    expect(failure).toBe("No se ha podido subir una foto. Vuelve a intentarlo.");
    expect(draftPhotos(PLAN_ID)[0]).toMatchObject({ stage: "blur", uploaded: null });
  });

  it("without that photo waiting (a reload), goes back to Valorar", async () => {
    installFakeApi({});
    await renderApp(<RateBlurScreen planId={PLAN_ID} photoKey="x" />, { signedIn: true });
    await waitFor(() => {
      expect(mockRouter.dismissTo).toHaveBeenCalledWith(`/planes/${PLAN_ID}/valorar`);
    });
    expect(mockBlur.props).toBeNull();
  });

  it("editing my review: the next photo and the way back keep the review, and its draft stays", async () => {
    const mine = reviewId(4);
    const kept: DraftPhoto = {
      key: reviewId(60),
      stage: "ready",
      source: { kind: "kept", reviewId: mine, mediaId: reviewId(60) },
      people: null,
      preview: null,
      private: false,
      uploaded: null,
    };
    setDraftPhotos(PLAN_ID, [kept, tripPhoto("a", 1), tripPhoto("b", 2)]);
    installFakeApi({
      [`POST /v1/planes/${PLAN_ID}/resenas/fotos`]: () => reply(201, { mediaId: reviewId(81) }),
    });
    const view = await renderApp(<RateBlurScreen planId={PLAN_ID} photoKey="a" reviewId={mine} />, {
      signedIn: true,
    });
    await waitFor(() => {
      expect(mockBlur.props).not.toBeNull();
    });
    await act(async () => {
      await mockBlur.props?.onBlurred(blurred);
    });
    await act(() => {
      mockBlur.props?.onDone();
    });
    expect(mockRouter.replace).toHaveBeenCalledWith(
      `/planes/${PLAN_ID}/valorar-difuminar?foto=b&resena=${mine}`,
    );
    await view.unmount();

    mockBlur.props = null;
    await renderApp(<RateBlurScreen planId={PLAN_ID} photoKey="b" reviewId={mine} />, {
      signedIn: true,
    });
    await waitFor(() => {
      expect(mockBlur.props).not.toBeNull();
    });
    await act(() => {
      mockBlur.props?.onBack();
    });
    expect(mockRouter.dismissTo).toHaveBeenCalledWith(`/planes/${PLAN_ID}/valorar?resena=${mine}`);
    expect(draftPhotos(PLAN_ID).map((one) => [one.key, one.stage])).toEqual([
      [reviewId(60), "ready"],
      ["a", "ready"],
    ]);
  });

  it("a reload while editing goes back to the review being edited", async () => {
    installFakeApi({});
    await renderApp(<RateBlurScreen planId={PLAN_ID} photoKey="x" reviewId={reviewId(4)} />, {
      signedIn: true,
    });
    await waitFor(() => {
      expect(mockRouter.dismissTo).toHaveBeenCalledWith(
        `/planes/${PLAN_ID}/valorar?resena=${reviewId(4)}`,
      );
    });
  });

  it("too many uploads in a row: the text of the limit, not the one of a failed photo", async () => {
    setDraftPhotos(PLAN_ID, [tripPhoto("a", 1)]);
    installFakeApi({
      [`POST /v1/planes/${PLAN_ID}/resenas/fotos`]: () =>
        reply(429, { error: { code: "RATE_LIMITED", message: "" } }),
    });
    await renderApp(<RateBlurScreen planId={PLAN_ID} photoKey="a" />, { signedIn: true });
    await waitFor(() => {
      expect(mockBlur.props).not.toBeNull();
    });
    let failure: string | null = null;
    await act(async () => {
      failure = (await mockBlur.props?.onBlurred(blurred)) ?? null;
    });
    expect(failure).toBe("Has hecho muchas reseñas seguidas. Prueba más tarde.");
  });
});
