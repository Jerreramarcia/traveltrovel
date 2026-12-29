import { accountSignedOut } from "../sinconexion";
import "./imageCache";

const { clearDiskCache, clearMemoryCache } = jest.requireMock<{
  __mock: { clearDiskCache: jest.Mock; clearMemoryCache: jest.Mock };
}>("expo-image").__mock;

describe("caché de imágenes al cerrar sesión", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("al cerrar la sesión la persona vacía la caché de disco y la de memoria", async () => {
    await accountSignedOut("p1", "signOut");
    expect(clearDiskCache).toHaveBeenCalledTimes(1);
    expect(clearMemoryCache).toHaveBeenCalledTimes(1);
  });

  it("si la sesión caduca también se vacían: la caché no distingue cuentas", async () => {
    await accountSignedOut("p1", "expired");
    expect(clearDiskCache).toHaveBeenCalledTimes(1);
    expect(clearMemoryCache).toHaveBeenCalledTimes(1);
  });

  it("si una de las dos falla, la otra se vacía igual y el cierre no falla", async () => {
    clearDiskCache.mockRejectedValueOnce(new Error("disco"));
    await expect(accountSignedOut("p1", "signOut")).resolves.toBeUndefined();
    expect(clearMemoryCache).toHaveBeenCalledTimes(1);
  });
});
