import { useQuery } from "@tanstack/react-query";
import { act, screen, waitFor } from "@testing-library/react-native";
import { File } from "expo-file-system";
import { Text } from "react-native";
import "../../lib/i18n";
import { sessionStore } from "../../lib/session";
import { sessionFixture } from "../../lib/testing";
import { useSession } from "../identidad";
import { fileCache } from "./fileCache";
import {
  addAccountDataCleaner,
  CACHE_MAX_AGE,
  CACHE_SCHEMA_VERSION,
  cacheKey,
} from "./persistence";
import { purgeStaleAccounts, STALE_ACCOUNT_AFTER } from "./staleAccounts";
import {
  diskFiles,
  kvStore,
  persistedText,
  renderWithOffline,
  resetDisk,
  seedPersistedCache,
  setNetwork,
} from "./testing";

jest.mock("expo-secure-store", () =>
  jest
    .requireActual<typeof import("../../lib/secureStoreMock")>("../../lib/secureStoreMock")
    .secureStoreMock(),
);

const ANA = "5b0f2a0e-0000-4000-8000-0000000000a1";
const LUIS = "5b0f2a0e-0000-4000-8000-0000000000b2";
const KIOTO = "0190a000-0000-7000-8000-000000000001";
const ROMA = "0190a000-0000-7000-8000-000000000002";
const ana = sessionFixture({ user: { id: ANA, emailVerified: true } });
const luis = sessionFixture({
  accessToken: "access-luis",
  user: { id: LUIS, emailVerified: true },
});

type Trip = { id: string; name: string };
const listTrips = jest.fn<Promise<Trip[]>, []>();

/** Pinta los viajes que haya en la caché y, con sesión, los pide (como Mis viajes). */
function TripsProbe() {
  const { status } = useSession();
  const trips = useQuery({
    queryKey: ["viajes"],
    queryFn: listTrips,
    enabled: status === "signedIn",
  });
  return (
    <Text>{trips.data === undefined ? "sin datos" : trips.data.map((t) => t.name).join(", ")}</Text>
  );
}

// Lo que cambia se guarda como mucho una vez por segundo.
const PERSIST_WAIT = { timeout: 3000 };
const offline = () => Promise.reject(new Error("sin red"));

beforeEach(async () => {
  jest.clearAllMocks();
  await kvStore().clear();
  resetDisk();
  listTrips.mockImplementation(offline);
  await setNetwork({ online: true });
});

async function seedAna() {
  await seedPersistedCache(ANA, (client) => {
    client.setQueryData(["viajes"], [{ id: KIOTO, name: "Kioto de Ana" }]);
    client.setQueryData(["cartera", KIOTO], [{ id: "b1", title: "Vuelo de Ana" }]);
  });
}

