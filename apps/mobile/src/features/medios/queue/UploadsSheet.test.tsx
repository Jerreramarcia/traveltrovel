import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import "../../../lib/i18n";
import { resetDisk } from "../../../lib/offlineTesting";
import { installFakeApi, reply } from "../../../lib/testing";
import { renderApp, TRIP_ID, tripFixture } from "../testing";
import { enqueuePhotos, ME, photoUpload, videoUpload } from "./testing";
import {
  claimNextUpload,
  enqueueUploads,
  failUpload,
  finishUpload,
  forgetUploadsMemory,
  listUploads,
  setUploadProgress,
  setWaitUntil,
} from "./uploadQueue";
import { UploadsSheet } from "./UploadsSheet";

jest.mock("../../../lib/api");
jest.mock("expo-secure-store", () =>
  jest
    .requireActual<typeof import("../../../lib/secureStoreMock")>("../../../lib/secureStoreMock")
    .secureStoreMock(),
);
const mockRouter = { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: () => true };
jest.mock("expo-router", () => ({ useRouter: () => mockRouter }));

type FakeKv = { clear(): Promise<void> };
const kv = (): FakeKv => jest.requireMock<{ Storage: FakeKv }>("expo-sqlite/kv-store").Storage;

const sheet = <UploadsSheet tripId={TRIP_ID} />;
const ids = async () => (await listUploads(ME)).map((entry) => entry.id);

beforeEach(async () => {
  jest.clearAllMocks();
  resetDisk();
  await kv().clear();
  forgetUploadsMemory();
  installFakeApi({ [`GET /v1/viajes/${TRIP_ID}`]: () => reply(200, tripFixture()) });
});

/** Una subida, una en marcha al 40 %, una en cola y una fallada. */
async function fourStates() {
  await enqueueUploads(ME, [
    photoUpload("hecha"),
    videoUpload("marcha"),
    photoUpload("cola", null),
    photoUpload("fallada"),
  ]);
  await finishUpload(ME, "hecha");
  await claimNextUpload(ME);
  setUploadProgress(ME, "marcha", 0.4);
  await failUpload(ME, "fallada", { error: "La foto pesa demasiado" }, "");
}

it("shows the four states with the stop of each entry", async () => {
  await fourStates();
  await renderApp(sheet);
  expect(await screen.findByText("Fushimi Inari · vídeo")).toBeTruthy();
  expect(screen.getByText("Subiendo 40 %")).toBeTruthy();
  expect(screen.getByText("En cola")).toBeTruthy();
  expect(screen.getByText("Subida")).toBeTruthy();
  expect(screen.getByText("La foto pesa demasiado")).toBeTruthy();
  expect(screen.getByText("1 de 4 subidas · 1 sin subir")).toBeTruthy();
  // Solo las falladas se reintentan o se quitan.
  expect(screen.getAllByRole("button", { name: /^Quitar/ })).toHaveLength(1);
});

it("retries and removes a failed entry", async () => {
  await fourStates();
  await renderApp(sheet);
  await fireEvent.press(await screen.findByRole("button", { name: "Reintentar Gion" }));
  await waitFor(async () => {
    expect((await listUploads(ME)).at(-1)?.status).toBe("queued");
  });
  await act(async () => {
    await failUpload(ME, "fallada", { error: "No se pudo subir" }, "");
  });
  await fireEvent.press(screen.getByRole("button", { name: "Quitar Gion" }));
  await waitFor(async () => {
    expect(await ids()).toEqual(["hecha", "marcha", "cola"]);
  });
});

it("retries every failed entry at once", async () => {
  await enqueuePhotos(3);
  await failUpload(ME, "f1", { error: "x" }, "");
  await failUpload(ME, "f2", { error: "x" }, "");
  await renderApp(sheet);
  await fireEvent.press(await screen.findByRole("button", { name: "Reintentar las 2" }));
  await waitFor(async () => {
    expect((await listUploads(ME)).map((entry) => entry.status)).toEqual([
      "queued",
      "queued",
      "queued",
    ]);
  });
});

