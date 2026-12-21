// Web (solo desarrollo y maqueta): sin aviso de permiso del navegador; posición fija en Kioto,
// la misma que `useDeviceLocation.web.ts`.
export function requestDeviceLocation(): Promise<{ lat: number; lng: number } | null> {
  return Promise.resolve({ lat: 35.0116, lng: 135.7681 });
}
