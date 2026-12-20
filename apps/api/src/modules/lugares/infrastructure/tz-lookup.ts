import tzLookup from "@photostructure/tz-lookup";
import type { Coordinates } from "../domain/place.js";
import type { TimeZoneLookup } from "../application/ports.js";

/** Zona horaria IANA a partir de coordenadas, con datos locales (sin red). */
export class LocalTimeZoneLookup implements TimeZoneLookup {
  zoneAt(at: Coordinates): string {
    return tzLookup(at.lat, at.lng);
  }
}
