import { screen } from "@testing-library/react-native";
import { Text } from "react-native";
import { installFakeApi, reply } from "../../../lib/testing";
import { renderApp } from "../testing";
import { usePlanInReview } from "./hooks";
import { myPlan, PLAN, TRIP_KYOTO, TRIP_LISBOA } from "./testing";

jest.mock("../../../lib/api");
jest.mock("expo-secure-store", () =>
  jest
    .requireActual<typeof import("../../../lib/secureStoreMock")>("../../../lib/secureStoreMock")
    .secureStoreMock(),
);

function Probe({ tripId }: { tripId: string }) {
  return <Text>{usePlanInReview(tripId) ?? "ninguno"}</Text>;
}

describe("usePlanInReview", () => {
  beforeEach(() => {
    installFakeApi({
      "GET /v1/mis-planes": () =>
        reply(200, { plans: [myPlan({ status: "in_review", draftStep: null })] }),
    });
  });

  it("da el plan en revisión del viaje", async () => {
    await renderApp(<Probe tripId={TRIP_KYOTO} />, { signedIn: true });
    expect(await screen.findByText(PLAN)).toBeOnTheScreen();
  });

  it("y nada en otro viaje", async () => {
    await renderApp(<Probe tripId={TRIP_LISBOA} />, { signedIn: true });
    expect(await screen.findByText("ninguno")).toBeOnTheScreen();
  });
});
