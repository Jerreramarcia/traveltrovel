import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import "../lib/i18n";
import { revokeSession } from "../lib/api";
import { installFakeApi, reply, sessionFixture } from "../lib/testing";
import SettingsRoute from "../../app/ajustes/index";
import { enqueue, outboxKey, readOutbox } from "../features/gastos/offline/outbox";
import { ANA_ID, ME_ID, TRIP_ID } from "../features/gastos/testing";
import { profileFixture } from "../features/perfil/testing";
import { kvStore, renderWithOffline } from "../features/sinconexion/testing";
import { enqueuePhotos } from "../features/medios/queue/testing";
import {
  failUpload,
  finishUpload,
  forgetUploadsMemory,
  listUploads,
} from "../features/medios/queue/uploadQueue";

// Cerrar sesión con cambios de gastos sin enviar (spec §2.5): avisa antes y, si la persona lo
// confirma, la cola de esa cuenta se borra del móvil con el resto de sus datos.

jest.mock("../lib/api");
jest.mock("expo-secure-store", () =>
  jest
    .requireActual<typeof import("../lib/secureStoreMock")>("../lib/secureStoreMock")
    .secureStoreMock(),
);
const mockRouter = {
  push: jest.fn(),
  replace: jest.fn(),
  back: jest.fn(),
  canGoBack: () => true,
  dismissTo: jest.fn(),
};
jest.mock("expo-router", () => ({
  useRouter: () => mockRouter,
  Redirect: () => null,
}));

const session = sessionFixture();
const PROFILE = session.user.id;

beforeEach(async () => {
  jest.clearAllMocks();
  jest.mocked(revokeSession).mockResolvedValue(undefined);
  await kvStore().clear();
  forgetUploadsMemory();
  installFakeApi({ "GET /v1/perfil/yo": () => reply(200, profileFixture()) });
});

it("cerrar sesión con un cambio sin enviar avisa y, al confirmar, borra la cola", async () => {
  await enqueue(PROFILE, {
    tripId: TRIP_ID,
    kind: "recordSettlement",
    targetId: "0190a000-0000-7000-8000-0000000000d9",
    payload: { from: ANA_ID, to: ME_ID, amountMinor: 500, method: "cash" },
  });
  await renderWithOffline(<SettingsRoute />, { session });
  await fireEvent.press(await screen.findByRole("button", { name: "Cerrar sesión" }));
  expect(
    await screen.findByText(
      "Tienes 1 cambio de gastos sin enviar. Si cierras sesión ahora, se perderá.",
    ),
  ).toBeTruthy();
  expect(await readOutbox(PROFILE)).toHaveLength(1);
  await fireEvent.press(screen.getByRole("button", { name: "Cerrar sesión igualmente" }));
  await waitFor(async () => {
    expect(await kvStore().getItem(outboxKey(PROFILE))).toBeNull();
  });
  expect(await readOutbox(PROFILE)).toEqual([]);
});

it("cerrar sesión con fotos sin subir (en cola o falladas) avisa antes", async () => {
  await enqueuePhotos(3);
  await finishUpload(PROFILE, "f1");
  await failUpload(PROFILE, "f2", { error: "x" }, "");
  await renderWithOffline(<SettingsRoute />, { session });
  await fireEvent.press(await screen.findByRole("button", { name: "Cerrar sesión" }));
  expect(
    await screen.findByText("Tienes 2 subidas sin terminar; si cierras sesión se perderán."),
  ).toBeTruthy();
  expect(screen.queryByText(/cambios? de gastos/)).toBeNull();
  expect(revokeSession).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByRole("button", { name: "Cerrar sesión igualmente" }));
  await waitFor(async () => {
    expect(await listUploads(PROFILE)).toEqual([]);
  });
});

it("sin cambios sin enviar cierra sesión sin preguntar", async () => {
  await renderWithOffline(<SettingsRoute />, { session });
  await fireEvent.press(await screen.findByRole("button", { name: "Cerrar sesión" }));
  expect(screen.queryByText(/sin enviar/)).toBeNull();
  await waitFor(() => {
    expect(revokeSession).toHaveBeenCalledTimes(1);
  });
});
