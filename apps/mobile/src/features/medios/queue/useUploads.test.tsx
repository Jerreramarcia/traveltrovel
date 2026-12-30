import { act, renderHook } from "@testing-library/react-native";
import { File } from "expo-file-system";
import { resetDisk } from "../../../lib/offlineTesting";
import { STOP_FUSHIMI, TRIP_ID } from "../testing";
import { enqueueUploads, forgetUploadsMemory, type NewUpload, updateUpload } from "./uploadQueue";
import { useUploads } from "./useUploads";

// Lo que las pantallas saben de la cola: las subidas de su viaje o de su plan, con sus cuentas.

const ME = "5b0f2a0e-0000-4000-8000-000000000001";
jest.mock("../../identidad", () => ({
  useSession: () => ({
    status: "signedIn",
    session: { user: { id: "5b0f2a0e-0000-4000-8000-000000000001" } },
  }),
}));

type FakeKv = { clear(): Promise<void> };
const kv = (): FakeKv => jest.requireMock<{ Storage: FakeKv }>("expo-sqlite/kv-store").Storage;

const PLAN = "0190a000-0000-7000-8000-0000000000b1";
const OTHER_TRIP = "0190a000-0000-7000-8000-000000000002";

function file(name: string): string {
  const created = new File(`file:///cache/${name}`);
  created.create();
  return created.uri;
}

const photo = (id: string, tripId = TRIP_ID): NewUpload => ({
  target: {
    kind: "tripPhoto",
    tripId,
    photoId: id,
    dayNumber: 1,
    stopId: null,
    memoryId: null,
    takenAt: null,
    width: 10,
    height: 10,
  },
  file: file(`${id}.jpg`),
  thumb: file(`${id}-t.jpg`),
});

beforeEach(async () => {
  await kv().clear();
  resetDisk();
  forgetUploadsMemory();
});

it("cuenta las subidas de un viaje, y las del borrador de un plan aparte", async () => {
  const ids = ["a1", "a2", "a3"].map((n) => `0190a000-0000-7000-8000-0000000000${n}`);
  await enqueueUploads(ME, [
    photo(ids[0] ?? ""),
    photo(ids[1] ?? ""),
    photo(ids[2] ?? "", OTHER_TRIP),
    {
      target: {
        kind: "tripPhoto",
        tripId: OTHER_TRIP,
        planId: PLAN,
        photoId: "0190a000-0000-7000-8000-0000000000d1",
        dayNumber: 1,
        stopId: STOP_FUSHIMI,
        memoryId: null,
        takenAt: null,
        width: 10,
        height: 10,
      },
      file: file("d.jpg"),
      thumb: file("d-t.jpg"),
    },
  ]);
  forgetUploadsMemory();
  const trip = await renderHook(() => useUploads({ tripId: TRIP_ID }));
  const plan = await renderHook(() => useUploads({ planId: PLAN }));
  expect(trip.result.current).toMatchObject({ total: 2, done: 0, failed: 0, waitUntil: null });
  expect(plan.result.current.total).toBe(1);

  await act(async () => {
    await updateUpload(ME, ids[0] ?? "", { status: "done" });
    await updateUpload(ME, ids[1] ?? "", { status: "failed", error: "No se pudo subir." });
  });
  expect(trip.result.current).toMatchObject({ total: 2, done: 1, failed: 1 });
  expect(trip.result.current.items.map((entry) => entry.status)).toEqual(["done", "failed"]);
});
