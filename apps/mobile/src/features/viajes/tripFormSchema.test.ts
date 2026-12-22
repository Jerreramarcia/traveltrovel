import { tripFormSchema } from "./tripFormSchema";
import { placeFixture } from "./testing";

const base = { name: "Kioto", destination: placeFixture() };
const issues = (startDate: string, endDate: string) =>
  tripFormSchema.safeParse({ ...base, startDate, endDate }).error?.issues ?? [];

describe("tripFormSchema", () => {
  it("rechaza un fin anterior al inicio con endBeforeStart en endDate", () => {
    const found = issues("2026-10-17", "2026-10-14");
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ message: "endBeforeStart", path: ["endDate"] });
  });

  it("admite el mismo día y rechaza más de 90 días con tooLong", () => {
    expect(issues("2026-10-14", "2026-10-14")).toEqual([]);
    expect(issues("2026-10-01", "2027-03-01")[0]).toMatchObject({ message: "tooLong" });
  });

  it("pide fechas bien escritas", () => {
    expect(issues("", "").map((i) => i.message)).toEqual(["dateInvalid", "dateInvalid"]);
  });
});
