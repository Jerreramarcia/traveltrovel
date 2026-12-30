import { QueryClient } from "@tanstack/react-query";
import { act, fireEvent, screen } from "@testing-library/react-native";
import "../../../lib/i18n";
import { resetDisk } from "../../../lib/offlineTesting";
import { sessionStore } from "../../../lib/session";
import { installFakeApi, reply, sessionFixture } from "../../../lib/testing";
import { cancelUploadsResume, startUploadsSync } from "./syncUploads";
import { renderApp, TRIP_ID } from "../testing";
import { enqueuePhotos, ME, photoUpload } from "./testing";
import {
  enqueueUploads,
  failUpload,
  finishUpload,
  forgetUploadsMemory,
  listUploads,
  setWaitUntil,
} from "./uploadQueue";
import { UploadsBanner } from "./UploadsBanner";

jest.mock("../../../lib/api");
jest.mock("expo-secure-store", () =>
  jest
    .requireActual<typeof import("../../../lib/secureStoreMock")>("../../../lib/secureStoreMock")
    .secureStoreMock(),
);

type FakeKv = { clear(): Promise<void> };
const kv = (): FakeKv => jest.requireMock<{ Storage: FakeKv }>("expo-sqlite/kv-store").Storage;

const onOpen = jest.fn();
const banner = <UploadsBanner tripId={TRIP_ID} onOpen={onOpen} />;
const fail = (id: string) => failUpload(ME, id, { error: "No se pudo subir" }, "");

beforeEach(async () => {
  jest.clearAllMocks();
  resetDisk();
  await kv().clear();
  forgetUploadsMemory();
});

afterEach(() => {
  jest.useRealTimers();
});

it("paints nothing without pending or failed uploads", async () => {
  await enqueuePhotos(1);
  await finishUpload(ME, "f1");
  await renderApp(banner);
  await act(async () => {
    await listUploads(ME);
  });
  expect(screen.queryByRole("button")).toBeNull();
});

it("says how many are done out of the total and opens the queue", async () => {
  await enqueuePhotos(12);
  for (const id of ["f1", "f2", "f3"]) await finishUpload(ME, id);
  await renderApp(banner);
  await fireEvent.press(await screen.findByRole("button", { name: "Subiendo 3 de 12. Ver" }));
  expect(onOpen).toHaveBeenCalled();
  expect(screen.queryByText(/sin subir/)).toBeNull();
});

it("with two failed uploads offers to retry both", async () => {
  await enqueuePhotos(3);
  await fail("f1");
  await fail("f2");
  await renderApp(banner);
  await fireEvent.press(await screen.findByRole("button", { name: "2 sin subir · Reintentar" }));
  await act(async () => {
    expect((await listUploads(ME)).map((entry) => entry.status)).toEqual([
      "queued",
      "queued",
      "queued",
    ]);
  });
  expect(screen.queryByText(/sin subir/)).toBeNull();
});

it("after the last automatic retry offers «Reintentar» by itself", async () => {
  jest.useFakeTimers();
  await sessionStore.save(sessionFixture());
  await enqueuePhotos(1);
  installFakeApi({ [`POST /v1/viajes/${TRIP_ID}/fotos`]: () => reply(503) });
  void startUploadsSync(ME, new QueryClient());
  // 5 + 10 + 20 + 40 s de esperas, sin que la persona toque nada.
  await jest.advanceTimersByTimeAsync(75_000);
  await renderApp(banner);
  expect(await screen.findByRole("button", { name: "1 sin subir · Reintentar" })).toBeTruthy();
  cancelUploadsResume();
});

it("counts down while the queue waits for the upload limit", async () => {
  jest.useFakeTimers();
  await enqueuePhotos(1);
  await setWaitUntil(ME, Date.now() + 45_000);
  await renderApp(banner);
  expect(await screen.findByText("Seguimos en 45 s")).toBeTruthy();
  await act(async () => {
    await jest.advanceTimersByTimeAsync(1000);
  });
  expect(screen.getByText("Seguimos en 44 s")).toBeTruthy();
  await act(async () => {
    await jest.advanceTimersByTimeAsync(44_000);
  });
  expect(screen.queryByText(/Seguimos en/)).toBeNull();
});

it("a new batch starts its own count, without the ones already uploaded", async () => {
  await enqueuePhotos(2);
  await finishUpload(ME, "f1");
  await finishUpload(ME, "f2");
  await enqueueUploads(ME, [photoUpload("f3")]);
  await renderApp(banner);
  expect(await screen.findByRole("button", { name: "Subiendo 0 de 1. Ver" })).toBeTruthy();
});
