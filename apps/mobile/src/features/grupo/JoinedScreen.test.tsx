import { fireEvent, screen } from "@testing-library/react-native";
import "../../lib/i18n";
import { installFakeApi, reply } from "../../lib/testing";
import { JoinedScreen } from "./JoinedScreen";
import { ana, luis, renderApp, TRIP_ID, travelersFixture, tripFixture } from "./testing";

jest.mock("../../lib/api");
jest.mock("expo-secure-store", () =>
  jest
    .requireActual<typeof import("../../lib/secureStoreMock")>("../../lib/secureStoreMock")
    .secureStoreMock(),
);
const mockRouter = { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: () => true };
jest.mock("expo-router", () => ({
  useRouter: () => mockRouter,
  useFocusEffect: (effect: () => undefined) => {
    jest
      .requireActual<typeof import("../../lib/focusEffectMock")>("../../lib/focusEffectMock")
      .useFocusEffectMock(effect);
  },
}));

beforeEach(() => {
  jest.clearAllMocks();
});

describe("JoinedScreen", () => {
  it("says you are in the trip, with whom, and opens the trip", async () => {
    installFakeApi({
      [`GET /v1/viajes/${TRIP_ID}`]: () => reply(200, tripFixture({ myRole: "traveler" })),
      [`GET /v1/viajes/${TRIP_ID}/viajeros`]: () =>
        reply(
          200,
          travelersFixture({
            members: [
              { ...ana, role: "organizer" },
              luis,
              {
                participantId: "0190a000-0000-7000-8000-0000000000e9",
                name: "Marta Ruiz",
                role: "traveler",
                isMe: true,
                contact: null,
                claimedFromName: null,
              },
            ],
            pending: [],
          }),
        ),
    });
    await renderApp(<JoinedScreen tripId={TRIP_ID} />);
    expect(await screen.findByText("Ya estás en Kioto")).toBeTruthy();
    expect(await screen.findByText("Ves el plan con Ana y Luis.")).toBeTruthy();
    // «Añadir un gasto» es de otra fase.
    expect(screen.queryByText(/gasto/)).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Ver el viaje" }));
    expect(mockRouter.replace).toHaveBeenCalledWith(`/viajes/${TRIP_ID}`);
  });
});
