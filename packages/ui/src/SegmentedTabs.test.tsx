import { fireEvent, render, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import { SegmentedTabs } from "./SegmentedTabs";

const items = [
  { value: "all", label: "Todos" },
  { value: "upcoming", label: "Próximos" },
  { value: "past", label: "Pasados" },
] as const;

describe("SegmentedTabs", () => {
  it("marca la opción elegida y cambia al pulsar", async () => {
    const onChange = jest.fn();
    await render(<SegmentedTabs items={[...items]} value="all" onChange={onChange} />);
    expect((screen.toJSON() as { props: Record<string, unknown> }).props.accessibilityRole).toBe(
      "tablist",
    );
    expect(screen.getByRole("tab", { name: "Todos" }).props.accessibilityState).toMatchObject({
      selected: true,
    });
    const next = screen.getByRole("tab", { name: "Próximos" });
    expect(next.props.accessibilityState).toMatchObject({ selected: false });
    await fireEvent.press(next);
    expect(onChange).toHaveBeenCalledWith("upcoming");
  });

  it("la variante days expone pestañas y es más alta que pills", async () => {
    await render(
      <SegmentedTabs items={[...items]} value="past" variant="days" onChange={() => {}} />,
    );
    expect(screen.getAllByRole("tab")).toHaveLength(3);
    const selected = screen.getByRole("tab", { name: "Pasados" });
    expect(selected.props.accessibilityState).toMatchObject({ selected: true });
    const minHeight = (node: ReturnType<typeof screen.getByRole>) =>
      (StyleSheet.flatten(node.props.style) as { minHeight: number }).minHeight;
    expect(minHeight(selected)).toBe(44);
    await screen.unmount();
    await render(<SegmentedTabs items={[...items]} value="past" onChange={() => {}} />);
    const pill = screen.getByRole("tab", { name: "Pasados" });
    expect(minHeight(pill)).toBe(40);
  });
});
