import { fireEvent, render, screen } from "@testing-library/react-native";
import { Checkbox } from "./fields";

describe("Checkbox", () => {
  it("es una casilla con su etiqueta y el estado marcado", async () => {
    const onChange = jest.fn();
    await render(<Checkbox label="Perfil público" checked onChange={onChange} />);
    const box = screen.getByRole("checkbox", { name: "Perfil público" });
    expect(box.props.accessibilityState).toEqual({ checked: true });
    await fireEvent.press(box);
    expect(onChange).toHaveBeenCalledWith(false);
  });

  it.each([{ card: true }, { panel: true }])(
    "con descripción (%o) la pinta y la expone como pista sin cambiar el nombre",
    async (variant) => {
      await render(
        <Checkbox
          label="Perfil público"
          description="Otros ven tu perfil"
          checked={false}
          onChange={jest.fn()}
          {...variant}
        />,
      );
      expect(screen.getByText("Otros ven tu perfil")).toBeTruthy();
      expect(screen.getByRole("checkbox", { name: "Perfil público" }).props.accessibilityHint).toBe(
        "Otros ven tu perfil",
      );
    },
  );

  it("sin descripción no pone pista", async () => {
    await render(<Checkbox label="Resumen" checked={false} onChange={jest.fn()} card tall />);
    expect(
      screen.getByRole("checkbox", { name: "Resumen" }).props.accessibilityHint,
    ).toBeUndefined();
  });
});
