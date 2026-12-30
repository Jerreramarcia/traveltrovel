import { File } from "expo-file-system";
import { Asset, getPermissionsAsync, requestPermissionsAsync } from "expo-media-library";
import { sessionStore } from "../../lib/session";
import { sessionFixture } from "../../lib/testing";
import { diskFiles, resetDisk } from "../../lib/offlineTesting";
import { saveRemoteToLibrary, saveToLibrary } from "./saveToLibrary";

jest.mock("expo-secure-store", () =>
  jest
    .requireActual<typeof import("../../lib/secureStoreMock")>("../../lib/secureStoreMock")
    .secureStoreMock(),
);

const current = jest.mocked(getPermissionsAsync);
const ask = jest.mocked(requestPermissionsAsync);
// eslint-disable-next-line @typescript-eslint/unbound-method
const create = jest.mocked(Asset.create);
const permission = (granted: boolean, canAskAgain = true) =>
  ({ granted, canAskAgain }) as Awaited<ReturnType<typeof getPermissionsAsync>>;

beforeEach(() => {
  jest.clearAllMocks();
  resetDisk();
});

describe("saveToLibrary", () => {
  it("asks for write-only permission the first time, and saves", async () => {
    current.mockResolvedValueOnce(permission(false));
    await expect(saveToLibrary("file:///a.jpg")).resolves.toBe("saved");
    expect(ask).toHaveBeenCalledWith(true);
    expect(create).toHaveBeenCalledWith("file:///a.jpg");
  });

  it("does not ask again once granted", async () => {
    await saveToLibrary("file:///a.jpg");
    expect(current).toHaveBeenCalledWith(true);
    expect(ask).not.toHaveBeenCalled();
  });

  it("denied: it saves nothing", async () => {
    current.mockResolvedValueOnce(permission(false, false));
    await expect(saveToLibrary("file:///a.jpg")).resolves.toBe("denied");
    expect(ask).not.toHaveBeenCalled();
    expect(create).not.toHaveBeenCalled();
  });

  it("a remote one is downloaded with the session, saved and removed", async () => {
    const session = sessionFixture();
    await sessionStore.save(session);
    await expect(saveRemoteToLibrary(session.user.id, "http://api.test/v", "v.mp4")).resolves.toBe(
      "saved",
    );
    expect(jest.mocked(File.downloadFileAsync)).toHaveBeenCalledWith(
      "http://api.test/v",
      expect.objectContaining({ uri: "file:///cache/v.mp4" }),
      expect.objectContaining({ headers: { Authorization: "Bearer access-1" } }),
    );
    expect(create).toHaveBeenCalledWith("file:///cache/v.mp4");
    expect(diskFiles()).toEqual([]);
  });
});
