import { fireEvent, screen } from "@testing-library/react-native";
import "../../lib/i18n";
import { installFakeApi, reply } from "../../lib/testing";
import { DownloadDataScreen } from "./DownloadDataScreen";
import { profileFixture, renderApp } from "./testing";

jest.mock("../../lib/api");
jest.mock("expo-secure-store", () =>
  jest
    .requireActual<typeof import("../../lib/secureStoreMock")>("../../lib/secureStoreMock")
    .secureStoreMock(),
);
jest.mock("expo-router", () => ({ useRouter: () => ({ back: jest.fn(), replace: jest.fn() }) }));

const mockWrite = jest.fn();
const mockCreate = jest.fn();
const mockDelete = jest.fn();
const mockFiles: { uri: string }[] = [];
jest.mock("expo-file-system", () => ({
  Paths: { cache: { uri: "file:///cache/" } },
  File: class {
    uri: string;
    constructor(dir: { uri: string }, name: string) {
      this.uri = `${dir.uri}${name}`;
      mockFiles.push(this);
    }
    create = (...args: unknown[]) => mockCreate(...args) as unknown;
    write = (...args: unknown[]) => mockWrite(...args) as unknown;
    delete = () => mockDelete() as unknown;
  },
}));
const mockShare = jest.fn();
jest.mock("expo-sharing", () => ({
  isAvailableAsync: () => Promise.resolve(true),
  shareAsync: (...args: unknown[]) => mockShare(...args) as unknown,
}));

const exportBody = {
  generatedAt: "2026-12-19T10:00:00.000Z",
  profile: profileFixture(),
  preferences: profileFixture().preferences,
  acceptances: [],
  account: { email: "juanma@correo.com", loginMethods: ["password"] },
};

beforeEach(() => {
  jest.clearAllMocks();
  mockFiles.length = 0;
  mockWrite.mockResolvedValue(undefined);
  mockShare.mockResolvedValue(undefined);
});

const press = async () => {
  await fireEvent.press(await screen.findByRole("button", { name: "Descargar mis datos" }));
};

describe("DownloadDataScreen", () => {
  it("writes the JSON to the cache, shares it, deletes it and says the data is ready", async () => {
    installFakeApi({ "GET /v1/perfil/yo/datos": () => reply(200, exportBody) });
    await renderApp(<DownloadDataScreen />);
    await press();
    expect(await screen.findByText("Tus datos están listos")).toBeTruthy();
    const uri = mockFiles[0]?.uri ?? "";
    expect(uri.startsWith("file:///cache/")).toBe(true);
    expect(JSON.parse((mockWrite.mock.calls[0] as unknown[])[0] as string)).toEqual(exportBody);
    expect(mockShare).toHaveBeenCalledWith(
      uri,
      expect.objectContaining({ mimeType: "application/json" }),
    );
    expect(mockDelete).toHaveBeenCalledTimes(1);
  });

  it("still deletes the file when sharing fails, and shows an error", async () => {
    installFakeApi({ "GET /v1/perfil/yo/datos": () => reply(200, exportBody) });
    mockShare.mockRejectedValue(new Error("boom"));
    await renderApp(<DownloadDataScreen />);
    await press();
    expect(
      await screen.findByText("No hemos podido preparar tus datos. Inténtalo de nuevo."),
    ).toBeTruthy();
    expect(mockDelete).toHaveBeenCalledTimes(1);
  });

  it("writes nothing when the API fails", async () => {
    installFakeApi({
      "GET /v1/perfil/yo/datos": () =>
        reply(503, { error: { code: "AUTH_PROVIDER_UNAVAILABLE", message: "" } }),
    });
    await renderApp(<DownloadDataScreen />);
    await press();
    expect(
      await screen.findByText("No hemos podido preparar tus datos. Inténtalo de nuevo."),
    ).toBeTruthy();
    expect(mockWrite).not.toHaveBeenCalled();
    expect(mockShare).not.toHaveBeenCalled();
  });
});