it("«Cancelar todo» asks first and, confirmed, empties the trip queue and closes the sheet", async () => {
  await enqueuePhotos(2);
  await renderApp(sheet);
  await fireEvent.press(await screen.findByRole("button", { name: "Cancelar todo" }));
  expect(screen.getByText("¿Cancelar las subidas?")).toBeTruthy();
  expect(screen.queryByText(/notas de tus recuerdos/)).toBeNull();
  expect(await ids()).toEqual(["f1", "f2"]);
  await fireEvent.press(screen.getByRole("button", { name: "Seguir subiendo" }));
  expect(screen.queryByText("¿Cancelar las subidas?")).toBeNull();
  expect(await ids()).toEqual(["f1", "f2"]);
  expect(mockRouter.back).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByRole("button", { name: "Cancelar todo" }));
  await fireEvent.press(screen.getByRole("button", { name: "Cancelar subidas" }));
  await waitFor(async () => {
    expect(await ids()).toEqual([]);
  });
  expect(mockRouter.back).toHaveBeenCalled();
});

it("«Cancelar todo» warns that unsent memory notes are lost too", async () => {
  await enqueueUploads(ME, [
    {
      target: {
        kind: "memory",
        tripId: TRIP_ID,
        memoryId: "m1",
        input: { note: "Hola", dayNumber: 1, stopId: null, visibility: "group" },
      },
      file: null,
      thumb: null,
    },
  ]);
  await renderApp(sheet);
  await fireEvent.press(await screen.findByRole("button", { name: "Cancelar todo" }));
  expect(screen.getByText(/notas de tus recuerdos/)).toBeTruthy();
});

it("folds the finished ones beyond two and says the wait", async () => {
  await enqueuePhotos(5);
  for (const id of ["f1", "f2", "f3", "f4"]) await finishUpload(ME, id);
  await setWaitUntil(ME, Date.now() + 45_000);
  await renderApp(sheet);
  expect(await screen.findByText("y 2 más hechas")).toBeTruthy();
  expect(screen.getAllByText("Subida")).toHaveLength(2);
  expect(screen.getByText(/Seguimos en 4[45] s/)).toBeTruthy();
});

it("a memory with media is not listed on its own", async () => {
  const photo = photoUpload("m1-foto");
  await enqueueUploads(ME, [
    {
      target: {
        kind: "memory",
        tripId: TRIP_ID,
        memoryId: "m1",
        input: { note: "Hola", dayNumber: 1, stopId: null, visibility: "group" },
      },
      file: null,
      thumb: null,
    },
    { ...photo, target: { ...photo.target, memoryId: "m1" } },
  ]);
  await renderApp(sheet);
  expect(await screen.findByText("0 de 1 subidas")).toBeTruthy();
});

it("a finished entry keeps its thumbnail", async () => {
  await enqueuePhotos(1);
  await finishUpload(ME, "f1");
  await renderApp(sheet);
  expect(await screen.findByTestId("upload-thumb-f1")).toBeTruthy();
});

describe("un recuerdo que no se pudo subir", () => {
  const note = (id = "m1") => ({
    target: {
      kind: "memory" as const,
      tripId: TRIP_ID,
      memoryId: id,
      input: { note: "Cena en Gion", dayNumber: 1, stopId: null, visibility: "group" as const },
    },
    file: null,
    thumb: null,
  });

  it("se puede abrir para editarlo", async () => {
    await enqueueUploads(ME, [note()]);
    await failUpload(ME, "m1", { error: "No tienes permiso" }, "");
    await renderApp(sheet);
    await fireEvent.press(await screen.findByRole("button", { name: "Editar Día 1" }));
    expect(mockRouter.push).toHaveBeenCalledWith(`/viajes/${TRIP_ID}/diario/m1`);
  });

  it("«Quitar» pregunta antes de perder la nota, y «Conservar» no quita nada", async () => {
    await enqueueUploads(ME, [note()]);
    await failUpload(ME, "m1", { error: "No tienes permiso" }, "");
    await renderApp(sheet);
    await fireEvent.press(await screen.findByRole("button", { name: "Quitar Día 1" }));
    expect(screen.getByText("Se perderá la nota de este recuerdo: «Cena en Gion».")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Conservar" }));
    expect(await ids()).toEqual(["m1"]);
    await fireEvent.press(screen.getByRole("button", { name: "Quitar Día 1" }));
    await fireEvent.press(screen.getByRole("button", { name: "Quitar recuerdo" }));
    await waitFor(async () => {
      expect(await ids()).toEqual([]);
    });
  });
});
