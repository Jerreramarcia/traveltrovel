import { fireEvent, render, screen } from "@testing-library/react-native";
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

  it("la variante underline también expone pestañas", async () => {
    await render(
      <SegmentedTabs items={[...items]} value="past" variant="underline" onChange={() => {}} />,
    );
    expect(screen.getAllByRole("tab")).toHaveLength(3);
    expect(screen.getByRole("tab", { name: "Pasados" }).props.accessibilityState).toMatchObject({
      selected: true,
    });
  });
});
