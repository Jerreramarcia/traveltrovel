import * as SecureStore from "expo-secure-store";
import { sessionStore, subscribeSession, type StoredSession } from "./session";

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
  accessToken: "access-1",
  accessTokenExpiresAt: "2030-01-01T00:00:00.000Z",
  refreshToken: "refresh-1",
  user: { id: "5b0f2a0e-0000-4000-8000-000000000001", emailVerified: true },
  isNewUser: false,
};

beforeEach(async () => {
  await sessionStore.clear();
  jest.clearAllMocks();
});

describe("sessionStore", () => {
  it("returns null when nothing is stored", async () => {
    expect(await sessionStore.load()).toBeNull();
  });

  it("saves and loads under the key session.v1", async () => {
    await sessionStore.save(session);
    expect(SecureStore.setItemAsync).toHaveBeenCalledWith("session.v1", expect.any(String));
    expect(await sessionStore.load()).toEqual(session);
  });

  it("clear removes the session", async () => {
    await sessionStore.save(session);
    await sessionStore.clear();
    expect(await sessionStore.load()).toBeNull();
  });

  it("treats corrupt or malformed storage as no session and wipes it", async () => {
    await SecureStore.setItemAsync("session.v1", "{not json");
    expect(await sessionStore.load()).toBeNull();
    await SecureStore.setItemAsync("session.v1", JSON.stringify({ accessToken: 1 }));
    expect(await sessionStore.load()).toBeNull();
    expect(SecureStore.deleteItemAsync).toHaveBeenCalledWith("session.v1");
  });

  it("notifies subscribers on save and clear, until unsubscribed", async () => {
    const listener = jest.fn();
    const unsubscribe = subscribeSession(listener);
    await sessionStore.save(session);
    await sessionStore.clear();
    expect(listener.mock.calls).toEqual([[session], [null]]);
    unsubscribe();
    await sessionStore.save(session);
    expect(listener).toHaveBeenCalledTimes(2);
  });
});
