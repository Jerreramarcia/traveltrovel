import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import Storage from "expo-sqlite/kv-store";
import "../../../lib/i18n";
import { setNetwork } from "../../../lib/offlineTesting";
import { apiError, installFakeApi, reply, sessionFixture } from "../../../lib/testing";
import { accountSignedOut } from "../../sinconexion";
import { renderApp } from "../testing";
import { DetailsScreen } from "./DetailsScreen";
import { draftCopyKey, updateOf, writeDraftCopy } from "./draftCopy";
import { draftFixture, PLAN } from "./testing";

jest.mock("../../../lib/api");
jest.mock("expo-secure-store", () =>
  jest
    .requireActual<typeof import("../../../lib/secureStoreMock")>("../../../lib/secureStoreMock")
    .secureStoreMock(),
);
const mockRouter = {
  push: jest.fn(),
  replace: jest.fn(),
  back: jest.fn(),
  dismissTo: jest.fn(),
  canGoBack: () => true,
};
jest.mock("expo-router", () => ({ useRouter: () => mockRouter }));

const BASE = `/v1/mis-planes/${PLAN}/borrador`;
const PROFILE = sessionFixture().user.id;

beforeEach(async () => {
  jest.clearAllMocks();
  await Storage.clear();
  await setNetwork({ online: true });
});

/** El servidor falso guarda lo que se le manda; `fail` hace fallar los siguientes `PUT`. */
function serve(draft = draftFixture()) {
  const server = { draft, fail: null as number | null };
  const calls = installFakeApi({
    [`GET ${BASE}`]: () => reply(200, server.draft),
    [`GET ${BASE}/presupuesto`]: () => reply(200, { perPersonPerDayEur: null }),
    [`PUT ${BASE}`]: () => {
      if (server.fail !== null) return apiError(server.fail, "ID_CONFLICT");
      server.draft = { ...server.draft, ...(calls.at(-1)?.body as object) };
      return reply(200, server.draft);
    },
  });
  const puts = () => calls.filter((call) => call.key === `PUT ${BASE}`);
  return { server, puts };
}

const show = () => renderApp(<DetailsScreen planId={PLAN} />, { signedIn: true });
const title = () => screen.findByLabelText("Título del plan");
const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));
const sent = (body: unknown) => (body as { details: { title: string } }).details.title;

describe("autoguardado", () => {
  it("2000 ms después de escribir hace un PUT, y uno solo tras dos cambios seguidos", async () => {
    const { puts } = serve();
    await show();
    await fireEvent.changeText(await title(), "Kioto a pie");
    await wait(1000);
    await fireEvent.changeText(await title(), "Kioto a pie y en tren");
    await wait(1500);
    expect(puts()).toHaveLength(0);
    await waitFor(() => {
      expect(puts()).toHaveLength(1);
    });
    expect(sent(puts()[0]?.body)).toBe("Kioto a pie y en tren");
    await wait(2200);
    expect(puts()).toHaveLength(1);
  }, 15000);

  it("abrir sin cambiar nada no guarda", async () => {
    const { puts } = serve();
    const view = await show();
    await title();
    await wait(2200);
    await view.unmount();
    expect(puts()).toHaveLength(0);
  }, 10000);

  it("un PUT fallido dice «Sin guardar · Reintentar», y «Reintentar» lo repite", async () => {
    const { server, puts } = serve();
    server.fail = 500;
    await show();
    await fireEvent.changeText(await title(), "Kioto a pie");
    const retry = await screen.findByRole(
      "button",
      { name: "Sin guardar · Reintentar" },
      { timeout: 4000 },
    );
    server.fail = null;
    await fireEvent.press(retry);
    await waitFor(() => {
      expect(puts()).toHaveLength(2);
    });
    await waitFor(() => {
      expect(screen.queryByText("Sin guardar · Reintentar")).toBeNull();
    });
    expect(sent(puts()[1]?.body)).toBe("Kioto a pie");
  }, 10000);

  it("antes del PUT deja una copia local, que se borra al guardar", async () => {
    const { server } = serve();
    server.fail = 500;
    await show();
    await fireEvent.changeText(await title(), "Kioto a pie");
    await screen.findByText("Sin guardar · Reintentar", undefined, { timeout: 4000 });
    const key = draftCopyKey(PROFILE, PLAN);
    expect(key).toBe(`draft.${PROFILE}.${PLAN}.v1`);
    expect(await Storage.getItem(key)).toContain("Kioto a pie");
    server.fail = null;
    await fireEvent.press(screen.getByRole("button", { name: "Sin guardar · Reintentar" }));
    await waitFor(async () => {
      expect(await Storage.getItem(key)).toBeNull();
    });
  }, 10000);

  it("con una copia local más nueva que la del servidor se abre la copia, y se guarda", async () => {
    const draft = draftFixture();
    const { puts } = serve(draft);
    await writeDraftCopy(PROFILE, PLAN, updateOf(draft), {
      ...updateOf(draft),
      details: { ...draft.details, title: "Lo que escribí" },
    });
    await show();
    expect(await screen.findByDisplayValue("Lo que escribí")).toBeOnTheScreen();
    await waitFor(() => {
      expect(puts()).toHaveLength(1);
    });
    expect(sent(puts()[0]?.body)).toBe("Lo que escribí");
  });

  it("si el servidor cambió después de la copia, manda el servidor y la copia se borra", async () => {
    const draft = draftFixture();
    const { puts } = serve(draft);
    const before = { ...updateOf(draft), details: { ...draft.details, title: "Muy vieja" } };
    await writeDraftCopy(PROFILE, PLAN, before, {
      ...before,
      details: { ...draft.details, title: "Lo que escribí" },
    });
    await show();
    expect(await screen.findByDisplayValue("Kioto en 3 días")).toBeOnTheScreen();
    expect(puts()).toHaveLength(0);
    expect(await Storage.getItem(draftCopyKey(PROFILE, PLAN))).toBeNull();
  });

  it("al cerrar la sesión la copia se borra", async () => {
    const draft = draftFixture();
    await writeDraftCopy(PROFILE, PLAN, updateOf(draft), updateOf(draft));
    await accountSignedOut(PROFILE, "signOut");
    expect(await Storage.getItem(draftCopyKey(PROFILE, PLAN))).toBeNull();
  });
});
