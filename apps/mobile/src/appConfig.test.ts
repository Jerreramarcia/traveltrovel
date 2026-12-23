import config from "../app.config";

// Configuración nativa que revisa la tienda: textos de permisos y copias de seguridad.

const pickerOptions = () => {
  const plugin = config.plugins?.find(
    (entry) => Array.isArray(entry) && entry[0] === "expo-image-picker",
  ) as [string, { photosPermission: string; cameraPermission: string }] | undefined;
  if (plugin === undefined) throw new Error("falta expo-image-picker");
  return plugin[1];
};

describe("app.config", () => {
  it("the photo library permission covers receipts, booking files and the trip photos (App Review 5.1.1)", () => {
    const text = pickerOptions().photosPermission;
    expect(text).toMatch(/tickets/);
    expect(text).toMatch(/reservas/);
    expect(text).toMatch(/fotos de tus viajes/);
  });

  it("Android never backs up the app data to Google (private bookings and files)", () => {
    expect(config.android?.allowBackup).toBe(false);
  });
});
