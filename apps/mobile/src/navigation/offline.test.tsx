import { QueryClient } from "@tanstack/react-query";
import { screen, waitFor } from "@testing-library/react-native";
import { File } from "expo-file-system";
import type { ReactElement } from "react";
import { apiBaseUrl } from "../lib/api";
import "../lib/i18n";
import { ToastProvider } from "../lib/toast";
import { installFakeApi, pullToRefresh, reply, sessionFixture } from "../lib/testing";
import { bookingFixture, IMAGE_FILE_ID } from "../features/cartera/testing";
import { balancesFixture, summaryFixture as expensesFixture } from "../features/gastos/testing";
import { travelersFixture } from "../features/grupo/testing";
import { photoFixture } from "../features/medios/testing";
import { planDetailFixture, planId, planFixture, mediaId } from "../features/planes/testing";
import { listSummaryFixture, placeFixture } from "../features/guardados/testing";
import {
  diskFiles,
  kvStore,
  renderWithOffline,
  resetDisk,
  seedPersistedCache,
  setNetwork,
} from "../features/sinconexion/testing";
import {
  dayFromToday,
  stopFixture,
  summaryFixture,
  TRIP_ID,
  tripWithStops,
} from "../features/viajes/testing";
import { TodayBookingsOfTrip, WalletScreen } from "../features/cartera";
import { BalancesScreen, ExpensesScreen } from "../features/gastos";
import { prefetchOfflineTrips } from "../features/sinconexion";
import { SavedScreen } from "../features/guardados";
import { PlanScreen } from "../features/planes";
import { TimelineScreen, TodayScreen } from "../features/viajes";
import { offlineSources } from "./offlineSources";
import { todayOffline } from "./offlineToday";

/** El `RefreshControl` del scroll de la pantalla. */
function refreshControl(): ReactElement<{ refreshing: boolean }> {
  const [scroll] = screen.container.queryAll((node) => node.props["refreshControl"] !== undefined);
  if (scroll === undefined) throw new Error("ningún scroll con refreshControl");
  return scroll.props["refreshControl"] as ReactElement<{ refreshing: boolean }>;
}

// Sin conexión de punta a punta: la descarga por adelantado con las fuentes reales de cada
// feature y, después, las pantallas de un viaje guardado con la red cortada.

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
  canDismiss: jest.fn(() => true),
  dismissAll: jest.fn(),
  dismissTo: jest.fn(),
};
jest.mock("expo-router", () => ({
  useRouter: () => mockRouter,
  useFocusEffect: (effect: () => undefined) => {
    jest
      .requireActual<typeof import("../lib/focusEffectMock")>("../lib/focusEffectMock")
      .useFocusEffectMock(effect);
  },
}));

const session = sessionFixture();
const PROFILE = session.user.id;
const base = `/v1/viajes/${TRIP_ID}`;
const ARCHIVED = "0190a000-0000-7000-8000-0000000000a2";
const ENDED = "0190a000-0000-7000-8000-0000000000a3";
const LATER = "0190a000-0000-7000-8000-0000000000a4";
const PDF_ID = "0190a000-0000-7000-8000-0000000000f9";
const PHOTO = photoFixture({ tripId: TRIP_ID });

const trip = tripWithStops([
  stopFixture({ dayNumber: 2, place: { ...stopFixture().place, name: "Fushimi Inari" } }),
]);
const booking = bookingFixture({
  tripId: TRIP_ID,
  title: "Ryokan Gion",
  kind: "lodging",
  startDate: dayFromToday(-1),
  endDate: dayFromToday(2),
  files: [
    { id: PDF_ID, contentType: "application/pdf", size: 2000, position: 0 },
    { id: IMAGE_FILE_ID, contentType: "image/jpeg", size: 1000, position: 1 },
  ],
});
const fileUrl = (fileId: string) =>
  `http://api.test${base}/reservas/${booking.id}/ficheros/${fileId}`;
const thumbUrl = `http://api.test${base}/fotos/${PHOTO.id}/miniatura`;

