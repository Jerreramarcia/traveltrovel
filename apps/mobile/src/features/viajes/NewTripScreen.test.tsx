import { fireEvent, render, screen } from "@testing-library/react-native";
import "../../lib/i18n";
import { NewTripScreen } from "./NewTripScreen";

const mockRouter = { push: jest.fn(), replace: jest.fn(), back: jest.fn() };
jest.mock("expo-router", () => ({ useRouter: () => mockRouter }));

describe("NewTripScreen", () => {
  it("offers «Añadir mi propio viaje» and «Unirme con un enlace»", async () => {
    await render(<NewTripScreen />);
    expect(screen.getByText("¿Qué quieres hacer?")).toBeTruthy();
    expect(screen.queryByText(/Planificar un viaje/)).toBeNull();
    expect(screen.queryByText(/plan de otro viajero/)).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: /Añadir mi propio viaje/ }));
    expect(mockRouter.push).toHaveBeenCalledWith("/viajes/crear");
    await fireEvent.press(screen.getByRole("button", { name: /Unirme con un enlace/ }));
    expect(mockRouter.push).toHaveBeenCalledWith("/unirme");
  });
});
