import { resetDisk } from "../../lib/offlineTesting";
import { clearAccountData } from "../sinconexion";
import { readLastTarget, saveLastTarget } from "./lastTarget";

beforeEach(() => {
  resetDisk();
});

describe("último destino de «Añadir a mi día»", () => {
  it("recuerda viaje y día por cuenta", async () => {
    expect(await readLastTarget("ana")).toBeNull();
    await saveLastTarget("ana", { tripId: "t1", dayNumber: 2 });
    expect(await readLastTarget("ana")).toEqual({ tripId: "t1", dayNumber: 2 });
    expect(await readLastTarget("luis")).toBeNull();
  });

  it("se borra al cerrar sesión", async () => {
    await saveLastTarget("ana", { tripId: "t1", dayNumber: 2 });
    await clearAccountData("ana");
    expect(await readLastTarget("ana")).toBeNull();
  });
});
