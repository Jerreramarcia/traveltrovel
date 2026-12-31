import { fingerprint, pendingOf, updateOf } from "./draftCopy";
import { draftFixture } from "./testing";

describe("updateOf y la insignia «Plan probado»", () => {
  it("manda la insignia también quitada", () => {
    expect(updateOf(draftFixture({ badgeRequested: false })).badgeRequested).toBe(false);
    expect(updateOf(draftFixture({ badgeRequested: true })).badgeRequested).toBe(true);
    expect(updateOf(draftFixture({})).badgeRequested).toBeUndefined();
  });

  it("un guardado hecho sobre una insignia quitada la lleva quitada aunque la caché la tenga", () => {
    // El primer PUT (con la casilla quitada) aún no ha vuelto y la caché sigue con la insignia.
    const pending = updateOf(draftFixture({ badgeRequested: false }));
    const next = updateOf({ ...draftFixture({ badgeRequested: true }), ...pending });
    expect(next.badgeRequested).toBe(false);
  });

  it("una copia guardada antes de la insignia sigue casando con un servidor que no la tiene", () => {
    const server = draftFixture({ badgeRequested: false });
    const before = updateOf(server);
    delete before.badgeRequested;
    const next = { ...before, step: 3 };
    expect(pendingOf({ base: fingerprint(before), next }, server)).toEqual(next);
    // Con la insignia pedida en el servidor ya no es la misma base.
    expect(
      pendingOf({ base: fingerprint(before), next }, draftFixture({ badgeRequested: true })),
    ).toBeNull();
  });
});
