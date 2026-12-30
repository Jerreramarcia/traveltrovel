import { File } from "expo-file-system";
import { sessionStore } from "./session";
import { putFile } from "./uploadFile";

jest.mock("./api", () => ({ apiBaseUrl: () => "http://api.test" }));

const upload = jest.spyOn(File.prototype, "upload");
const answer = (status: number, body = "") =>
  upload.mockResolvedValueOnce({ status, body, headers: {} });

describe("putFile", () => {
  beforeEach(() => {
    upload.mockReset();
    jest.spyOn(sessionStore, "load").mockResolvedValue({ accessToken: "t" } as never);
  });

  it("puts the file as the body with the session", async () => {
    answer(204);
    await expect(putFile("/v1/x", "file:///v.mp4", "video/mp4", 1000)).resolves.toEqual({
      ok: true,
      data: null,
    });
    expect(upload).toHaveBeenCalledWith("http://api.test/v1/x", {
      httpMethod: "PUT",
      headers: { Authorization: "Bearer t", "Content-Type": "video/mp4" },
      signal: expect.any(AbortSignal) as AbortSignal,
    });
  });

  it("returns the server's error code, and status 0 when it does not get through", async () => {
    answer(409, JSON.stringify({ error: { code: "ID_CONFLICT" } }));
    await expect(putFile("/v1/x", "file:///v.mp4", "video/mp4", 1000)).resolves.toEqual({
      ok: false,
      status: 409,
      code: "ID_CONFLICT",
    });
    upload.mockRejectedValueOnce(new Error("sin red"));
    await expect(putFile("/v1/x", "file:///v.mp4", "video/mp4", 1000)).resolves.toEqual({
      ok: false,
      status: 0,
    });
  });

  it("reports the progress of the file and the Retry-After of a 429", async () => {
    const progress = jest.fn();
    upload.mockImplementationOnce((_url, options) => {
      options?.onProgress?.({ bytesSent: 25, totalBytes: 100 });
      return Promise.resolve({
        status: 429,
        body: JSON.stringify({ error: { code: "RATE_LIMITED" } }),
        headers: { "retry-after": "45" },
      });
    });
    await expect(putFile("/v1/x", "file:///v.mp4", "video/mp4", 1000, progress)).resolves.toEqual({
      ok: false,
      status: 429,
      code: "RATE_LIMITED",
      retryAfter: 45,
    });
    expect(progress).toHaveBeenCalledWith(0.25);
  });
});
