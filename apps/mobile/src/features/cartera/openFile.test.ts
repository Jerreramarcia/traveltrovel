import * as Sharing from "expo-sharing";
import { File } from "expo-file-system";
import { sessionStore } from "../../lib/session";
import { sessionFixture } from "../../lib/testing";
import { diskFiles, resetDisk } from "../../lib/offlineTesting";
import type { BookingFile } from "./api";
import { openBookingFile } from "./openFile";

// Abrir un PDF de una reserva: el guardado en el móvil o, si no está, se baja con la sesión y se
// guarda antes; se abre con el visor del sistema.

jest.mock("expo-sharing", () => ({ isAvailableAsync: jest.fn(), shareAsync: jest.fn() }));
jest.mock("expo-secure-store", () =>
  jest
    .requireActual<typeof import("../../lib/secureStoreMock")>("../../lib/secureStoreMock")
    .secureStoreMock(),
);

const PROFILE = sessionFixture().user.id;
const KEY = "trips/t1/bookings/b1/f1.pdf";
const LOCAL = `file:///document/files/${PROFILE}/${KEY}`;
const source = { key: KEY, uri: "http://api.test/v1/viajes/t1/reservas/b1/ficheros/f1" };
const pdf: BookingFile = { id: "f1", contentType: "application/pdf", size: 10, position: 0 };

beforeEach(async () => {
  jest.clearAllMocks();
  resetDisk();
  jest.mocked(Sharing.isAvailableAsync).mockResolvedValue(true);
  await sessionStore.save(sessionFixture());
});

describe("openBookingFile", () => {
  it("lo baja con la sesión, lo guarda y lo abre con el visor del sistema", async () => {
    expect(await openBookingFile(PROFILE, source, pdf)).toBe(true);
    expect(File.downloadFileAsync).toHaveBeenCalledWith(
      source.uri,
      expect.anything(),
      expect.objectContaining({ headers: { Authorization: "Bearer access-1" } }),
    );
    expect(diskFiles()).toEqual([LOCAL]);
    expect(Sharing.shareAsync).toHaveBeenCalledWith(LOCAL, { mimeType: "application/pdf" });
  });

  it("si ya está guardado, no lo vuelve a bajar", async () => {
    await openBookingFile(PROFILE, source, pdf);
    jest.mocked(File.downloadFileAsync).mockClear();
    expect(await openBookingFile(PROFILE, source, pdf)).toBe(true);
    expect(File.downloadFileAsync).not.toHaveBeenCalled();
  });

  it("si no se puede bajar, dice que no y no abre nada", async () => {
    jest.mocked(File.downloadFileAsync).mockRejectedValueOnce(new Error("sin red"));
    expect(await openBookingFile(PROFILE, source, pdf)).toBe(false);
    expect(Sharing.shareAsync).not.toHaveBeenCalled();
  });

  it("si el móvil no tiene visor para compartir, dice que no", async () => {
    jest.mocked(Sharing.isAvailableAsync).mockResolvedValue(false);
    expect(await openBookingFile(PROFILE, source, pdf)).toBe(false);
    expect(Sharing.shareAsync).not.toHaveBeenCalled();
  });

  it("si el visor falla, dice que no en vez de lanzar", async () => {
    jest.mocked(Sharing.shareAsync).mockRejectedValueOnce(new Error("cancelado"));
    expect(await openBookingFile(PROFILE, source, pdf)).toBe(false);
  });

  it("con la sesión de otra cuenta no baja nada", async () => {
    await sessionStore.save(sessionFixture({ user: { id: "otra", emailVerified: true } }));
    expect(await openBookingFile(PROFILE, source, pdf)).toBe(false);
    expect(File.downloadFileAsync).not.toHaveBeenCalled();
  });
});
