import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";
import "../../lib/i18n";
import { apiBaseUrl } from "../../lib/api";
import { sessionStore } from "../../lib/session";
import { installFakeApi, reply, sessionFixture } from "../../lib/testing";
import { SessionProvider } from "../identidad";
import {
  photoFixture,
  photoId,
  STOP_GION,
  STOP_NISHIKI,
  TRIP_ID,
  tripFixture,
  videoFixture,
} from "./testing";
import { useTimelineMedia } from "./timelineMedia";

jest.mock("../../lib/api");
jest.mock("expo-secure-store", () =>
  jest
    .requireActual<typeof import("../../lib/secureStoreMock")>("../../lib/secureStoreMock")
    .secureStoreMock(),
);
const mockRouter = { push: jest.fn() };
jest.mock("expo-router", () => ({ useRouter: () => mockRouter }));

const base = `/v1/viajes/${TRIP_ID}`;

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(apiBaseUrl).mockReturnValue("http://api.test");
});

async function setup() {
  await sessionStore.clear();
  await sessionStore.save(sessionFixture());
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <SessionProvider>{children}</SessionProvider>
    </QueryClientProvider>
  );
  const view = await renderHook(() => useTimelineMedia(tripFixture(), TRIP_ID), { wrapper });
  return { ...view, wrapper };
}

const photos = [
  photoFixture({ id: photoId(2), takenAt: "2030-10-14T11:00", stopId: STOP_GION }),
  photoFixture({ id: photoId(1), takenAt: "2030-10-14T10:00", stopId: STOP_GION }),
  photoFixture({ id: photoId(3), takenAt: "2030-10-14T12:00", stopId: null, dayNumber: 1 }),
  photoFixture({ id: photoId(4), takenAt: "2030-10-15T12:00", stopId: null, dayNumber: 2 }),
];
// Un vídeo no es portada, aunque sea el primero de su parada.
const videos = [
  videoFixture({ id: photoId(5), takenAt: "2030-10-14T09:00", dayNumber: 1, stopId: STOP_NISHIKI }),
];

describe("useTimelineMedia", () => {
  it("gives each stop its first photo, full for the header and small for the rows, and counts photos and videos", async () => {
    installFakeApi({
      [`GET ${base}/fotos`]: () => reply(200, { photos, nextCursor: null }),
      [`GET ${base}/videos`]: () => reply(200, { videos, nextCursor: null }),
    });
    const { result } = await setup();
    await waitFor(() => {
      expect(result.current.mediaCount).toEqual({ photos: 4, videos: 1 });
    });
    expect(result.current.covers[STOP_GION]).toEqual({
      uri: `http://api.test${base}/fotos/${photoId(1)}/imagen`,
      headers: { Authorization: `Bearer ${sessionFixture().accessToken}` },
    });
    expect(result.current.thumbs[STOP_GION]).toEqual({
      uri: `http://api.test${base}/fotos/${photoId(1)}/miniatura`,
      headers: { Authorization: `Bearer ${sessionFixture().accessToken}` },
    });
    expect(result.current.covers[STOP_NISHIKI]).toBeUndefined();
  });

  it("paints the day's photos without a stop and opens one; none, null", async () => {
    installFakeApi({
      [`GET ${base}/fotos`]: () => reply(200, { photos, nextCursor: null }),
      [`GET ${base}/videos`]: () => reply(200, { videos, nextCursor: null }),
    });
    const { result, wrapper } = await setup();
    await waitFor(() => {
      expect(result.current.mediaCount).toEqual({ photos: 4, videos: 1 });
    });
    expect(result.current.moreForDay(3)).toBeNull();
    await render(<>{result.current.moreForDay(1)}</>, { wrapper });
    const tiles = screen.getAllByRole("button");
    expect(tiles).toHaveLength(1);
    await fireEvent.press(tiles[0] as never);
    expect(mockRouter.push).toHaveBeenCalledWith(`/viajes/${TRIP_ID}/fotos/${photoId(3)}`);
  });
});
