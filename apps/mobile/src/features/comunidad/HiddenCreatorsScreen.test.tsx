import { onlineManager } from "@tanstack/react-query";
import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import "../../lib/i18n";
import { setNetwork } from "../../lib/offlineTesting";
import { installFakeApi, reply } from "../../lib/testing";
import { HiddenCreatorsScreen } from "./HiddenCreatorsScreen";
import { CREATOR_ID, renderApp, USER_ID } from "./testing";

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

beforeEach(async () => {
  jest.clearAllMocks();
  await setNetwork({ online: true });
  onlineManager.setOnline(true);
});

const OTHER_ID = "a3000000-0000-4000-8000-000000000002";

describe("HiddenCreatorsScreen", () => {
  it("lists who I stopped seeing and «Volver a ver» undoes it and refreshes Descubrir", async () => {
    let creators = [
      { profileId: CREATOR_ID, name: "Lucía F." },
      { profileId: OTHER_ID, name: "David R." },
    ];
    const calls = installFakeApi({
      "GET /v1/creadores-ocultos": () => reply(200, { creators }),
      [`DELETE /v1/creadores-ocultos/${CREATOR_ID}`]: () => {
        creators = creators.filter((one) => one.profileId !== CREATOR_ID);
        return reply(204);
      },
    });
    const { client } = await renderApp(<HiddenCreatorsScreen />, { signedIn: true });
    const discover = ["planes", USER_ID, "lista", { category: null }] as const;
    client.setQueryData(discover, { pages: [] });
    expect(screen.getByRole("header", { name: "Creadores ocultos" })).toBeTruthy();
    expect(await screen.findByText("Lucía F.")).toBeTruthy();
    expect(screen.getByText("David R.")).toBeTruthy();

    await fireEvent.press(screen.getByRole("button", { name: "Volver a ver a Lucía F." }));
    await waitFor(() => {
      expect(calls.some((call) => call.key === `DELETE /v1/creadores-ocultos/${CREATOR_ID}`)).toBe(
        true,
      );
    });
    await waitFor(() => {
      expect(screen.queryByText("Lucía F.")).toBeNull();
    });
    expect(screen.getByText("David R.")).toBeTruthy();
    expect(client.getQueryState(discover)?.isInvalidated).toBe(true);
  });

  it("with nobody hidden it says so", async () => {
    installFakeApi({ "GET /v1/creadores-ocultos": () => reply(200, { creators: [] }) });
    await renderApp(<HiddenCreatorsScreen />, { signedIn: true });
    expect(await screen.findByText("No has dejado de ver a nadie.")).toBeTruthy();
  });

  it("goes back to Privacidad", async () => {
    installFakeApi({ "GET /v1/creadores-ocultos": () => reply(200, { creators: [] }) });
    await renderApp(<HiddenCreatorsScreen />, { signedIn: true });
    expect(screen.getByText("Privacidad y datos")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Volver" }));
    expect(mockRouter.back).toHaveBeenCalled();
  });
});