function serveOnline() {
  return installFakeApi({
    "GET /v1/viajes": () =>
      reply(200, {
        trips: [
          summaryFixture(),
          summaryFixture({ id: ARCHIVED, name: "Archivado", archived: true }),
          summaryFixture({
            id: ENDED,
            name: "Acabó ayer",
            startDate: dayFromToday(-5),
            endDate: dayFromToday(-1),
          }),
          summaryFixture({
            id: LATER,
            name: "Dentro de 31 días",
            startDate: dayFromToday(31),
            endDate: dayFromToday(35),
          }),
        ],
      }),
    [`GET ${base}`]: () => reply(200, trip),
    [`GET ${base}/viajeros`]: () => reply(200, travelersFixture()),
    [`GET ${base}/reservas`]: () => reply(200, { bookings: [booking] }),
    [`GET ${base}/gastos`]: () => reply(200, expensesFixture()),
    [`GET ${base}/gastos/lista`]: () => reply(200, { expenses: expensesFixture().recent }),
    [`GET ${base}/saldos`]: () => reply(200, balancesFixture()),
    [`GET ${base}/tipos`]: () =>
      reply(200, { currency: "EUR", date: dayFromToday(0), rates: { JPY: "0.006" } }),
    [`GET ${base}/fotos`]: () => reply(200, { photos: [PHOTO], nextCursor: null }),
    [`GET ${base}/videos`]: () => reply(200, { videos: [], nextCursor: null }),
  });
}

/** Sin red: cualquier petición falla antes de llegar (estado 0). */
function serveOffline() {
  const noNetwork = () => {
    throw new TypeError("Network request failed");
  };
  return installFakeApi(new Proxy({}, { get: () => noNetwork }));
}

const downloads = () => jest.mocked(File.downloadFileAsync).mock.calls.map(([url]) => url);

beforeEach(async () => {
  jest.clearAllMocks();
  jest.mocked(apiBaseUrl).mockReturnValue("http://api.test");
  await kvStore().clear();
  resetDisk();
  await setNetwork({ online: true });
});

describe("descarga por adelantado", () => {
  it("sin wifi baja los datos y los ficheros de reservas de los viajes que tocan, no las miniaturas", async () => {
    const calls = serveOnline();
    const { sessionStore } = jest.requireActual<typeof import("../lib/session")>("../lib/session");
    await sessionStore.save(session);
    const client = new QueryClient();
    await prefetchOfflineTrips(client, {
      wifi: false,
      profileId: PROFILE,
      sources: offlineSources,
    });

    const asked = calls.map((call) => call.key);
    expect(asked).toEqual(
      expect.arrayContaining([
        `GET ${base}`,
        `GET ${base}/viajeros`,
        `GET ${base}/reservas`,
        `GET ${base}/gastos`,
        `GET ${base}/gastos/lista`,
        `GET ${base}/saldos`,
        `GET ${base}/tipos`,
        `GET ${base}/fotos`,
        `GET ${base}/videos`,
      ]),
    );
    for (const other of [ARCHIVED, ENDED, LATER]) {
      expect(asked.filter((key) => key.includes(other))).toEqual([]);
    }
    expect(downloads().sort()).toEqual([fileUrl(IMAGE_FILE_ID), fileUrl(PDF_ID)].sort());
    expect(diskFiles()).toHaveLength(2);
    expect(diskFiles().every((path) => path.includes(`/files/${PROFILE}/trips/${TRIP_ID}/`))).toBe(
      true,
    );
  });

  it("con wifi baja también las miniaturas de las fotos", async () => {
    serveOnline();
    const { sessionStore } = jest.requireActual<typeof import("../lib/session")>("../lib/session");
    await sessionStore.save(session);
    await prefetchOfflineTrips(new QueryClient(), {
      wifi: true,
      profileId: PROFILE,
      sources: offlineSources,
    });
    expect(downloads()).toContain(thumbUrl);
  });
});

