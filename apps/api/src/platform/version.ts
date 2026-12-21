/** Versión de la API; va en el `User-Agent` genérico de las peticiones salientes. */
export const API_VERSION = "0.3.0";

/**
 * `User-Agent` con el que la API se identifica ante Nominatim (su política lo exige): nombre de la
 * app y un contacto público, sin datos personales.
 */
export const GEOCODER_USER_AGENT = `TravelTrovel/${API_VERSION} (+https://github.com/Jerreramarcia/traveltrovel)`;
