import { describe, expect, it } from "vitest";
import { ANA, LEO, TOM, ZOE, setupComunidad } from "../testing/setup.js";
import {
  hideCreator,
  hiddenCreatorsOf,
  listHiddenCreators,
  unhideCreator,
} from "./hidden-creators.js";

describe("hidden creators", () => {
  it("hides and unhides creators idempotently, with their names, newest first", async () => {
    const { deps, clock } = setupComunidad();
    await hideCreator(deps, ANA, ZOE);
    clock.now += 1000;
    await hideCreator(deps, ANA, TOM);
    await hideCreator(deps, ANA, ZOE);
    expect(await listHiddenCreators(deps, ANA)).toEqual([
      { profileId: TOM, name: "Tom" },
      { profileId: ZOE, name: "Zoe" },
    ]);
    expect(await hiddenCreatorsOf(deps, ANA)).toEqual([TOM, ZOE]);
    await unhideCreator(deps, ANA, TOM);
    await unhideCreator(deps, ANA, TOM);
    expect(await hiddenCreatorsOf(deps, ANA)).toEqual([ZOE]);
    expect(await hiddenCreatorsOf(deps, LEO)).toEqual([]);
  });

  it("hiding myself is a 400 and someone who does not exist a 404", async () => {
    const { deps } = setupComunidad();
    await expect(hideCreator(deps, ANA, ANA)).rejects.toMatchObject({ status: 400 });
    await expect(
      hideCreator(deps, ANA, "10000000-0000-4000-8000-0000000000ff"),
    ).rejects.toMatchObject({ status: 404 });
  });
});