describe("un viaje guardado, con la red cortada", () => {
  const BANNER = "Sin conexión. Te enseñamos lo que tienes guardado en el móvil.";

  async function openOffline(ui: ReactElement) {
    serveOnline();
    const { sessionStore } = jest.requireActual<typeof import("../lib/session")>("../lib/session");
    await sessionStore.save(session);
    // Lo que dejó la última descarga con wifi, guardado en el móvil de esta cuenta.
    await seedPersistedCache(PROFILE, async (client) => {
      await prefetchOfflineTrips(client, {
        wifi: true,
        profileId: PROFILE,
        sources: offlineSources,
      });
    });
    // La app se cierra y se abre en modo avión.
    serveOffline();
    await setNetwork({ online: false });
    await renderWithOffline(ui, { session });
  }

  it("Plan enseña el viaje y sus paradas con el aviso", async () => {
    await openOffline(<TimelineScreen tripId={TRIP_ID} />);
    expect(await screen.findByText("Fushimi Inari")).toBeTruthy();
    expect(screen.getByText(BANNER)).toBeTruthy();
  });

  it("Hoy enseña las paradas guardadas, las reservas del día y qué necesita red", async () => {
    await openOffline(
      <TodayScreen
        tripId={TRIP_ID}
        extra={<TodayBookingsOfTrip tripId={TRIP_ID} />}
        offline={todayOffline}
      />,
    );
    expect(await screen.findByText("Fushimi Inari")).toBeTruthy();
    expect(screen.getAllByText("Guardado")).not.toHaveLength(0);
    expect(await screen.findByText("Ryokan Gion")).toBeTruthy();
    expect(screen.getByText("Con conexión")).toBeTruthy();
    expect(screen.getByText("Los gastos que añadas se sincronizarán al volver.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Reintentar" })).toBeTruthy();
    expect(screen.getByText(BANNER)).toBeTruthy();
  });

  it("sin red, deslizar para recargar no se queda girando", async () => {
    await openOffline(<TimelineScreen tripId={TRIP_ID} />);
    expect(await screen.findByText("Fushimi Inari")).toBeTruthy();
    await pullToRefresh();
    await waitFor(() => {
      expect(refreshControl().props.refreshing).toBe(false);
    });
    expect(screen.getByText("Fushimi Inari")).toBeTruthy();
  });

  it("Cartera enseña las reservas, disponibles sin conexión", async () => {
    await openOffline(<WalletScreen tripId={TRIP_ID} />);
    expect(await screen.findByText("Ryokan Gion")).toBeTruthy();
    expect(screen.getByText("Disponibles sin conexión")).toBeTruthy();
    expect(screen.getByText(BANNER)).toBeTruthy();
  });

  it("Gastos enseña los gastos", async () => {
    await openOffline(<ExpensesScreen tripId={TRIP_ID} />);
    expect(await screen.findByText("Ceremonia del té")).toBeTruthy();
    expect(screen.getByText(BANNER)).toBeTruthy();
  });

  it("Saldos enseña quién debe a quién", async () => {
    await openOffline(<BalancesScreen tripId={TRIP_ID} />);
    expect(await screen.findAllByText(/Ana/)).not.toHaveLength(0);
    expect(screen.getByText(BANNER)).toBeTruthy();
  });

  it("con la red de vuelta, el aviso se va", async () => {
    await openOffline(<WalletScreen tripId={TRIP_ID} />);
    expect(await screen.findByText(BANNER)).toBeTruthy();
    serveOnline();
    await setNetwork({ online: true });
    await waitFor(() => {
      expect(screen.queryByText(BANNER)).toBeNull();
    });
  });
});

