import { fireEvent, render, screen } from "@testing-library/react-native";
import "../../lib/i18n";
import { VerifiedScreen } from "./VerifiedScreen";

const mockRouter = {
  push: jest.fn(),
  replace: jest.fn(),
  back: jest.fn(),
  canGoBack: () => true,
};
jest.mock("expo-router", () => ({ useRouter: () => mockRouter }));

beforeEach(() => {
  jest.clearAllMocks();
});

describe("VerifiedScreen", () => {
  it("explica los tres puntos y lo que no garantiza, para planes gratis", async () => {
    await render(<VerifiedScreen />);
    expect(screen.getByRole("header", { name: "Qué significa «Plan probado»" })).toBeOnTheScreen();
    expect(
      screen.getByText(
        "Sabes que el creador hizo el viaje de verdad, no que lo copió de una guía.",
      ),
    ).toBeOnTheScreen();
    for (const [title, body] of [
      [
        "Fotos con fecha y lugar",
        "Comparamos las fotos que sube el creador con las paradas del plan.",
      ],
      [
        "Fechas y rutas coherentes",
        "Comprobamos que el recorrido es posible en el tiempo que dice el plan.",
      ],
      ["Se mantiene al día", "Si una parada cierra o cambia, avisamos al creador."],
    ] as const) {
      expect(screen.getByText(title)).toBeOnTheScreen();
      expect(screen.getByText(body)).toBeOnTheScreen();
    }
    expect(screen.getByText("Lo que no garantiza.")).toBeOnTheScreen();
    expect(
      screen.getByText(
        /Precios y horarios pueden cambiar\. No es una opinión nuestra sobre si el viaje te gustará\./,
      ),
    ).toBeOnTheScreen();
    // Sin compras hasta la fase 9.
    expect(screen.queryByText(/compr/)).toBeNull();
  });

  it("los números van en orden y el círculo de volver vuelve", async () => {
    await render(<VerifiedScreen />);
    expect(screen.getAllByText(/^[123]$/).map((node) => node.props.children as string)).toEqual([
      "1",
      "2",
      "3",
    ]);
    await fireEvent.press(screen.getByRole("button", { name: "Volver" }));
    expect(mockRouter.back).toHaveBeenCalled();
  });
});
