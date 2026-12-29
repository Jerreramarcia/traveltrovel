import * as ImagePicker from "expo-image-picker";
import { pickVideo } from "./pickVideo";

const launch = jest.mocked(ImagePicker.launchImageLibraryAsync);
const { __setSize } = jest.requireMock<{ __setSize: (uri: string, size: number) => void }>(
  "expo-file-system",
);
const picked = (duration: number) =>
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

  it("is null when nothing is chosen", async () => {
    launch.mockResolvedValueOnce({ canceled: true, assets: null });
    await expect(pickVideo()).resolves.toBeNull();
  });
});
