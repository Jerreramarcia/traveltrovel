// Lo que la app lee del EXIF de una foto de la galería para colocarla. Solo se usa en el móvil:
// la foto se sube recodificada, sin EXIF, y las coordenadas nunca salen del teléfono.

export type Exif = Record<string, unknown> | null | undefined;
export type Coords = { lat: number; lng: number };

/**
 * `DateTimeOriginal` (`"2026:10:15 09:30:00"`) como `"2026-10-15T09:30"`: la hora local de la
 * cámara, sin zona y sin convertir. `null` si no está o no es una fecha válida.
 */
export function takenAtFromExif(exif: Exif): string | null {
  const value = exif?.["DateTimeOriginal"];
  if (typeof value !== "string") return null;
  const match = /^(\d{4}):(\d{2}):(\d{2})[ T](\d{2}):(\d{2})/.exec(value);
  if (match === null) return null;
  const [, year = "", month = "", day = "", hour = "", minute = ""] = match;
  const valid =
    Number(year) >= 1900 &&
    Number(month) >= 1 &&
    Number(month) <= 12 &&
    Number(day) >= 1 &&
    Number(day) <= 31 &&
    Number(hour) <= 23 &&
    Number(minute) <= 59;
  return valid ? `${year}-${month}-${day}T${hour}:${minute}` : null;
}

function signed(value: unknown, ref: unknown, negative: string): number | null {
  const number = typeof value === "string" ? Number(value) : value;
  if (typeof number !== "number" || !Number.isFinite(number)) return null;
  // Android da el número con signo; iOS, el valor absoluto y la referencia (N/S, E/W).
  return ref === negative && number > 0 ? -number : number;
}

/** Coordenadas del EXIF (`GPSLatitude`/`GPSLongitude` con sus referencias), o `null`. */
export function coordsFromExif(exif: Exif): Coords | null {
  if (exif === null || exif === undefined) return null;
  const lat = signed(exif["GPSLatitude"], exif["GPSLatitudeRef"], "S");
  const lng = signed(exif["GPSLongitude"], exif["GPSLongitudeRef"], "W");
  if (lat === null || lng === null || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { lat, lng };
}
