import { fireEvent, screen } from "@testing-library/react-native";
import "../../../lib/i18n";
import { setNetwork } from "../../../lib/offlineTesting";
import { installFakeApi, reply } from "../../../lib/testing";
import { renderApp } from "../testing";

jest.mock("../../../lib/api");
jest.mock("expo-secure-store", () =>
  jest
    .requireActual<typeof import("../../../lib/secureStoreMock")>("../../../lib/secureStoreMock")
    .secureStoreMock(),
);
const mockRouter = {
  push: jest.fn(),
  replace: jest.fn(),
  back: jest.fn(),
  dismissTo: jest.fn(),
  dismissAll: jest.fn(),
  canGoBack: () => true,
  canDismiss: () => true,
};
jest.mock("expo-router", () => ({ useRouter: () => mockRouter }));

beforeEach(async () => {
  jest.clearAllMocks();
  await setNetwork({ online: true });
});

const press = async (name: string | RegExp) => {
  await fireEvent.press(await screen.findByRole("button", { name }));
};
import { MyPlansScreen } from "./MyPlansScreen";
import { myPlan, PLAN } from "./testing";

describe("Mis planes (entrada provisional)", () => {
  it("lists my plans with their state and resumes a draft", async () => {
    installFakeApi({
      "GET /v1/mis-planes": () => reply(200, { plans: [myPlan({ draftStep: 4 })] }),
    });
    await renderApp(<MyPlansScreen />, { signedIn: true });
    await press("Kioto en 3 días, Borrador");
    expect(mockRouter.push).toHaveBeenCalledWith(`/publicar/${PLAN}/revisar`);
    await press("Crear un plan");
    expect(mockRouter.push).toHaveBeenCalledWith("/publicar");
  });
});
