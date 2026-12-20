// Humo contra Nominatim real: UNA búsqueda e imprime cuántos resultados hay. No corre en el CI.
// Política de uso de Nominatim: no lo lances en bucle ni desde automatismos.
import { NominatimGeocoding } from "../modules/lugares/index.js";
import { GEOCODER_USER_AGENT } from "../platform/version.js";

const baseUrl = process.env["GEOCODER_URL"] ?? "https://nominatim.openstreetmap.org";
const geocoding = new NominatimGeocoding({
  baseUrl,
  fetch: (input, init) => fetch(input, init),
  userAgent: GEOCODER_USER_AGENT,
  timeoutMs: 8000,
  gate: { tryAcquire: () => Promise.resolve(true) },
});

const places = await geocoding.search("fushimi inari", { limit: 3 });
console.log(`Nominatim (${baseUrl}): ${String(places.length)} resultados`);
if (places.length === 0) process.exitCode = 1;
