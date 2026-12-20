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
});
