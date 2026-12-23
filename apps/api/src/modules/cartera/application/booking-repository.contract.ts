import { afterEach, describe, expect, it } from "vitest";
import type { Booking, BookingFile } from "../domain/booking.js";
import type { BookingRepository } from "./booking-repository.js";

type Subject = {
  repo: BookingRepository;
  cleanup(): Promise<void>;
};

const NOW = new Date("2026-12-20T10:00:00.000Z");

/** Prefijo de los ids de la batería: la base real se comparte y solo se borra esto. */
export const TEST_ID_PREFIX = "00000000-0000-7000-8c00-";

let counter = 0;
/** Ids únicos por llamada: la base real se comparte entre tests. */
const nextId = () => `${TEST_ID_PREFIX}${String(++counter).padStart(12, "0")}`;

function newBooking(overrides: Partial<Booking> = {}): Booking {
  const owner = nextId();
  return {
    id: nextId(),
    tripId: nextId(),
    ownerProfileId: owner,
    visibility: "group",
    kind: "flight",
    title: "Vuelo Madrid → Osaka",
    startDate: "2027-03-10",
    startTime: "10:40",
    endDate: null,
    endTime: null,
    locator: "X7K2PQ",
    notes: "Asiento 23A",
    price: { amountMinor: 64000, currency: "EUR" },
    code: { text: "M1DOE/JOHN", format: "pdf417" },
    createdBy: owner,
    createdAt: NOW,
    updatedAt: NOW,
    files: [],
    ...overrides,
  };
}

function newFile(b: Booking, position: number, overrides: Partial<BookingFile> = {}): BookingFile {
  const id = nextId();
  return {
    id,
    bookingId: b.id,
    storageKey: `trips/${b.tripId}/bookings/${b.id}/${id}`,
    contentType: "application/pdf",
    size: 1234,
    position,
    ...overrides,
  };
}

