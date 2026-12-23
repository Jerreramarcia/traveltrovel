import { fireEvent, render, screen } from "@testing-library/react-native";
import "../../lib/i18n";
import { PhotosEntry } from "./PhotosEntry";
import { TRIP_ID } from "./testing";

const mockRouter = { push: jest.fn() };
jest.mock("expo-router", () => ({ useRouter: () => mockRouter }));

describe("PhotosEntry", () => {
  it("opens the trip photos from the plan", async () => {
    await render(<PhotosEntry tripId={TRIP_ID} />);
    await fireEvent.press(screen.getByRole("button", { name: "Fotos del viaje" }));
    expect(mockRouter.push).toHaveBeenCalledWith(`/viajes/${TRIP_ID}/fotos`);
  });
});
