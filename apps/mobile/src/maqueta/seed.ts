import { Platform } from "react-native";
import { SESSION_KEY, TERMS_KEY } from "../lib/session";
// Import explícito del `.web`: la maqueta solo corre en web y `seedSecureStore` solo existe ahí.
// Es el mismo módulo que Metro resuelve para `./secureStore` en web, así que comparte el almacén.
import { seedSecureStore } from "../lib/secureStore.web";
import { addDays, fixtureSession, KIOTO_STOP_IDS, todayIn, TRIP_IDS, USER_ID } from "./fixtures";

/**
 * Opciones de la URL, solo en web (sin librería DOM en el tsconfig: se lee `location` desde
 * `globalThis`): `?sesion=no` (sin sesión, para ver las pantallas de acceso),
 * `?terminos=pendientes` (con la marca de términos de Google sin aceptar), `?viajes=no` (sin
 * viajes, para ver el estado vacío), `?error=servidor` (el viaje falla con un 500), `?error=red`
 * (la API no responde: sin conexión), `?ubicacion=denegada` (permiso de ubicación negado) y
 * `?red=no` (el móvil sin red: la app enseña lo guardado con el aviso de sin conexión) y
 * `?revisor=si` (la cuenta es revisora: «Revisar planes» en Perfil).
 */
export function maquetaOptions(): {
  sesion: boolean;
  terminosPendientes: boolean;
  sinViajes: boolean;
  error: "servidor" | "red" | null;
  ubicacionDenegada: boolean;
  sinRed: boolean;
  revisor: boolean;
} {
  const { location } = globalThis as { location?: { search: string } };
  const query = new URLSearchParams(Platform.OS === "web" ? (location?.search ?? "") : "");
  return {
    sesion: query.get("sesion") !== "no",
    terminosPendientes: query.get("terminos") === "pendientes",
    sinViajes: query.get("viajes") === "no",
    error: ((value) => (value === "servidor" || value === "red" ? value : null))(
      query.get("error"),
    ),
    ubicacionDenegada: query.get("ubicacion") === "denegada",
    sinRed: query.get("red") === "no",
    revisor: query.get("revisor") === "si",
  };
}

/**
 * Con `?ancho=390` la app se pinta en una columna de 390 px. Chrome headless no baja de ~500 px
 * de ventana y el comparador necesita el ancho de un móvil. Solo web.
 */
function limitWidth(): void {
  if (Platform.OS !== "web") return;
  const { location, document } = globalThis as {
    location?: { search: string };
    document?: {
      createElement(tag: string): { textContent: string };
      head: { appendChild(node: unknown): void };
    };
  };
  const width = Number(new URLSearchParams(location?.search ?? "").get("ancho"));
  if (!Number.isFinite(width) || width <= 0 || document === undefined) return;
  const style = document.createElement("style");
  style.textContent = `#root{width:${String(width)}px !important;overflow-x:hidden}`;
  document.head.appendChild(style);
}

/**
 * Fotos de ejemplo para «Elegir fotos» (`/fotos/elegir`): nueve de los dos primeros días de Kioto
 * (una es un vídeo) y tres de otras fechas, como si vinieran de la galería (en web no hay galería que abrir). Sin imagen: la app pinta el
 * degradado del hueco. `null` en cualquier otra ruta. La ruta raíz las deja elegidas.
 */
