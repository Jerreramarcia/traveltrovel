import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";
import { apiBaseUrl } from "../../lib/api";
import { sessionStore } from "../../lib/session";
import { apiError, installFakeApi, reply, sessionFixture } from "../../lib/testing";
import { SessionProvider } from "../identidad";
import { photoFixture, photoId, TRIP_ID, videoFixture } from "./testing";
import { useDeleteMedia, useMoveMedia, useTripMedia } from "./useTripMedia";

jest.mock("../../lib/api");
jest.mock("expo-secure-store", () =>
  jest
    .requireActual<typeof import("../../lib/secureStoreMock")>("../../lib/secureStoreMock")
    .secureStoreMock(),
);

const base = `/v1/viajes/${TRIP_ID}`;

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(apiBaseUrl).mockReturnValue("http://api.test");
});

async function setup<T>(hook: () => T) {
  await sessionStore.clear();
  await sessionStore.save(sessionFixture());
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <SessionProvider>{children}</SessionProvider>
    </QueryClientProvider>
  );
  return await renderHook(hook, { wrapper });
}

const photos = [
  photoFixture({ id: photoId(1), takenAt: "2030-10-14T10:00" }),
  photoFixture({ id: photoId(2), takenAt: "2030-10-15T09:00", dayNumber: 2 }),
  photoFixture({ id: photoId(3), takenAt: null, dayNumber: null, stopId: null }),
];
const videos = [
  videoFixture({ id: photoId(5), takenAt: "2030-10-14T09:00", dayNumber: 1 }),
  videoFixture({ id: photoId(4), takenAt: "2030-10-15T09:00", dayNumber: 2 }),
];

describe("useTripMedia", () => {
  it("joins photos and videos in one order (takenAt, then id) and groups them by day", async () => {
    installFakeApi({
      [`GET ${base}/fotos`]: () => reply(200, { photos, nextCursor: null }),
      [`GET ${base}/videos`]: () => reply(200, { videos, nextCursor: null }),
    });
    const { result } = await setup(() => useTripMedia(TRIP_ID));
    await waitFor(() => {
      expect(result.current.media).toHaveLength(5);
    });
    expect(result.current.isLoading).toBe(false);
    expect(result.current.loaded).toBe(true);
    expect(result.current.error).toBeNull();
    expect(result.current.media.map((one) => [one.id, one.kind])).toEqual([
      [photoId(5), "video"],
      [photoId(1), "photo"],
      [photoId(2), "photo"],
      [photoId(4), "video"],
      [photoId(3), "photo"],
    ]);
    const ids = (day: number | null) => result.current.byDay.get(day)?.map((one) => one.id);
    expect(ids(1)).toEqual([photoId(5), photoId(1)]);
    expect(ids(2)).toEqual([photoId(2), photoId(4)]);
    expect(ids(null)).toEqual([photoId(3)]);
    expect(result.current.media[0]).toEqual({
      id: photoId(5),
      kind: "video",
      dayNumber: 1,
      stopId: videos[0]?.stopId,
      takenAt: "2030-10-14T09:00",
      memoryId: null,
      private: false,
      mine: false,
      uploadedBy: "Ana",
      width: 1280,
      height: 720,
      durationSeconds: 24,
    });
  });

  it("asks for every page of the videos", async () => {
    const calls = installFakeApi({
      [`GET ${base}/fotos`]: () => reply(200, { photos: [], nextCursor: null }),
      [`GET ${base}/videos`]: () =>
        calls.filter((call) => call.key === `GET ${base}/videos`).length === 1
          ? reply(200, { videos: [videos[0]], nextCursor: "c2" })
          : reply(200, { videos: [videos[1]], nextCursor: null }),
    });
    const { result } = await setup(() => useTripMedia(TRIP_ID));
    await waitFor(() => {
      expect(result.current.media).toHaveLength(2);
    });
    expect(
      calls.filter((call) => call.key === `GET ${base}/videos`).map((call) => call.search),
    ).toEqual(["?limit=200", "?limit=200&cursor=c2"]);
  });

  it("is not loaded while the lists have never arrived (paused without network)", async () => {
    const calls = installFakeApi({});
    onlineManager.setOnline(false);
    try {
      const { result } = await setup(() => useTripMedia(TRIP_ID));
      expect(result.current.media).toEqual([]);
      expect(result.current.loaded).toBe(false);
      expect(result.current.error).toBeNull();
      expect(calls).toEqual([]);
    } finally {
      onlineManager.setOnline(true);
    }
  });

  it("reports the error of either list", async () => {
    installFakeApi({
      [`GET ${base}/fotos`]: () => reply(200, { photos, nextCursor: null }),
      [`GET ${base}/videos`]: () => apiError(500, "INTERNAL_ERROR"),
    });
    const { result } = await setup(() => useTripMedia(TRIP_ID));
    await waitFor(() => {
      expect(result.current.error).not.toBeNull();
    });
    expect(result.current.media).toHaveLength(3);
  });
});

describe("useMoveMedia and useDeleteMedia", () => {
  it("move and delete go to photos or videos according to the kind", async () => {
    const calls = installFakeApi({
      [`PATCH ${base}/fotos/${photoId(1)}`]: () => reply(200, photos[0]),
      [`PATCH ${base}/videos/${photoId(5)}`]: () => reply(200, videos[0]),
      [`DELETE ${base}/fotos/${photoId(1)}`]: () => reply(204),
      [`DELETE ${base}/videos/${photoId(5)}`]: () => apiError(404, "NOT_FOUND"),
    });
    const { result } = await setup(() => ({
      move: useMoveMedia(TRIP_ID),
      remove: useDeleteMedia(TRIP_ID),
    }));
    const photo = { id: photoId(1), kind: "photo" as const };
    const video = { id: photoId(5), kind: "video" as const };
    await act(async () => {
      expect((await result.current.move(photo, { dayNumber: 2, stopId: null })).ok).toBe(true);
      expect((await result.current.move(video, { dayNumber: 3, stopId: null })).ok).toBe(true);
      expect(await result.current.remove(photo)).toBe(true);
      // Si ya no estaba, cuenta como borrado.
      expect(await result.current.remove(video)).toBe(true);
    });
    expect(calls.map((call) => call.key)).toEqual([
      `PATCH ${base}/fotos/${photoId(1)}`,
      `PATCH ${base}/videos/${photoId(5)}`,
      `DELETE ${base}/fotos/${photoId(1)}`,
      `DELETE ${base}/videos/${photoId(5)}`,
    ]);
    expect(calls[1]?.body).toEqual({ dayNumber: 3, stopId: null });
  });
});
