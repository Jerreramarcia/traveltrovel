import { act, renderHook, waitFor } from "@testing-library/react-native";
import * as SecureStore from "expo-secure-store";
import type { ReactNode } from "react";
import { revokeSession } from "../../lib/api";
import { lastSignOutReason, sessionStore, type StoredSession } from "../../lib/session";
import { SessionProvider, useSession } from "./index";

jest.mock("../../lib/api", () => ({
  revokeSession: jest.fn(() => Promise.resolve()),
  apiBaseUrl: () => "http://api.test",
}));
jest.mock("expo-secure-store", () => {
  const data = new Map<string, string>();
  return {
    getItemAsync: jest.fn((k: string) => Promise.resolve(data.get(k) ?? null)),
    setItemAsync: jest.fn((k: string, v: string) => {
      data.set(k, v);
      return Promise.resolve();
    }),
    deleteItemAsync: jest.fn((k: string) => {
      data.delete(k);
      return Promise.resolve();
    }),
  };
});

const session: StoredSession = {
  accessToken: "a",
  accessTokenExpiresAt: "2030-01-01T00:00:00.000Z",
  refreshToken: "r",
  user: { id: "5b0f2a0e-0000-4000-8000-000000000001", emailVerified: false },
  isNewUser: true,
};
const wrapper = ({ children }: { children: ReactNode }) => (
  <SessionProvider>{children}</SessionProvider>
);

beforeEach(async () => {
  await sessionStore.clear();
  jest.clearAllMocks();
});

describe("useSession", () => {
  it("is loading while storage is read, then signedOut with nothing stored", async () => {
    let finish: (value: string | null) => void = () => undefined;
    jest.mocked(SecureStore.getItemAsync).mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const { result } = await renderHook(() => useSession(), { wrapper });
    expect(result.current.status).toBe("loading");
    await act(async () => {
      finish(null);
      await Promise.resolve();
    });
    expect(result.current.status).toBe("signedOut");
    expect(result.current.session).toBeNull();
  });

  it("starts signedIn from a stored session", async () => {
    await sessionStore.save(session);
    const { result } = await renderHook(() => useSession(), { wrapper });
    await waitFor(() => {
      expect(result.current.status).toBe("signedIn");
    });
    expect(result.current.session).toEqual(session);
  });

  it("signIn stores the session and signs in", async () => {
    const { result } = await renderHook(() => useSession(), { wrapper });
    await waitFor(() => {
      expect(result.current.status).toBe("signedOut");
    });
    await act(async () => {
      await result.current.signIn(session);
    });
    expect(result.current.status).toBe("signedIn");
    expect(await sessionStore.load()).toEqual(session);
  });

  it("signOut clears storage right away and calls salir with the old tokens, without waiting", async () => {
    await sessionStore.save(session);
    jest.mocked(revokeSession).mockReturnValue(new Promise(() => undefined));
    const { result } = await renderHook(() => useSession(), { wrapper });
    await waitFor(() => {
      expect(result.current.status).toBe("signedIn");
    });
    await act(async () => {
      await result.current.signOut();
    });
    expect(result.current.status).toBe("signedOut");
    expect(await sessionStore.load()).toBeNull();
    // Cerrada a propósito: la app borra lo guardado de la cuenta.
    expect(lastSignOutReason()).toBe("signOut");
    expect(revokeSession).toHaveBeenCalledWith("http://api.test", session);
  });

  it("goes signedOut when the client wipes the session (failed renewal)", async () => {
    await sessionStore.save(session);
    const { result } = await renderHook(() => useSession(), { wrapper });
    await waitFor(() => {
      expect(result.current.status).toBe("signedIn");
    });
    await act(async () => {
      await sessionStore.clear();
    });
    expect(result.current.status).toBe("signedOut");
  });
});
