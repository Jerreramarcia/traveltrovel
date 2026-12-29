import { videoUploadTimeoutMs } from "./stopMedia";

describe("videoUploadTimeoutMs", () => {
  it("gives 60 s plus 4 s per MB", () => {
    expect(videoUploadTimeoutMs(0)).toBe(60_000);
    expect(videoUploadTimeoutMs(50 * 1024 * 1024)).toBe(260_000);
  });
});
