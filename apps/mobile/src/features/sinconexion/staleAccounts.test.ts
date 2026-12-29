import type { File } from "expo-file-system";
import { fileCache } from "./fileCache";
import { addAccountDataCleaner, cacheKey } from "./persistence";
import { purgeStaleAccounts, STALE_ACCOUNT_AFTER } from "./staleAccounts";
import { diskFiles, kvStore, resetDisk } from "./testing";

// Una cuenta que no es la actual y lleva más de 30 días sin entrar se borra del móvil al arrancar:
// su carpeta de ficheros, su caché guardada y lo de los limpiadores (la cola de gastos).

const ANA = "5b0f2a0e-0000-4000-8000-0000000000a1";
const LUIS = "5b0f2a0e-0000-4000-8000-0000000000b2";
const TRIP = "0190a000-0000-7000-8000-000000000001";
const DAY = 24 * 60 * 60 * 1000;
const T0 = Date.parse("2030-10-01T10:00:00Z");

const download = (target: File) => {
  target.create();
  return Promise.resolve();
};
const withData = async (profileId: string) => {
  await fileCache.get(profileId, `trips/${TRIP}/bookings/b1/f1.pdf`, download);
  await kvStore().setItem(cacheKey(profileId), "{}");
};
const hasData = async (profileId: string) =>
  diskFiles().some((file) => file.includes(`/${profileId}/`)) ||
  (await kvStore().getItem(cacheKey(profileId))) !== null;

const cleaned: [string, string][] = [];
let removeCleaner: () => void;

beforeEach(async () => {
  resetDisk();
  await kvStore().clear();
  cleaned.length = 0;
  removeCleaner = addAccountDataCleaner((profileId, reason) => {
    cleaned.push([profileId, reason]);
    return Promise.resolve();
  });
});

afterEach(() => {
  removeCleaner();
});

describe("purgeStaleAccounts", () => {
  it("la cuenta actual nunca se borra y se apunta como vista hoy", async () => {
    await withData(ANA);
    await purgeStaleAccounts(ANA, T0);
    await purgeStaleAccounts(ANA, T0 + 400 * DAY);
    expect(await hasData(ANA)).toBe(true);
    expect(cleaned).toEqual([]);
  });

  it("otra cuenta con más de 30 días sin entrar se borra entera", async () => {
    await withData(LUIS);
    await purgeStaleAccounts(LUIS, T0);
    await withData(ANA);
    await purgeStaleAccounts(ANA, T0 + 5 * DAY);
    expect(await hasData(LUIS)).toBe(true);
    await purgeStaleAccounts(ANA, T0 + STALE_ACCOUNT_AFTER + 1);
    expect(await hasData(LUIS)).toBe(false);
    expect(await hasData(ANA)).toBe(true);
    expect(cleaned).toEqual([[LUIS, "signOut"]]);
  });

  it("con 29 días todavía se conserva", async () => {
    await withData(LUIS);
    await purgeStaleAccounts(LUIS, T0);
    await purgeStaleAccounts(ANA, T0 + 29 * DAY);
    expect(await hasData(LUIS)).toBe(true);
    expect(cleaned).toEqual([]);
  });

  it("sin ninguna sesión (nadie entra) también limpia a las caducadas", async () => {
    await withData(LUIS);
    await purgeStaleAccounts(LUIS, T0);
    await purgeStaleAccounts(null, T0 + 31 * DAY);
    expect(await hasData(LUIS)).toBe(false);
  });

  it("una cuenta con datos que la app no conocía empieza a contar desde hoy", async () => {
    await withData(LUIS);
    await purgeStaleAccounts(ANA, T0);
    expect(await hasData(LUIS)).toBe(true);
    await purgeStaleAccounts(ANA, T0 + 31 * DAY);
    expect(await hasData(LUIS)).toBe(false);
  });

  it("una vez borrada, no se vuelve a borrar", async () => {
    await withData(LUIS);
    await purgeStaleAccounts(LUIS, T0);
    await purgeStaleAccounts(ANA, T0 + 31 * DAY);
    await purgeStaleAccounts(ANA, T0 + 40 * DAY);
    expect(cleaned).toEqual([[LUIS, "signOut"]]);
  });
});
