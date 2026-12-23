import { setPostLoginTarget, takePostLoginTarget } from "./postLoginTarget";

describe("postLoginTarget", () => {
  it("devuelve el destino guardado una sola vez", () => {
    setPostLoginTarget("/invitacion/Ab3_dE-fGh1JkLmNoPqRsT");
    expect(takePostLoginTarget()).toBe("/invitacion/Ab3_dE-fGh1JkLmNoPqRsT");
    expect(takePostLoginTarget()).toBeNull();
  });

  it("null borra el destino", () => {
    setPostLoginTarget("/mis-viajes");
    setPostLoginTarget(null);
    expect(takePostLoginTarget()).toBeNull();
  });
});
