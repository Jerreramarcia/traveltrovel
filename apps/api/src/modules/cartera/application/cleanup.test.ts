import { describe, expect, it } from "vitest";
import { bookingInput, PDF, setupCartera, TRIP_ID } from "../testing/use-case-setup.js";
import { uploadBookingFile } from "./booking-files.js";
import { createBooking, getBooking, listBookings } from "./booking-use-cases.js";
import {
  createCarteraCleanup,
  handleAccountDeleted,
  handleGuestClaimUndone,
  handleMemberLeft,
} from "./cleanup.js";

const pdf = { bytes: PDF, contentType: "application/pdf" as const };

describe("CarteraCleanup.deleteTripData", () => {
  it("borra las reservas del viaje y el prefijo trips/<viaje>/bookings/", async () => {
    const { deps, ana, repo, storage } = setupCartera();
    const b = await createBooking(deps, ana, TRIP_ID, bookingInput());
    await uploadBookingFile(deps, ana, TRIP_ID, b.id, pdf);
    await storage.put("trips/otro/bookings/x/y", PDF, { contentType: "application/pdf", size: 8 });
    await createCarteraCleanup({ repo, storage }).deleteTripData(TRIP_ID);
    expect(await repo.findBooking(b.id)).toBeNull();
    expect(storage.keys()).toEqual(["trips/otro/bookings/x/y"]);
  });
});

describe("handleMemberLeft", () => {
  it("borra las privadas de quien sale (y sus ficheros) y deja las del grupo", async () => {
    const { deps, ana, tom, repo, storage, members } = setupCartera();
    const priv = await createBooking(deps, tom, TRIP_ID, bookingInput({ visibility: "private" }));
    await uploadBookingFile(deps, tom, TRIP_ID, priv.id, pdf);
    const group = await createBooking(deps, tom, TRIP_ID, bookingInput({ title: "Hotel" }));
    const anaPriv = await createBooking(
      deps,
      ana,
      TRIP_ID,
      bookingInput({ visibility: "private" }),
    );
    members.leave(TRIP_ID, tom);
    await handleMemberLeft({ repo, storage }, { tripId: TRIP_ID, actorProfileId: tom });
    expect(await repo.findBooking(priv.id)).toBeNull();
    expect(storage.keys()).toEqual([]);
    expect((await listBookings(deps, ana, TRIP_ID)).map((b) => b.id).sort()).toEqual(
      [group.id, anaPriv.id].sort(),
    );
  });
});

describe("handleGuestClaimUndone", () => {
  it("borra las privadas de esa cuenta en ese viaje (con ficheros), como al salir, y deja las del grupo", async () => {
    const { deps, ana, tom, repo, storage } = setupCartera();
    const priv = await createBooking(deps, tom, TRIP_ID, bookingInput({ visibility: "private" }));
    await uploadBookingFile(deps, tom, TRIP_ID, priv.id, pdf);
    const group = await createBooking(deps, tom, TRIP_ID, bookingInput({ title: "Hotel" }));
    const anaPriv = await createBooking(
      deps,
      ana,
      TRIP_ID,
      bookingInput({ visibility: "private" }),
    );
    await handleGuestClaimUndone({ repo, storage }, { tripId: TRIP_ID, memberProfileId: tom });
    expect(await repo.findBooking(priv.id)).toBeNull();
    expect(storage.keys()).toEqual([]);
    expect((await listBookings(deps, ana, TRIP_ID)).map((b) => b.id).sort()).toEqual(
      [group.id, anaPriv.id].sort(),
    );
  });
});

describe("handleAccountDeleted", () => {
  it("borra sus privadas con ficheros y deja las del grupo sin autor", async () => {
    const { deps, ana, tom, repo, storage } = setupCartera();
    const priv = await createBooking(deps, tom, TRIP_ID, bookingInput({ visibility: "private" }));
    await uploadBookingFile(deps, tom, TRIP_ID, priv.id, pdf);
    const group = await createBooking(deps, tom, TRIP_ID, bookingInput({ title: "Hotel" }));
    await uploadBookingFile(deps, tom, TRIP_ID, group.id, pdf);
    await handleAccountDeleted({ repo, storage }, { profileId: tom });
    expect(await repo.findBooking(priv.id)).toBeNull();
    expect(storage.keys()).toHaveLength(1);
    const kept = await getBooking(deps, ana, TRIP_ID, group.id);
    expect(kept.createdBy).toBeNull();
    expect(kept.files).toHaveLength(1);
  });
});