/** La misma batería para cada implementación de `BookingRepository`. */
export function describeBookingRepositoryContract(
  name: string,
  makeSubject: () => Promise<Subject>,
): void {
  describe(`BookingRepository contract (${name})`, () => {
    let subject: Subject | undefined;
    const make = async () => {
      subject = await makeSubject();
      return subject.repo;
    };
    afterEach(async () => {
      await subject?.cleanup();
      subject = undefined;
    });

    it("guarda y lee una reserva con sus ficheros por posición", async () => {
      const repo = await make();
      const b = newBooking();
      expect(await repo.insertBooking(b)).toBe(true);
      const f1 = newFile(b, 1, { contentType: "image/png", size: 10 });
      const f0 = newFile(b, 0);
      expect(await repo.insertFile(f1)).toBe(true);
      expect(await repo.insertFile(f0)).toBe(true);
      expect(await repo.findBooking(b.id)).toEqual({ ...b, files: [f0, f1] });
      expect(await repo.findFile(f1.id)).toEqual(f1);
    });

    it("guarda los campos opcionales a null", async () => {
      const repo = await make();
      const b = newBooking({
        ownerProfileId: null,
        createdBy: null,
        startTime: null,
        locator: null,
        notes: null,
        price: null,
        code: null,
        endDate: "2027-03-12",
        endTime: "11:00",
      });
      await repo.insertBooking(b);
      expect(await repo.findBooking(b.id)).toEqual(b);
    });

    it("insertBooking e insertFile con un id que ya existe no escriben y devuelven false", async () => {
      const repo = await make();
      const b = newBooking();
      await repo.insertBooking(b);
      expect(await repo.insertBooking({ ...b, title: "Otro" })).toBe(false);
      expect((await repo.findBooking(b.id))?.title).toBe(b.title);
      const f = newFile(b, 0);
      await repo.insertFile(f);
      expect(await repo.insertFile({ ...f, size: 1 })).toBe(false);
      expect((await repo.findFile(f.id))?.size).toBe(1234);
    });

    it("updateBooking cambia los campos y devuelve false si no existe", async () => {
      const repo = await make();
      const b = newBooking();
      await repo.insertBooking(b);
      const f = newFile(b, 0);
      await repo.insertFile(f);
      const later = new Date(NOW.getTime() + 60_000);
      const next: Booking = {
        ...b,
        title: "Vuelo cambiado",
        visibility: "private",
        price: null,
        updatedAt: later,
        files: [],
      };
      expect(await repo.updateBooking(next)).toBe(true);
      expect(await repo.findBooking(b.id)).toEqual({ ...next, files: [f] });
      expect(await repo.updateBooking(newBooking())).toBe(false);
    });

    it("deleteBooking borra la reserva y sus ficheros; deleteFile solo el fichero", async () => {
      const repo = await make();
      const b = newBooking();
      await repo.insertBooking(b);
      const f0 = newFile(b, 0);
      const f1 = newFile(b, 1);
      await repo.insertFile(f0);
      await repo.insertFile(f1);
      await repo.deleteFile(f0.id);
      expect((await repo.findBooking(b.id))?.files).toEqual([f1]);
      await repo.deleteBooking(b.id);
      expect(await repo.findBooking(b.id)).toBeNull();
      expect(await repo.findFile(f1.id)).toBeNull();
    });

    it("listVisible: las del grupo y las privadas de quien mira, por fecha y hora", async () => {
      const repo = await make();
      const tripId = nextId();
      const me = nextId();
      const other = nextId();
      const late = newBooking({ tripId, startTime: "18:00" });
      const noTime = newBooking({ tripId, startTime: null });
      const mine = newBooking({
        tripId,
        visibility: "private",
        ownerProfileId: me,
        startDate: "2027-03-09",
      });
      const hidden = newBooking({ tripId, visibility: "private", ownerProfileId: other });
      const elsewhere = newBooking();
      for (const b of [late, noTime, mine, hidden, elsewhere]) await repo.insertBooking(b);
      expect((await repo.listVisible(tripId, me)).map((b) => b.id)).toEqual([
        mine.id,
        noTime.id,
        late.id,
      ]);
    });

    it("listPrivateOf, listCreatedBy y forgetProfile", async () => {
      const repo = await make();
      const me = nextId();
      const tripA = nextId();
      const privA = newBooking({ tripId: tripA, visibility: "private", ownerProfileId: me });
      const privB = newBooking({ visibility: "private", ownerProfileId: me, createdBy: me });
      const group = newBooking({ tripId: tripA, ownerProfileId: me, createdBy: me });
      const notMine = newBooking({ tripId: tripA, visibility: "private" });
      for (const b of [privA, privB, group, notMine]) await repo.insertBooking(b);

      expect((await repo.listPrivateOf(me, tripA)).map((b) => b.id)).toEqual([privA.id]);
      expect((await repo.listPrivateOf(me)).map((b) => b.id).sort()).toEqual(
        [privA.id, privB.id].sort(),
      );
      expect((await repo.listCreatedBy(me)).map((b) => b.id).sort()).toEqual(
        [privB.id, group.id].sort(),
      );

      await repo.forgetProfile(me);
      expect(await repo.findBooking(group.id)).toMatchObject({
        ownerProfileId: null,
        createdBy: null,
      });
      // Las privadas no se tocan: se borran aparte.
      expect((await repo.findBooking(privB.id))?.ownerProfileId).toBe(me);
    });

    it("deleteTripData borra solo las reservas de ese viaje", async () => {
      const repo = await make();
      const tripId = nextId();
      const a = newBooking({ tripId });
      const keep = newBooking();
      await repo.insertBooking(a);
      await repo.insertBooking(keep);
      await repo.insertFile(newFile(a, 0));
      await repo.deleteTripData(tripId);
      expect(await repo.findBooking(a.id)).toBeNull();
      expect(await repo.findBooking(keep.id)).not.toBeNull();
    });

    it("withTransaction deshace todo si falla", async () => {
      const repo = await make();
      const b = newBooking();
      await repo.insertBooking(b);
      await expect(
        repo.withTransaction(async (tx) => {
          const locked = await tx.findBooking(b.id, { lock: true });
          expect(locked?.id).toBe(b.id);
          await tx.insertFile(newFile(b, 0));
          throw new Error("falla");
        }),
      ).rejects.toThrow("falla");
      expect((await repo.findBooking(b.id))?.files).toEqual([]);
    });
  });
}