// Los planes guardados: su ficha y sus miniaturas bajan con la descarga por adelantado y, con la app
// cerrada y vuelta a abrir sin red, el plan guardado se abre entero.
describe("planes guardados", () => {
  const PLAN = planDetailFixture({ saved: true });
  const savedList = [planFixture(1, { title: PLAN.title, cover: PLAN.cover })];
  const plansUrl = (variant: string, id: string) =>
    `http://api.test/v1/planes/${planId(1)}/medios/${id}/${variant}`;

  function serveSaved(saved = savedList) {
    return installFakeApi({
      "GET /v1/viajes": () => reply(200, { trips: [] }),
      "GET /v1/guardados/planes": () => reply(200, { plans: saved }),
      "GET /v1/guardados/lugares": () => reply(200, { places: [placeFixture(1)] }),
      "GET /v1/guardados/listas": () =>
        reply(200, { lists: [listSummaryFixture(1, { name: "Para Lisboa" })] }),
      [`GET /v1/planes/${planId(1)}`]: () => reply(200, PLAN),
    });
  }

  it("baja la ficha de cada plan guardado y, solo con wifi, sus miniaturas", async () => {
    const { sessionStore } = jest.requireActual<typeof import("../lib/session")>("../lib/session");
    await sessionStore.save(session);
    serveSaved();
    await prefetchOfflineTrips(new QueryClient(), {
      wifi: false,
      profileId: PROFILE,
      sources: offlineSources,
    });
    expect(downloads()).toEqual([]);

    const calls = serveSaved();
    await prefetchOfflineTrips(new QueryClient(), {
      wifi: true,
      profileId: PROFILE,
      sources: offlineSources,
    });
    expect(calls.map((call) => call.key)).toContain(`GET /v1/planes/${planId(1)}`);
    // Fotos: su miniatura; el vídeo (el sexto medio): su portada.
    expect(downloads()).toEqual(
      expect.arrayContaining([
        plansUrl("miniatura", mediaId(1)),
        plansUrl("miniatura", mediaId(5)),
        plansUrl("portada", mediaId(6)),
      ]),
    );
    expect(
      diskFiles().every((path) => path.includes(`/files/${PROFILE}/plans/${planId(1)}/`)),
    ).toBe(true);
  });

  it("sin red y con la app vuelta a abrir, el plan guardado se abre entero", async () => {
    const { sessionStore } = jest.requireActual<typeof import("../lib/session")>("../lib/session");
    await sessionStore.save(session);
    serveSaved();
    await seedPersistedCache(PROFILE, async (client) => {
      await prefetchOfflineTrips(client, {
        wifi: true,
        profileId: PROFILE,
        sources: offlineSources,
      });
    });
    serveOffline();
    await setNetwork({ online: false });
    await renderWithOffline(
      <ToastProvider>
        <PlanScreen planId={planId(1)} onSetSaved={jest.fn()} />
      </ToastProvider>,
      { session },
    );
    expect(await screen.findByText("Lisboa a pie, 1 día")).toBeTruthy();
    expect(screen.getByText("Café en Baixa")).toBeTruthy();
    expect(screen.getByText("Miradouro da Graça")).toBeTruthy();
    expect(screen.getByText("Consejos")).toBeTruthy();
    expect(screen.getByText("Lleva calzado cómodo.")).toBeTruthy();
  });

  it("Guardados enseña los planes, lugares y listas guardados sin red", async () => {
    const { sessionStore } = jest.requireActual<typeof import("../lib/session")>("../lib/session");
    await sessionStore.save(session);
    serveSaved();
    await seedPersistedCache(PROFILE, async (client) => {
      await prefetchOfflineTrips(client, {
        wifi: true,
        profileId: PROFILE,
        sources: offlineSources,
      });
    });
    serveOffline();
    await setNetwork({ online: false });
    await renderWithOffline(<SavedScreen />, { session });
    expect(await screen.findByText("1 plan guardado")).toBeTruthy();
    // El título de la tarjeta va en el nombre de su botón.
    expect(screen.getByRole("button", { name: /^Lisboa a pie, 1 día,/ })).toBeTruthy();
  });

  it("baja como mucho los 20 planes guardados más recientes", async () => {
    const { sessionStore } = jest.requireActual<typeof import("../lib/session")>("../lib/session");
    await sessionStore.save(session);
    const many = Array.from({ length: 25 }, (_, index) => planFixture(index + 1));
    const calls = installFakeApi({
      "GET /v1/viajes": () => reply(200, { trips: [] }),
      "GET /v1/guardados/planes": () => reply(200, { plans: many }),
      "GET /v1/guardados/lugares": () => reply(200, { places: [] }),
      "GET /v1/guardados/listas": () => reply(200, { lists: [] }),
      ...Object.fromEntries(
        many.map((plan) => [
          `GET /v1/planes/${plan.id}`,
          () => reply(200, { ...PLAN, id: plan.id, media: [] }),
        ]),
      ),
    });
    await prefetchOfflineTrips(new QueryClient(), {
      wifi: true,
      profileId: PROFILE,
      sources: offlineSources,
    });
    const fetched = calls.filter((call) => /^GET \/v1\/planes\/[^/]+$/.test(call.key));
    expect(fetched.map((call) => call.key)).toEqual(
      many.slice(0, 20).map((plan) => `GET /v1/planes/${plan.id}`),
    );
  });

  it("deja de bajar y de escribir en la caché si la cuenta deja de estar activa", async () => {
    const { sessionStore } = jest.requireActual<typeof import("../lib/session")>("../lib/session");
    await sessionStore.save(session);
    serveSaved();
    const client = new QueryClient();
    await prefetchOfflineTrips(client, {
      wifi: true,
      profileId: PROFILE,
      sources: offlineSources,
      isActive: () => false,
    });
    expect(
      client
        .getQueryCache()
        .findAll()
        .filter((query) => query.queryKey[0] === "guardados" || query.queryKey[0] === "planes"),
    ).toEqual([]);
    expect(diskFiles()).toEqual([]);

    // Se corta a media descarga de miniaturas: ya no se baja ninguna más.
    let checks = 0;
    await prefetchOfflineTrips(client, {
      wifi: true,
      profileId: PROFILE,
      sources: offlineSources,
      isActive: () => ++checks <= 8,
    });
    expect(diskFiles().length).toBeGreaterThan(0);
    expect(diskFiles().length).toBeLessThan(6);
  });

  it("un plan que ya no está guardado pierde sus miniaturas y deja de contar como guardado", async () => {
    const { sessionStore } = jest.requireActual<typeof import("../lib/session")>("../lib/session");
    await sessionStore.save(session);
    serveSaved();
    const client = new QueryClient();
    await prefetchOfflineTrips(client, { wifi: true, profileId: PROFILE, sources: offlineSources });
    expect(diskFiles().length).toBeGreaterThan(0);
    // Se quitó desde otro móvil.
    serveSaved([]);
    await prefetchOfflineTrips(client, { wifi: true, profileId: PROFILE, sources: offlineSources });
    expect(diskFiles()).toEqual([]);
    expect(
      client.getQueryData<{ saved: boolean }>(["planes", PROFILE, "plan", planId(1)])?.saved,
    ).toBe(false);
  });
});
