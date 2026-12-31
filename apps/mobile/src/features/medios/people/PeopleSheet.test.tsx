import { fireEvent, render, screen } from "@testing-library/react-native";
import "../../../lib/i18n";
import { PeopleSheet } from "./PeopleSheet";

const photos = ["a", "b"].map((id) => ({ id, kind: "photo" as const, source: null }));

describe("PeopleSheet", () => {
  it("answers «none» for all with «No sale nadie», and only then", async () => {
    const onAnswer = jest.fn();
    await render(<PeopleSheet photos={photos} onAnswer={onAnswer} />);
    await fireEvent(screen.getByTestId("people-modal"), "requestClose");
    expect(onAnswer).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole("button", { name: "No sale nadie" }));
    expect(onAnswer).toHaveBeenCalledWith({ a: "none", b: "none" });
  });

  it("«atrás» returns to the previous question and «Difuminar caras» is proposed", async () => {
    const onAnswer = jest.fn();
    await render(<PeopleSheet photos={photos} onAnswer={onAnswer} />);
    await fireEvent.press(screen.getByRole("checkbox", { name: "Foto 2: sale alguien" }));
    await fireEvent.press(screen.getByRole("button", { name: "Continuar con 1 marcada" }));
    expect(screen.getByRole("radio", { name: /Difuminar caras/ })).toBeChecked();
    await fireEvent(screen.getByTestId("people-modal"), "requestClose");
    expect(screen.getByText("¿Sale alguien en estas fotos?")).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole("button", { name: "Continuar con 1 marcada" }));
    await fireEvent.press(screen.getByRole("button", { name: "Difuminar" }));
    expect(onAnswer).toHaveBeenCalledWith({ a: "none", b: "blurred" });
  });
});

describe("PeopleSheet · motivo", () => {
  it("con un vídeo sin decidir, el botón apagado dice por qué", async () => {
    await render(
      <PeopleSheet photos={[{ id: "v", kind: "video", source: null }]} onAnswer={jest.fn()} />,
    );
    await fireEvent.press(screen.getByRole("checkbox", { name: "Vídeo 1: sale alguien" }));
    await fireEvent.press(screen.getByRole("button", { name: "Continuar con 1 marcada" }));
    expect(screen.getByRole("button", { name: "Continuar" })).toBeDisabled();
    expect(screen.getByText("Elige qué hacer con este vídeo")).toBeOnTheScreen();
  });
});

describe("PeopleSheet · «Solo tú»", () => {
  it("lo de un recuerdo «Solo tú» lleva su candado al marcar y al decidir", async () => {
    await render(<PeopleSheet photos={photos} privateIds={["b"]} onAnswer={jest.fn()} />);
    expect(screen.getByRole("checkbox", { name: "Foto 2: sale alguien, Solo tú" })).toBeTruthy();
    expect(screen.getAllByText("Solo tú")).toHaveLength(1);
    await fireEvent.press(screen.getByRole("checkbox", { name: "Foto 2: sale alguien, Solo tú" }));
    await fireEvent.press(screen.getByRole("button", { name: "Continuar con 1 marcada" }));
    expect(screen.getByText("Solo tú")).toBeOnTheScreen();
  });
});
