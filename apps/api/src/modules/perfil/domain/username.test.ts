import { describe, expect, it } from "vitest";
import { generateUsername } from "./username.js";

const free = () => Promise.resolve(false);
const takenSet = (...names: string[]) => {
  const set = new Set(names);
  return (u: string) => Promise.resolve(set.has(u));
};

describe("generateUsername", () => {
  it("strips accents, lowercases and joins words with a dot", async () => {
    expect(await generateUsername("José Ñúñez", free)).toBe("jose.nunez");
  });

  it("adds a numeric suffix starting at 2 when taken", async () => {
    expect(await generateUsername("José Ñúñez", takenSet("jose.nunez"))).toBe("jose.nunez2");
    expect(await generateUsername("José Ñúñez", takenSet("jose.nunez", "jose.nunez2"))).toBe(
      "jose.nunez3",
    );
  });

  it("falls back to viajero when the name gives nothing valid", async () => {
    expect(await generateUsername("李", free)).toBe("viajero");
    expect(await generateUsername("ab", free)).toBe("viajero");
    expect(await generateUsername("a!b?c", free)).toBe("viajero");
    expect(await generateUsername("", free)).toBe("viajero");
  });

  it("suffixes the fallback too", async () => {
    expect(await generateUsername("李", takenSet("viajero"))).toBe("viajero2");
  });

  it("collapses runs of whitespace", async () => {
    expect(await generateUsername("  Ana   María  ", free)).toBe("ana.maria");
  });

  it("never exceeds 30 characters, suffix included", async () => {
    const long = "a".repeat(40);
    expect(await generateUsername(long, free)).toBe("a".repeat(30));
    const second = await generateUsername(long, takenSet("a".repeat(30)));
    expect(second).toBe(`${"a".repeat(29)}2`);
  });

  it("still finds a free name when the sequential ones are all taken", async () => {
    const taken = new Set(["x.y"]);
    for (let n = 2; n < 40; n++) taken.add(`x.y${String(n)}`);
    const username = await generateUsername("x y", (u) => Promise.resolve(taken.has(u)));
    expect(taken.has(username)).toBe(false);
    expect(username).toMatch(/^[a-z0-9._]{3,30}$/);
  });
});
