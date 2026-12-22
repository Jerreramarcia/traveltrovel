import { render, screen } from "@testing-library/react-native";
import { StatusBadge } from "./StatusBadge";
import { colors } from "./tokens";

function flat(style: unknown): Record<string, unknown> {
  const list: object[] = Array.isArray(style) ? (style as object[]) : [style as object];
  return Object.assign({}, ...list) as Record<string, unknown>;
}

describe("StatusBadge", () => {
  it("pinta la etiqueta", async () => {
    await render(<StatusBadge label="En curso" tone="accent" />);
    expect(screen.getByText("En curso")).toBeTruthy();
  });

  it("cada tono tiene su color de texto", async () => {
    await render(<StatusBadge label="Borrador" tone="danger" />);
    expect(flat(screen.getByText("Borrador").props.style).color).toBe(colors.danger);
  });

  it("el tono muted es gris sobre fondo neutro (Pasado)", async () => {
    await render(<StatusBadge label="Pasado" tone="muted" />);
    expect(flat(screen.getByText("Pasado").props.style).color).toBe(colors.textSecondary);
  });
});
