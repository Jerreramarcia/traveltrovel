import { fireEvent, render, screen } from "@testing-library/react-native";
import "../../lib/i18n";
import { MemoryMenu } from "./MemoryMenu";
import { entryFixture } from "./testing";

const { memory } = entryFixture({ id: "m1", mine: true });

async function open() {
  const onEdit = jest.fn();
  const onDelete = jest.fn();
  if (memory === null) throw new Error("sin recuerdo");
  await render(<MemoryMenu memory={memory} onEdit={onEdit} onDelete={onDelete} />);
  const more = screen.getByRole("button", { name: "Más acciones del recuerdo" });
  expect(screen.queryByRole("menuitem", { name: "Editar" })).toBeNull();
  await fireEvent.press(more);
  return { onEdit, onDelete };
}

describe("MemoryMenu", () => {
  it.each(["Editar", "Borrar"] as const)("«%s» calls its action and closes", async (name) => {
    const actions = await open();
    await fireEvent.press(screen.getByRole("menuitem", { name }));
    expect(name === "Editar" ? actions.onEdit : actions.onDelete).toHaveBeenCalledWith(memory);
    expect(screen.queryByRole("menuitem", { name })).toBeNull();
  });

  it("closes when you touch outside", async () => {
    const actions = await open();
    await fireEvent.press(screen.getByRole("button", { name: "Cerrar" }));
    expect(screen.queryByRole("menuitem", { name: "Editar" })).toBeNull();
    expect(actions.onEdit).not.toHaveBeenCalled();
  });
});
