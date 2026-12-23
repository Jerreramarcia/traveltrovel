import { render, screen } from "@testing-library/react-native";
import "../../lib/i18n";
import { ExpensesHelpScreen } from "./ExpensesHelpScreen";

jest.mock("expo-router", () => ({
  useRouter: () => ({ back: jest.fn(), replace: jest.fn(), canGoBack: () => true }),
}));

describe("ExpensesHelpScreen", () => {
  it("explains adding, settling and exporting", async () => {
    await render(<ExpensesHelpScreen />);
    expect(screen.getAllByText("Gastos y saldos").length).toBeGreaterThan(0);
    expect(screen.getByText("Añadir un gasto")).toBeTruthy();
    expect(
      screen.getByText("Desde la pestaña Gastos, con importe y quién participa."),
    ).toBeTruthy();
    expect(screen.getByText("Liquidar deudas")).toBeTruthy();
    expect(screen.getByText("Exportar")).toBeTruthy();
  });
});