export function maquetaPickedPhotos(): {
  tripId: string;
  // Forma de `ImagePickerAsset` (sin importar el paquete: su nombre no puede salir en el bundle).
  assets: {
    uri: string;
    assetId: string;
    width: number;
    height: number;
    type?: "video";
    duration?: number;
    exif: object;
  }[];
} | null {
  const { location } = globalThis as { location?: { pathname: string } };
  const memory = location?.pathname.endsWith("/diario/nuevo") === true;
  if (Platform.OS !== "web" || (!memory && location?.pathname.endsWith("/fotos/elegir") !== true))
    return null;
  const start = addDays(todayIn("Asia/Tokyo"), -1);
  // «Añadir recuerdo» (boceto AnadirRecuerdo): una foto junto a Gion el primer día a las 16:02.
  if (memory) {
    return {
      tripId: TRIP_IDS.kioto,
      assets: [
        {
          uri: "",
          assetId: "maqueta-recuerdo",
          width: 4032,
          height: 3024,
          exif: {
            DateTimeOriginal: `${start.replaceAll("-", ":")} 16:02:00`,
            GPSLatitude: 35.0038,
            GPSLatitudeRef: "N",
            GPSLongitude: 135.7757,
            GPSLongitudeRef: "E",
          },
        },
      ],
    };
  }
  const exifDate = (day: number, hour: number) =>
    `${addDays(start, day - 1).replaceAll("-", ":")} ${String(hour).padStart(2, "0")}:00:00`;
  return {
    tripId: TRIP_IDS.kioto,
    assets: [1, 1, 1, 1, 1, 2, 2, 2, 2, 9, 9, 9].map((day, index) => ({
      uri: "",
      assetId: `maqueta-${String(index)}`,
      width: 4032,
      height: 3024,
      ...(index === 2 ? { type: "video" as const, duration: 18_000 } : {}),
      exif: { DateTimeOriginal: exifDate(day, 9 + index) },
    })),
  };
}

/**
 * La cola de subidas de ejemplo para su hoja (`/subidas`, boceto ColaSubidas): dos falladas, una
 * subiendo, una en cola y ocho hechas, esperando 45 s por el límite (así no se envía nada). `null`
 * en cualquier otra ruta.
 */
export function maquetaUploads() {
  const { location } = globalThis as { location?: { pathname: string } };
  if (Platform.OS !== "web" || location?.pathname.endsWith("/subidas") !== true) return null;
  const [fushimi, kinkakuji, nishiki, kiyomizu, gion] = KIOTO_STOP_IDS;
  const entry = (
    n: number,
    stopId: string,
    status: "queued" | "uploading" | "done" | "failed",
    extra: { progress?: number; error?: string } = {},
    video = false,
  ) => {
    const id = `maqueta-subida-${String(n)}`;
    const place = { tripId: TRIP_IDS.kioto, dayNumber: 2, stopId, memoryId: null };
    const size = { width: 4032, height: 3024 };
    return {
      id,
      target: video
        ? {
            ...place,
            ...size,
            kind: "tripVideo" as const,
            videoId: id,
            durationSeconds: 12,
            posterUri: "",
          }
        : { ...place, ...size, kind: "tripPhoto" as const, photoId: id, takenAt: null },
      fileUri: null,
      thumbUri: null,
      status,
      progress: 0,
      failures: 0,
      queuedAt: new Date().toISOString(),
      ...extra,
    };
  };
  return {
    profileId: USER_ID,
    state: {
      waitUntil: Date.now() + 45_000,
      entries: [
        entry(1, fushimi, "failed", { error: "La foto pesa demasiado" }),
        entry(2, kinkakuji, "failed", { error: "No se pudo subir" }),
        entry(3, nishiki, "uploading", { progress: 0.64 }),
        entry(4, kiyomizu, "queued", {}, true),
        entry(5, fushimi, "done", { progress: 1 }),
        entry(6, gion, "done", { progress: 1 }),
        ...[7, 8, 9, 10, 11, 12].map((n) => entry(n, gion, "done", { progress: 1 })),
      ],
    },
  };
}

/**
 * Precarga la sesión de ejemplo (salvo con `?sesion=no`). Sin la marca de «términos pendientes»,
 * los términos cuentan como aceptados.
 */
export function seedMaqueta(): void {
  limitWidth();
  const options = maquetaOptions();
  if (!options.sesion) return;
  seedSecureStore({
    [SESSION_KEY]: JSON.stringify(fixtureSession()),
    ...(options.terminosPendientes ? { [TERMS_KEY]: "1" } : {}),
  });
}
