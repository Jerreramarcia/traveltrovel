import { uuidv7 } from "./uuid";

describe("uuidv7", () => {
  it("has the v7 shape and embeds the instant", () => {
    const id = uuidv7(1_766_000_000_000);
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(parseInt(id.replace("-", "").slice(0, 12), 16)).toBe(1_766_000_000_000);
  });
  it("differs between calls", () => {
    expect(uuidv7()).not.toBe(uuidv7());
  });
});
