import { QueryClient } from "@tanstack/react-query";
import { isOfflineTrip, type OfflineTrip, prefetchOfflineTrips } from "./prefetch";

const NOW = new Date("2030-10-14T12:00:00Z");
const trip = (id: string, overrides: Partial<OfflineTrip> = {}): OfflineTrip => ({
  id,
  archived: false,
  startDate: "2030-10-13",
  endDate: "2030-10-17",
  timeZone: "UTC",
  ...overrides,
});

describe("isOfflineTrip", () => {
  it("guarda los viajes en curso y los que empiezan en 30 días o menos", () => {
    expect(isOfflineTrip(trip("en-curso"), NOW)).toBe(true);
    expect(isOfflineTrip(trip("acaba-hoy", { endDate: "2030-10-14" }), NOW)).toBe(true);
    expect(
      isOfflineTrip(trip("en-30", { startDate: "2030-11-13", endDate: "2030-11-20" }), NOW),
    ).toBe(true);
  });

  it("no guarda un viaje archivado, uno que acabó ayer ni uno que empieza en 31 días", () => {
    expect(isOfflineTrip(trip("archivado", { archived: true }), NOW)).toBe(false);
    expect(
      isOfflineTrip(trip("ayer", { startDate: "2030-10-10", endDate: "2030-10-13" }), NOW),
    ).toBe(false);
    expect(
      isOfflineTrip(trip("en-31", { startDate: "2030-11-14", endDate: "2030-11-20" }), NOW),
    ).toBe(false);
  });

  it("cuenta «hoy» en la zona del viaje", () => {
    // En Tokio ya es el 15: un viaje que acabó el 14 ya no se guarda.
    const late = new Date("2030-10-14T20:00:00Z");
    expect(
      isOfflineTrip(trip("tokio", { endDate: "2030-10-14", timeZone: "Asia/Tokyo" }), late),
    ).toBe(false);
    expect(isOfflineTrip(trip("utc", { endDate: "2030-10-14" }), late)).toBe(true);
  });
});

describe("prefetchOfflineTrips", () => {
  it("baja cada parte de los viajes que tocan, con la cuenta y el wifi, y sigue si una falla", async () => {
    const client = new QueryClient();
    const seen: string[] = [];
    const failing = jest.fn(() => Promise.reject(new Error("sin permiso")));
    const recording = jest.fn((_client: QueryClient, tripId: string, context: object) => {
      seen.push(`${tripId} ${JSON.stringify(context)}`);
      return Promise.resolve();
    });
    await prefetchOfflineTrips(client, {
      wifi: false,
      profileId: "ana",
      now: NOW,
      sources: {
        trips: () =>
          Promise.resolve([trip("kioto"), trip("viejo", { archived: true }), trip("roma")]),
        perTrip: [failing, recording],
      },
    });
    expect(failing).toHaveBeenCalledTimes(2);
    expect(seen).toEqual([
      'kioto {"profileId":"ana","wifi":false}',
      'roma {"profileId":"ana","wifi":false}',
    ]);
  });

  it("si no llega la lista no baja nada y no lanza", async () => {
    const perTrip = jest.fn(() => Promise.resolve());
    await prefetchOfflineTrips(new QueryClient(), {
      wifi: true,
      profileId: "ana",
      sources: { trips: () => Promise.reject(new Error("sin red")), perTrip: [perTrip] },
    });
    expect(perTrip).not.toHaveBeenCalled();
  });

  it("deja de bajar si cambia la cuenta o se corta la red", async () => {
    let active = true;
    const perTrip = jest.fn(() => {
      active = false;
      return Promise.resolve();
    });
    await prefetchOfflineTrips(new QueryClient(), {
      wifi: true,
      profileId: "ana",
      now: NOW,
      isActive: () => active,
      sources: { trips: () => Promise.resolve([trip("kioto"), trip("roma")]), perTrip: [perTrip] },
    });
    expect(perTrip).toHaveBeenCalledTimes(1);
  });

  it("baja también lo de la cuenta (los planes guardados), con la cuenta y el wifi, aunque no lleguen los viajes", async () => {
    const forAccount = jest.fn<Promise<void>, [QueryClient, object]>(() => Promise.resolve());
    const failing = jest.fn(() => Promise.reject(new Error("sin permiso")));
    await prefetchOfflineTrips(new QueryClient(), {
      wifi: true,
      profileId: "ana",
      sources: {
        trips: () => Promise.reject(new Error("sin red")),
        perTrip: [],
        account: [failing, forAccount],
      },
    });
    expect(failing).toHaveBeenCalledTimes(1);
    expect(forAccount).toHaveBeenCalledWith(expect.anything(), {
      profileId: "ana",
      wifi: true,
      isActive: expect.any(Function) as unknown,
    });
  });

  it("baja lo de los viajes antes que lo de la cuenta, que no los retrasa", async () => {
    const order: string[] = [];
    await prefetchOfflineTrips(new QueryClient(), {
      wifi: true,
      profileId: "ana",
      now: NOW,
      sources: {
        trips: () => Promise.resolve([trip("kioto")]),
        perTrip: [
          () => {
            order.push("viaje");
            return Promise.resolve();
          },
        ],
        account: [
          () => {
            order.push("cuenta");
            return Promise.resolve();
          },
        ],
      },
    });
    expect(order).toEqual(["viaje", "cuenta"]);
  });

  it("no baja lo de la cuenta si la cuenta cambió mientras bajaban los viajes", async () => {
    let active = true;
    const forAccount = jest.fn(() => Promise.resolve());
    await prefetchOfflineTrips(new QueryClient(), {
      wifi: true,
      profileId: "ana",
      now: NOW,
      isActive: () => active,
      sources: {
        trips: () => Promise.resolve([trip("kioto")]),
        perTrip: [
          () => {
            active = false;
            return Promise.resolve();
          },
        ],
        account: [forAccount],
      },
    });
    expect(forAccount).not.toHaveBeenCalled();
  });

  it("no baja lo de la cuenta si ya no está activa", async () => {
    const forAccount = jest.fn(() => Promise.resolve());
    await prefetchOfflineTrips(new QueryClient(), {
      wifi: true,
      profileId: "ana",
      isActive: () => false,
      sources: { trips: () => Promise.resolve([]), perTrip: [], account: [forAccount] },
    });
    expect(forAccount).not.toHaveBeenCalled();
  });
});
