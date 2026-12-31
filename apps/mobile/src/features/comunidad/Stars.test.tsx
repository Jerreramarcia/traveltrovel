import { fireEvent, render, screen } from "@testing-library/react-native";
import "../../lib/i18n";
import { Stars } from "./Stars";

describe("Stars", () => {
  it("editable: un botón por estrella con su número y su texto, y tocar cambia el valor", async () => {
    const onChange = jest.fn();
    await render(<Stars value={0} onChange={onChange} size={34} />);
    const labels = screen
      .getAllByRole("button")
      .map((button) => String(button.props.accessibilityLabel));
    expect(labels).toEqual([
      "1 estrella, Malo",
      "2 estrellas, Flojo",
      "3 estrellas, Bien",
      "4 estrellas, Muy bueno",
      "5 estrellas, Excelente",
    ]);
    await fireEvent.press(screen.getByRole("button", { name: "4 estrellas, Muy bueno" }));
    expect(onChange).toHaveBeenCalledWith(4);
  });

  it("editable: la marcada lo anuncia", async () => {
    await render(<Stars value={3} onChange={jest.fn()} size={34} />);
    expect(screen.getByRole("button", { name: "3 estrellas, Bien" })).toBeSelected();
    expect(screen.getByRole("button", { name: "4 estrellas, Muy bueno" })).not.toBeSelected();
  });

  it("sin onChange es una imagen con la nota, sin botones", async () => {
    await render(<Stars value={5} size={14} />);
    expect(screen.queryAllByRole("button")).toHaveLength(0);
    expect(screen.getByLabelText("5 estrellas, Excelente")).toBeOnTheScreen();
  });

  it("sin nota (0), la imagen dice «Sin valoración»", async () => {
    await render(<Stars value={0} size={14} />);
    expect(screen.getByLabelText("Sin valoración")).toBeOnTheScreen();
  });
});
