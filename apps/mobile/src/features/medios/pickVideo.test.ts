import * as ImagePicker from "expo-image-picker";
import { createVideoPlayer } from "expo-video";
import { pickVideo } from "./pickVideo";

jest.mock("expo-video", () => ({ createVideoPlayer: jest.fn() }));

const launch = jest.mocked(ImagePicker.launchImageLibraryAsync);
const { __setSize } = jest.requireMock<{ __setSize: (uri: string, size: number) => void }>(
  "expo-file-system",
);
const picked = (duration: number | null) =>
  launch.mockResolvedValueOnce({
    canceled: false,
    assets: [{ uri: "file:///v.mov", width: 1280, height: 720, duration }],
  });

describe("pickVideo", () => {
  it("asks the gallery for a 30 s video re-encoded to 720p", async () => {
    picked(24_300);
    __setSize("file:///v.mov", 31_100_000);
    await expect(pickVideo()).resolves.toEqual({
      uri: "file:///v.mov",
      durationSeconds: 24.3,
      width: 1280,
      height: 720,
      size: 31_100_000,
    });
    expect(launch).toHaveBeenLastCalledWith({
      mediaTypes: ["videos"],
      videoMaxDuration: 30,
      videoExportPreset: ImagePicker.VideoExportPreset.H264_1280x720,
      preferredAssetRepresentationMode:
        ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
    });
  });

  it("rejects a video longer than 30 s or heavier than 50 MB", async () => {
    picked(31_000);
    await expect(pickVideo()).resolves.toEqual({ error: "tooLong" });
    picked(10_000);
    __setSize("file:///v.mov", 52_428_801);
    await expect(pickVideo()).resolves.toEqual({ error: "tooLarge" });
  });

  it("reads the length from the file when the gallery does not say it", async () => {
    const release = jest.fn();
    jest.mocked(createVideoPlayer).mockReturnValueOnce({ duration: 12.5, release } as never);
    __setSize("file:///v.mov", 100);
    picked(null);
    await expect(pickVideo()).resolves.toMatchObject({ durationSeconds: 12.5 });
    expect(release).toHaveBeenCalled();
  });

  it("waits for the file to load, and fails instead of saying 0 s", async () => {
    let loaded: (event: { duration: number }) => void = () => undefined;
    const player = (duration: number) =>
      ({
        duration,
        release: jest.fn(),
        addListener: jest.fn((_name: string, listener: typeof loaded) => {
          loaded = listener;
          return { remove: jest.fn() };
        }),
      }) as never;
    jest.mocked(createVideoPlayer).mockReturnValueOnce(player(0));
    picked(null);
    const long = pickVideo();
    await new Promise<void>((done) => {
      setTimeout(done, 0);
    });
    loaded({ duration: 45 });
    await expect(long).resolves.toEqual({ error: "tooLong" });

    jest.useFakeTimers();
    jest.mocked(createVideoPlayer).mockReturnValueOnce(player(0));
    picked(null);
    const unknown = expect(pickVideo()).rejects.toThrow("VIDEO_UNREADABLE");
    await jest.advanceTimersByTimeAsync(10_000);
    await unknown;
    jest.useRealTimers();
  });

  it("is null when nothing is chosen", async () => {
    launch.mockResolvedValueOnce({ canceled: true, assets: null });
    await expect(pickVideo()).resolves.toBeNull();
  });
});
