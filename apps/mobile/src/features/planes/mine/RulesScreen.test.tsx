import { fireEvent, render, screen } from "@testing-library/react-native";
import "../../../lib/i18n";
import { RulesScreen } from "./RulesScreen";

const mockRouter = { back: jest.fn(), replace: jest.fn(), canGoBack: () => true };
jest.mock("expo-router", () => ({ useRouter: () => mockRouter }));

describe("Normas de la comunidad", () => {
  it("paints the text of the mockup and goes back", async () => {
    await render(<RulesScreen />);
    for (const text of [
      "Normas de la comunidad",
      "Para que los planes sean de fiar, pedimos esto a todos los creadores.",
      "Solo planes que hayas hecho tú.",
      "Nada copiado de otras webs ni de otros creadores.",
      "Fotos propias",
      "o con permiso para usarlas.",
      "Precios y horarios reales",
      ", revisados al publicar.",
      "Sin datos personales",
      "de otras personas, ni contenido ofensivo.",
      "Enlaces de afiliados avisados",
      "como tales.",
      "Si no se cumplen",
      "Podemos pedirte cambios, ocultar el plan o cerrar la cuenta si se repite. Siempre te lo explicamos.",
    ]) {
      expect(screen.getByText(text, { exact: false })).toBeTruthy();
    }
    await fireEvent.press(screen.getByRole("button", { name: "Entendido" }));
    expect(mockRouter.back).toHaveBeenCalled();
  });
});
