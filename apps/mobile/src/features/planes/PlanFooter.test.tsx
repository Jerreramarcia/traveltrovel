import { fireEvent, render, screen } from "@testing-library/react-native";
import "../../lib/i18n";
import { PlanFooter } from "./PlanFooter";

it("«Usar este plan» y el marcador, que refleja si está guardado", async () => {
  const onToggleSave = jest.fn();
  const onUse = jest.fn();
  const view = await render(<PlanFooter saved={false} onToggleSave={onToggleSave} onUse={onUse} />);
  await fireEvent.press(screen.getByRole("button", { name: "Usar este plan" }));
  expect(onUse).toHaveBeenCalledTimes(1);
  const save = screen.getByRole("button", { name: "Guardar" });
  expect(save.props.accessibilityState).toMatchObject({ selected: false });
  await fireEvent.press(save);
  expect(onToggleSave).toHaveBeenCalledTimes(1);
  await view.rerender(<PlanFooter saved onToggleSave={onToggleSave} onUse={onUse} />);
  expect(screen.getByRole("button", { name: "Guardado" }).props.accessibilityState).toMatchObject({
    selected: true,
  });
});
