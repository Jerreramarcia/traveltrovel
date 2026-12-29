import { fireEvent, render, screen } from "@testing-library/react-native";
import { DiscardDialog } from "./DiscardDialog";

describe("DiscardDialog", () => {
  it("pinta el título y los dos botones, cada uno con su acción", async () => {
    const onKeep = jest.fn();
    const onDiscard = jest.fn();
    await render(
      <DiscardDialog
        visible
        title="¿Descartar el recuerdo?"
        onKeep={onKeep}
        onDiscard={onDiscard}
      />,
    );
    expect(screen.getByText("¿Descartar el recuerdo?")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Seguir editando" }));
    expect(onKeep).toHaveBeenCalledTimes(1);
    expect(onDiscard).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole("button", { name: "Descartar" }));
    expect(onDiscard).toHaveBeenCalledTimes(1);
  });

  it("no pinta nada cuando no está visible", async () => {
    await render(
      <DiscardDialog visible={false} title="t" onKeep={() => {}} onDiscard={() => {}} />,
    );
    expect(screen.queryByText("t")).toBeNull();
  });
});
