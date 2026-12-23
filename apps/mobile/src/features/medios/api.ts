import { apiBaseUrl, getApiClient } from "../../lib/api";
import { guarded } from "../../lib/apiResult";

// Llamadas del álbum de fotos de un viaje. Ninguna lanza: devuelven `ApiResult`. Nunca se registra
// lo que viaja.
//
// Los tipos y topes copian `packages/contracts/src/medios.ts` (la app no puede importar la raíz del
// paquete): cuando las rutas de fotos estén en el cliente generado (`pnpm contracts:generate` tras
// registrarlas en la API) se sustituyen por los de `paths`.

/** Topes de la API: foto grande hasta 1 MB y miniatura hasta 100 KB. */
export const PHOTO_MAX_BYTES = 1_048_576;
export const THUMB_MAX_BYTES = 102_400;
/** Fotos por página: el máximo que admite la API (un viaje tiene como mucho 1.000). */
const PAGE_LIMIT = 200;

export type Photo = {
  id: string;
  tripId: string;
  dayNumber: number | null;
  stopId: string | null;
  /** `YYYY-MM-DDTHH:mm`, hora local de la cámara, sin zona. */
  takenAt: string | null;
  width: number;
  height: number;
  /** `null` si quien la subió ya no tiene cuenta. */
  uploadedBy: { name: string } | null;
  mine: boolean;
  createdAt: string;
};
export type PhotoList = { photos: Photo[]; nextCursor: string | null };
export type PhotoPlacement = { dayNumber: number | null; stopId: string | null };

/**
 * Lo que se sube de una foto: solo estos campos y las dos imágenes recodificadas (ficheros
 * locales). Nunca coordenadas ni el fichero original.
 */
export type PhotoUploadInput = PhotoPlacement & {
  id: string;
  takenAt: string | null;
  width: number;
  height: number;
  image: string;
  thumb: string;
};

type Raw<T> = { data?: T; error?: unknown; response: Response };
type Init = {
  params: { path: Record<string, string>; query?: Record<string, string | number> };
  body?: unknown;
};
// El cliente tipado aún no conoce las rutas de fotos (ver arriba): se llaman sin sus tipos.
type UntypedClient = Record<
  "GET" | "POST" | "PATCH" | "DELETE",
  (path: string, init: Init) => Promise<Raw<unknown>>
>;

async function call<T>(method: keyof UntypedClient, path: string, init: Init): Promise<Raw<T>> {
  const client = getApiClient() as unknown as UntypedClient;
  return (await client[method](path, init)) as Raw<T>;
}

const LIST = "/v1/viajes/{tripId}/fotos";
const ONE = "/v1/viajes/{tripId}/fotos/{photoId}";

const photoParams = (tripId: string, photoId: string) => ({
  params: { path: { tripId, photoId } },
});

/** Una página del álbum (por `takenAt`, las que no tienen fecha al final). */
export const listPhotos = async (tripId: string, cursor: string | null) =>
  await guarded(
    async () =>
      await call<PhotoList>("GET", LIST, {
        params: {
          path: { tripId },
          query: { limit: PAGE_LIMIT, ...(cursor === null ? {} : { cursor }) },
        },
      }),
  );

/** El formulario de la subida. Los campos nulos no se mandan. */
export function photoForm(upload: PhotoUploadInput): FormData {
  const form = new FormData();
  form.append("id", upload.id);
  if (upload.takenAt !== null) form.append("takenAt", upload.takenAt);
  if (upload.dayNumber !== null) form.append("dayNumber", String(upload.dayNumber));
  if (upload.stopId !== null) form.append("stopId", upload.stopId);
  form.append("width", String(upload.width));
  form.append("height", String(upload.height));
  // React Native sube cada fichero desde su `uri`.
  form.append("image", {
    uri: upload.image,
    name: `${upload.id}.jpg`,
    type: "image/jpeg",
  });
  form.append("thumb", {
    uri: upload.thumb,
    name: `${upload.id}-thumb.jpg`,
    type: "image/jpeg",
  });
  return form;
}

/**
 * Sube una foto (`multipart/form-data`) con su `id` del cliente: repetirla no la duplica.
 * 413 `FILE_TOO_LARGE`, 415 `UNSUPPORTED_FILE_TYPE`, 422 `TOO_MANY_PHOTOS` o `PHOTO_HAS_METADATA`.
 */
export const uploadPhoto = async (tripId: string, upload: PhotoUploadInput) =>
  await guarded(
    async () =>
      await call<Photo>("POST", LIST, { params: { path: { tripId } }, body: photoForm(upload) }),
  );

/** Recoloca una foto (día y parada). */
export const updatePhoto = async (tripId: string, photoId: string, body: PhotoPlacement) =>
  await guarded(
    async () => await call<Photo>("PATCH", ONE, { ...photoParams(tripId, photoId), body }),
  );

export const deletePhoto = async (tripId: string, photoId: string) =>
  await guarded<undefined>(
    async () => await call<undefined>("DELETE", ONE, photoParams(tripId, photoId)),
  );

/**
 * Dirección de la foto o de su miniatura en la API. Se pide con la cabecera de la sesión (las
 * fotos nunca son públicas).
 */
export function photoUri(tripId: string, photoId: string, size: "image" | "thumb"): string {
  const path = ONE.replace("{tripId}", encodeURIComponent(tripId)).replace(
    "{photoId}",
    encodeURIComponent(photoId),
  );
  return `${apiBaseUrl()}${path}/${size === "image" ? "imagen" : "miniatura"}`;
}
