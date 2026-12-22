import { render, screen } from "@testing-library/react-native";
import "../../lib/i18n";
import { LegalDocumentScreen } from "./LegalDocumentScreen";

let mockDoc = "terminos-uso";
jest.mock("expo-router", () => ({
  useRouter: () => ({ back: jest.fn() }),
  useLocalSearchParams: () => ({ doc: mockDoc }),
}));

describe("LegalDocumentScreen", () => {
  it.each(["terminos-uso", "privacidad"])("shows the draft marker in %s", async (doc) => {
    mockDoc = doc;
    await render(<LegalDocumentScreen />);
    expect(screen.getByText("Borrador, pendiente de revisión legal")).toBeTruthy();
  });

  it.each(["terminos-uso", "privacidad"])(
    "%s expone una sola cabecera (la del título, no la fila superior vacía)",
    async (doc) => {
      mockDoc = doc;
      await render(<LegalDocumentScreen />);
      expect(screen.getAllByRole("header")).toHaveLength(1);
    },
  );
});
