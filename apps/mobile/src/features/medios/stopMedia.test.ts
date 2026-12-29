import { File } from "expo-file-system";
import * as VideoThumbnails from "expo-video-thumbnails";
import { putFile } from "../../lib/uploadFile";
import { installFakeApi, reply } from "../../lib/testing";
import { uploadStopVideo, videoUploadTimeoutMs } from "./stopMedia";

jest.mock("../../lib/api");
jest.mock("../../lib/uploadFile");
jest.mock("@app/shared", () => ({
  ...jest.requireActual<typeof import("@app/shared")>("@app/shared"),
  stripJpegMetadata: jest.fn((bytes: Uint8Array) => bytes),
  inspectJpegMetadata: jest.fn(() => "none"),
}));

const video = { uri: "file:///v.mov", durationSeconds: 12, width: 1280, height: 720, size: 10 };
const placement = { dayNumber: 1, stopId: "s1" };
const POST = "POST /v1/viajes/t1/videos";
const put = jest.mocked(putFile);
const idIn = (body: unknown) => /name="id"\r\n\r\n([^\r]+)/.exec(String(body))?.[1];

describe("uploadStopVideo", () => {
  beforeEach(() => {
    put.mockReset();
    jest.mocked(VideoThumbnails.getThumbnailAsync).mockClear();
  });

  it("sends the file from disk, without reading it into memory", async () => {
    installFakeApi({ [POST]: () => reply(201, {}) });
    put.mockResolvedValue({ ok: true, data: null });
    const bytes = jest.spyOn(File.prototype, "bytes");
    const result = await uploadStopVideo("t1", video, placement);
    expect(result.ok).toBe(true);
    expect(put).toHaveBeenCalledWith(
      expect.stringMatching(/^\/v1\/viajes\/t1\/videos\/.+\/video$/),
      "file:///v.mov",
      "video/quicktime",
      videoUploadTimeoutMs(10),
    );
    expect(bytes.mock.contexts.map((f) => (f as File).uri)).not.toContain("file:///v.mov");
  });

  it("gives 60 s plus 4 s per MB", () => {
    expect(videoUploadTimeoutMs(0)).toBe(60_000);
    expect(videoUploadTimeoutMs(50 * 1024 * 1024)).toBe(260_000);
  });

  it("retries the same video under the same id and with the same poster", async () => {
    const calls = installFakeApi({ [POST]: () => reply(201, {}) });
    put.mockResolvedValueOnce({ ok: false, status: 0 });
    const picked = { ...video };
    const first = await uploadStopVideo("t1", picked, placement);
    expect(first.ok).toBe(false);
    // El primer intento llegó aunque la respuesta se perdiera.
    put.mockResolvedValueOnce({ ok: false, status: 409, code: "ID_CONFLICT" });
    const second = await uploadStopVideo("t1", picked, placement);
    const ids = calls.map((c) => idIn(c.body));
    expect(ids).toHaveLength(2);
    expect(ids[0]).toEqual(expect.any(String));
    expect(ids[1]).toBe(ids[0]);
    expect(second).toEqual({ ok: true, data: { id: ids[0] } });
    expect(VideoThumbnails.getThumbnailAsync).toHaveBeenCalledTimes(1);
  });
});
