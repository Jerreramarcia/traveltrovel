// Humo contra Photon real: una búsqueda e imprime cuántos resultados hay. No corre en el CI.
import { PhotonGeocoding } from "../modules/lugares/index.js";
import { API_VERSION } from "../platform/version.js";

const baseUrl = process.env["PHOTON_URL"] ?? "https://photon.komoot.io";
const geocoding = new PhotonGeocoding({
  baseUrl,
  fetch: (input, init) => fetch(input, init),
  userAgent: `TravelTrovel/${API_VERSION}`,
  timeoutMs: 4000,
});

const places = await geocoding.search("fushimi inari", { limit: 3 });
console.log(`Photon (${baseUrl}): ${String(places.length)} resultados`);
if (places.length === 0) process.exitCode = 1;
