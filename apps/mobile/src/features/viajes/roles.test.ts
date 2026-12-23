import type { TripSummary } from "./api";
import { canEditExpenses, canEditPlan, isOrganizer } from "./roles";

const as = (myRole: TripSummary["myRole"]) => ({ myRole });

describe("roles", () => {
  it("edits the plan only as organizer or traveler: a spender reads it like a viewer", () => {
    expect(canEditPlan(as("organizer"))).toBe(true);
    expect(canEditPlan(as("traveler"))).toBe(true);
    expect(canEditPlan(as("spender"))).toBe(false);
    expect(canEditPlan(as("viewer"))).toBe(false);
  });

  it("edits expenses as everyone but a viewer: a spender writes them like a traveler", () => {
    expect(canEditExpenses(as("organizer"))).toBe(true);
    expect(canEditExpenses(as("traveler"))).toBe(true);
    expect(canEditExpenses(as("spender"))).toBe(true);
    expect(canEditExpenses(as("viewer"))).toBe(false);
  });

  it("is organizer only for the organizer", () => {
    expect(isOrganizer(as("organizer"))).toBe(true);
    expect(isOrganizer(as("spender"))).toBe(false);
  });
});