describe("OfflineProvider: caché por cuenta", () => {
  it("sin red, la cuenta guardada ve lo suyo al abrir la app", async () => {
    await seedAna();
    await setNetwork({ online: false });
    await renderWithOffline(<TripsProbe />, { session: ana });
    expect(await screen.findByText("Kioto de Ana")).toBeTruthy();
  });

  it("sin red y con otra cuenta en el móvil, no carga ni guarda nada de la anterior", async () => {
    await seedAna();
    await setNetwork({ online: false });
    const { client } = await renderWithOffline(<TripsProbe />, { session: luis });
    await waitFor(() => {
      expect(listTrips).toHaveBeenCalled();
    });
    expect(screen.getByText("sin datos")).toBeTruthy();
    expect(client.getQueryData(["viajes"])).toBeUndefined();
    expect(client.getQueryData(["cartera", KIOTO])).toBeUndefined();
    // La caché de Ana sigue en su sitio, sin tocar, y en la de Luis no entra nada de Ana.
    expect(await persistedText(ANA)).toContain("Kioto de Ana");
    expect((await persistedText(LUIS)) ?? "").not.toContain("de Ana");
  });

  it("no restaura nada hasta saber de quién es la sesión", async () => {
    await seedAna();
    const { client } = await renderWithOffline(<TripsProbe />);
    expect(screen.getByText("sin datos")).toBeTruthy();
    expect(client.getQueryData(["viajes"])).toBeUndefined();
    expect(listTrips).not.toHaveBeenCalled();
  });

  it("guarda solo las consultas de los datos del viaje que fueron bien", async () => {
    listTrips.mockResolvedValue([{ id: KIOTO, name: "Kioto" }]);
    const { client } = await renderWithOffline(<TripsProbe />, { session: ana });
    expect(await screen.findByText("Kioto")).toBeTruthy();
    await act(async () => {
      await Promise.resolve();
      client.setQueryData(["lugares", "buscar", "Gion"], [{ name: "Gion" }]);
      client.setQueryData(["perfil", ANA], { name: "Ana" });
      client.setQueryData(["gastos", KIOTO, "saldos"], { people: [] });
    });
    await waitFor(async () => {
      expect(await persistedText(ANA)).toContain("saldos");
    }, PERSIST_WAIT);
    const saved = (await persistedText(ANA)) ?? "";
    expect(saved).toContain('"name":"Kioto"');
    expect(saved).not.toContain("Gion");
    expect(saved).not.toContain("perfil");
  });

  it("la caché se descarta solo si cambia la forma de lo guardado, no con cada versión de la app", async () => {
    // Lo guardado lleva la versión del esquema de la caché, no la de la app: actualizar la app
    // desde la tienda no borra lo que se ve sin conexión.
    expect(CACHE_SCHEMA_VERSION).toBe("v1");
    await seedPersistedCache(
      ANA,
      (client) => client.setQueryData(["viajes"], [{ id: KIOTO, name: "Kioto guardado" }]),
      { buster: CACHE_SCHEMA_VERSION },
    );
    await setNetwork({ online: false });
    await renderWithOffline(<TripsProbe />, { session: ana });
    expect(await screen.findByText("Kioto guardado")).toBeTruthy();
  });

  it("no restaura una caché de más de 30 días ni la de otra forma de lo guardado", async () => {
    await seedPersistedCache(
      ANA,
      (client) => client.setQueryData(["viajes"], [{ id: KIOTO, name: "Kioto viejo" }]),
      { timestamp: Date.now() - CACHE_MAX_AGE - 1000 },
    );
    await setNetwork({ online: false });
    await renderWithOffline(<TripsProbe />, { session: ana });
    await waitFor(() => {
      expect(listTrips).toHaveBeenCalled();
    });
    expect(screen.getByText("sin datos")).toBeTruthy();

    await seedPersistedCache(
      ANA,
      (client) => client.setQueryData(["viajes"], [{ id: KIOTO, name: "Kioto de otra versión" }]),
      { buster: "v0" },
    );
    listTrips.mockClear();
    await renderWithOffline(<TripsProbe />, { session: ana });
    await waitFor(() => {
      expect(listTrips).toHaveBeenCalled();
    });
    expect(screen.queryByText("Kioto de otra versión")).toBeNull();
  });

  it("al cerrar sesión borra la caché y los ficheros de esa cuenta, y la siguiente no ve nada", async () => {
    await seedAna();
    await fileCache.get(ANA, `trips/${KIOTO}/bookings/b1/f1.pdf`, (target: File) => {
      target.create();
      return Promise.resolve();
    });
    const extra = jest.fn(() => Promise.resolve());
    const removeCleaner = addAccountDataCleaner(extra);
    await setNetwork({ online: false });
    const { client } = await renderWithOffline(<TripsProbe />, { session: ana });
    expect(await screen.findByText("Kioto de Ana")).toBeTruthy();

    await act(async () => {
      await sessionStore.clear("signOut");
    });
    await waitFor(async () => {
      expect(await kvStore().getItem(cacheKey(ANA))).toBeNull();
    });
    expect(diskFiles()).toEqual([]);
    expect(extra).toHaveBeenCalledWith(ANA, "signOut");
    expect(client.getQueryData(["viajes"])).toBeUndefined();

    await act(async () => {
      await sessionStore.save(luis);
    });
    await waitFor(() => {
      expect(screen.getByText("sin datos")).toBeTruthy();
    });
    expect((await persistedText(LUIS)) ?? "").not.toContain("de Ana");
    removeCleaner();
  });

  it("si la sesión caduca, lo guardado se queda en el móvil (aislado) y vuelve si entra la misma cuenta", async () => {
    await seedAna();
    await fileCache.get(ANA, `trips/${KIOTO}/bookings/b1/f1.pdf`, (target: File) => {
      target.create();
      return Promise.resolve();
    });
    const extra = jest.fn(() => Promise.resolve());
    const removeCleaner = addAccountDataCleaner(extra);
    await setNetwork({ online: false });
    const { client } = await renderWithOffline(<TripsProbe />, { session: ana });
    expect(await screen.findByText("Kioto de Ana")).toBeTruthy();

    await act(async () => {
      await sessionStore.clear("expired");
    });
    await waitFor(() => {
      expect(extra).toHaveBeenCalledWith(ANA, "expired");
    });
    // Fuera de la memoria (la pantalla ya no es de nadie), pero no del móvil.
    expect(client.getQueryData(["viajes"])).toBeUndefined();
    expect(await persistedText(ANA)).toContain("Kioto de Ana");
    expect(diskFiles()).toEqual([
      `file:///document/files/${ANA}/trips/${KIOTO}/bookings/b1/f1.pdf`,
    ]);

    await act(async () => {
      await sessionStore.save(ana);
    });
    expect(await screen.findByText("Kioto de Ana")).toBeTruthy();
    removeCleaner();
  });

  it("al arrancar, borra los datos de otra cuenta que lleva más de 30 días sin entrar", async () => {
    await seedAna();
    await fileCache.get(ANA, `trips/${KIOTO}/bookings/b1/f1.pdf`, (target: File) => {
      target.create();
      return Promise.resolve();
    });
    await purgeStaleAccounts(ANA, Date.now() - STALE_ACCOUNT_AFTER - 1000);
    await setNetwork({ online: false });
    await renderWithOffline(<TripsProbe />, { session: luis });
    await waitFor(() => {
      expect(diskFiles()).toEqual([]);
    });
    expect(await persistedText(ANA)).toBeNull();
  });

  it("sin red, mirar un viaje guardado no lo saca de lo guardado (la recarga espera a la red)", async () => {
    await seedAna();
    await setNetwork({ online: false });
    const { client, unmount } = await renderWithOffline(<TripsProbe />, { session: ana });
    expect(await screen.findByText("Kioto de Ana")).toBeTruthy();
    // La recarga no sale: espera a la red, con los datos y sin error.
    expect(listTrips).not.toHaveBeenCalled();
    expect(client.getQueryState(["viajes"])).toMatchObject({
      status: "success",
      fetchStatus: "paused",
    });
    // Algo cambia y se vuelve a guardar: Kioto sigue ahí.
    await act(async () => {
      await Promise.resolve();
      client.setQueryData(["gastos", KIOTO, "saldos"], { people: [] });
    });
    await waitFor(async () => {
      expect(await persistedText(ANA)).toContain("saldos");
    }, PERSIST_WAIT);
    expect(await persistedText(ANA)).toContain("Kioto de Ana");
    await unmount();

    // La app se cierra y se vuelve a abrir sin red: sigue viéndolo.
    await renderWithOffline(<TripsProbe />, { session: ana });
    expect(await screen.findByText("Kioto de Ana")).toBeTruthy();
  });

  it("si la recarga falla por la red con datos, se guardan los datos (y vuelven como buenos)", async () => {
    await seedAna();
    // Un fallo de red (estado 0): los datos siguen valiendo.
    listTrips.mockRejectedValue(Object.assign(new Error("api: 0"), { status: 0 }));
    const { client, unmount } = await renderWithOffline(<TripsProbe />, { session: ana });
    await waitFor(() => {
      expect(client.getQueryState(["viajes"])?.status).toBe("error");
    });
    await act(async () => {
      await Promise.resolve();
      client.setQueryData(["gastos", KIOTO, "saldos"], { people: [] });
    });
    await waitFor(async () => {
      expect(await persistedText(ANA)).toContain("saldos");
    }, PERSIST_WAIT);
    expect(await persistedText(ANA)).toContain("Kioto de Ana");
    await unmount();

    await setNetwork({ online: false });
    const reopened = await renderWithOffline(<TripsProbe />, { session: ana });
    expect(await screen.findByText("Kioto de Ana")).toBeTruthy();
    expect(reopened.client.getQueryState(["viajes"])?.status).toBe("success");
  });

  it("si la recarga dice que ya no existe (404), no se guarda como bueno", async () => {
    await seedPersistedCache(ANA, (client) => {
      client.setQueryData(["viajes"], [{ id: KIOTO, name: "Kioto de Ana" }]);
      client.setQueryData(["cartera", KIOTO, "b1"], { id: "b1", title: "Vuelo borrado" });
    });
    const gone = jest.fn(() =>
      Promise.reject(Object.assign(new Error("api: 404"), { status: 404 })),
    );
    function BookingProbe() {
      const booking = useQuery({ queryKey: ["cartera", KIOTO, "b1"], queryFn: gone });
      return <Text>{booking.isError ? "borrada" : "cargando"}</Text>;
    }
    listTrips.mockResolvedValue([{ id: KIOTO, name: "Kioto de Ana" }]);
    const { client, unmount } = await renderWithOffline(<BookingProbe />, { session: ana });
    expect(await screen.findByText("borrada")).toBeTruthy();
    await act(async () => {
      await Promise.resolve();
      client.setQueryData(["gastos", KIOTO, "saldos"], { people: [] });
    });
    await waitFor(async () => {
      expect(await persistedText(ANA)).toContain("saldos");
    }, PERSIST_WAIT);
    expect(await persistedText(ANA)).not.toContain("Vuelo borrado");
    await unmount();
  });

  it("sin red y sin nada guardado, la consulta falla (no se queda cargando)", async () => {
    await setNetwork({ online: false });
    const { client } = await renderWithOffline(<TripsProbe />, { session: ana });
    await waitFor(() => {
      expect(client.getQueryState(["viajes"])?.status).toBe("error");
    });
    expect(listTrips).toHaveBeenCalled();
  });

  it("al volver la red, lo que esperaba se recarga solo", async () => {
    await seedAna();
    await setNetwork({ online: false });
    await renderWithOffline(<TripsProbe />, { session: ana });
    expect(await screen.findByText("Kioto de Ana")).toBeTruthy();
    listTrips.mockResolvedValue([{ id: KIOTO, name: "Kioto al día" }]);
    await setNetwork({ online: true });
    expect(await screen.findByText("Kioto al día")).toBeTruthy();
  });

  it("si al recargar la lista falta un viaje guardado, borra su caché y sus ficheros", async () => {
    await seedPersistedCache(ANA, (client) => {
      client.setQueryData(
        ["viajes"],
        [
          { id: KIOTO, name: "Kioto" },
          { id: ROMA, name: "Roma" },
        ],
      );
      client.setQueryData(["viajes", ROMA], { id: ROMA, name: "Roma" });
      client.setQueryData(["cartera", ROMA], [{ id: "b2", title: "Tren a Roma" }]);
      client.setQueryData(["cartera", KIOTO], [{ id: "b1", title: "Vuelo" }]);
    });
    const create = (target: File) => {
      target.create();
      return Promise.resolve();
    };
    await fileCache.get(ANA, `trips/${ROMA}/bookings/b2/f2.pdf`, create);
    await fileCache.get(ANA, `trips/${KIOTO}/bookings/b1/f1.pdf`, create);
    // Te quitaron de Roma: la lista ya no lo trae.
    listTrips.mockResolvedValue([{ id: KIOTO, name: "Kioto" }]);
    const { client } = await renderWithOffline(<TripsProbe />, { session: ana });
    await waitFor(() => {
      expect(client.getQueryData(["cartera", ROMA])).toBeUndefined();
    });
    expect(client.getQueryData(["viajes", ROMA])).toBeUndefined();
    expect(client.getQueryData(["cartera", KIOTO])).toBeDefined();
    expect(diskFiles()).toEqual([
      `file:///document/files/${ANA}/trips/${KIOTO}/bookings/b1/f1.pdf`,
    ]);
  });
});
