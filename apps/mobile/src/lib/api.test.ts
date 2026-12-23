import { createAuthedClient, revokeSession, UPLOAD_TIMEOUT_MS } from "./api";
import { lastSignOutReason, sessionStore, subscribeSession, type StoredSession } from "./session";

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

const BASE = "http://api.test";
const sessionOf = (n: number): StoredSession => ({
  accessToken: `access-${String(n)}`,
  accessTokenExpiresAt: "2030-01-01T00:00:00.000Z",
  refreshToken: `refresh-${String(n)}`,
  user: { id: "5b0f2a0e-0000-4000-8000-000000000001", emailVerified: true },
  isNewUser: false,
});

type Call = { path: string; method: string; auth: string | null; refresh: string | null };
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

/** Falso servidor: `handler` decide la respuesta; todas las llamadas quedan en `calls`. */
function fakeServer(handler: (call: Call, request: Request) => Response | Promise<Response>) {
  const calls: Call[] = [];
  const fetchFn = async (request: Request) => {
    const call: Call = {
      path: new URL(request.url).pathname,
      method: request.method,
      auth: request.headers.get("authorization"),
      refresh: request.headers.get("x-refresh-token"),
    };
    calls.push(call);
    return await handler(call, request);
  };
  return { calls, fetchFn };
}

const accounts = { methods: ["password"] };

beforeEach(async () => {
  await sessionStore.clear();
});

describe("authenticated client", () => {
  it("adds the Bearer token of the stored session", async () => {
    await sessionStore.save(sessionOf(1));
    const server = fakeServer(() => json(200, accounts));
    const client = createAuthedClient(BASE, { fetch: server.fetchFn });
    await client.GET("/v1/identidad/cuentas");
    expect(server.calls[0]?.auth).toBe("Bearer access-1");
  });

  it("renews once on 401 and retries the original request with the new token", async () => {
    await sessionStore.save(sessionOf(1));
    const server = fakeServer((call) => {
      if (call.path === "/v1/identidad/renovar") return json(200, sessionOf(2));
      return call.auth === "Bearer access-2"
        ? json(200, accounts)
        : json(401, { error: { code: "UNAUTHENTICATED", message: "x" } });
    });
    const client = createAuthedClient(BASE, { fetch: server.fetchFn });
    const { data } = await client.GET("/v1/identidad/cuentas");
    expect(data).toEqual(accounts);
    expect(server.calls.filter((c) => c.path === "/v1/identidad/renovar")).toHaveLength(1);
    expect(server.calls.map((c) => c.path)).toEqual([
      "/v1/identidad/cuentas",
      "/v1/identidad/renovar",
      "/v1/identidad/cuentas",
    ]);
    expect(await sessionStore.load()).toEqual(sessionOf(2));
  });

  it("retries a request with a body intact", async () => {
    await sessionStore.save(sessionOf(1));
    const bodies: unknown[] = [];
    const server = fakeServer(async (call, request) => {
      if (call.path === "/v1/identidad/renovar") return json(200, sessionOf(2));
      bodies.push(await request.json());
      return call.auth === "Bearer access-2" ? json(200, sessionOf(3)) : json(401, {});
    });
    const client = createAuthedClient(BASE, { fetch: server.fetchFn });
    await client.POST("/v1/identidad/cambiar-clave", {
      params: { header: { "x-refresh-token": "refresh-1" } },
      body: { currentPassword: "abc12345", newPassword: "xyz98765" },
    });
    expect(bodies).toHaveLength(2);
    expect(bodies[1]).toEqual(bodies[0]);
  });

  it("shares a single renewal between simultaneous 401s", async () => {
    await sessionStore.save(sessionOf(1));
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const server = fakeServer(async (call) => {
      if (call.path === "/v1/identidad/renovar") {
        await gate;
        return json(200, sessionOf(2));
      }
      return call.auth === "Bearer access-2" ? json(200, accounts) : json(401, {});
    });
    const client = createAuthedClient(BASE, { fetch: server.fetchFn });
    const both = Promise.all([
      client.GET("/v1/identidad/cuentas"),
      client.GET("/v1/identidad/cuentas"),
    ]);
    await new Promise<void>((r) => setTimeout(r, 20));
    release();
    const [a, b] = await both;
    expect(a.data).toEqual(accounts);
    expect(b.data).toEqual(accounts);
    expect(server.calls.filter((c) => c.path === "/v1/identidad/renovar")).toHaveLength(1);
  });

  it("signs out and wipes storage when the renewal answers 401 (also a deleted account)", async () => {
    await sessionStore.save(sessionOf(1));
    const events: (StoredSession | null)[] = [];
    const unsubscribe = subscribeSession((s) => events.push(s));
    const server = fakeServer(() =>
      json(401, { error: { code: "UNAUTHENTICATED", message: "x" } }),
    );
    const client = createAuthedClient(BASE, { fetch: server.fetchFn });
    const { response } = await client.GET("/v1/identidad/cuentas");
    unsubscribe();
    expect(response.status).toBe(401);
    expect(await sessionStore.load()).toBeNull();
    expect(events).toEqual([null]);
    // Caducó, no la cerró la persona: lo guardado en el móvil se conserva.
    expect(lastSignOutReason()).toBe("expired");
    expect(server.calls.filter((c) => c.path === "/v1/identidad/renovar")).toHaveLength(1);
  });

  it("does not loop when the retry is still 401: one renewal only", async () => {
    await sessionStore.save(sessionOf(1));
    const server = fakeServer((call) =>
      call.path === "/v1/identidad/renovar" ? json(200, sessionOf(2)) : json(401, {}),
    );
    const client = createAuthedClient(BASE, { fetch: server.fetchFn });
    const { response } = await client.GET("/v1/identidad/cuentas");
    expect(response.status).toBe(401);
    expect(server.calls).toHaveLength(3);
  });

  it.each([429, 503, 500])("does not renew on %i", async (status) => {
    await sessionStore.save(sessionOf(1));
    const server = fakeServer(() => json(status, {}));
    const client = createAuthedClient(BASE, { fetch: server.fetchFn });
    await client.GET("/v1/identidad/cuentas");
    expect(server.calls).toHaveLength(1);
    expect(await sessionStore.load()).toEqual(sessionOf(1));
  });

  it("keeps the session when the renewal fails for a transient reason", async () => {
    await sessionStore.save(sessionOf(1));
    const server = fakeServer((call) =>
      call.path === "/v1/identidad/renovar" ? json(503, {}) : json(401, {}),
    );
    const client = createAuthedClient(BASE, { fetch: server.fetchFn });
    const { response } = await client.GET("/v1/identidad/cuentas");
    expect(response.status).toBe(401);
    expect(await sessionStore.load()).toEqual(sessionOf(1));
  });

  it("never renews for a 401 INVALID_CREDENTIALS (wrong current password)", async () => {
    await sessionStore.save(sessionOf(1));
    const server = fakeServer(() =>
      json(401, { error: { code: "INVALID_CREDENTIALS", message: "x" } }),
    );
    const client = createAuthedClient(BASE, { fetch: server.fetchFn });
    await client.POST("/v1/identidad/cambiar-clave", {
      params: { header: { "x-refresh-token": "refresh-1" } },
      body: { currentPassword: "wrong1234", newPassword: "xyz98765" },
    });
    expect(server.calls).toHaveLength(1);
    expect(await sessionStore.load()).toEqual(sessionOf(1));
  });

  it("does not renew requests that carry no Bearer (no session)", async () => {
    const server = fakeServer(() =>
      json(401, { error: { code: "INVALID_CREDENTIALS", message: "x" } }),
    );
    const client = createAuthedClient(BASE, { fetch: server.fetchFn });
    await client.POST("/v1/identidad/entrar", { body: { email: "a@b.co", password: "x" } });
    expect(server.calls).toHaveLength(1);
    expect(server.calls[0]?.auth).toBeNull();
  });

  it("the renewal call itself is never intercepted", async () => {
    await sessionStore.save(sessionOf(1));
    const server = fakeServer(() => json(401, {}));
    const client = createAuthedClient(BASE, { fetch: server.fetchFn });
    await client.POST("/v1/identidad/renovar", { body: { refreshToken: "refresh-1" } });
    expect(server.calls).toHaveLength(1);
  });
});

describe("uploads client", () => {
  const never = () => new Promise<Response>(() => undefined);

  it("cuts ordinary requests at 10 s but gives multipart uploads 120 s", async () => {
    jest.useFakeTimers();
    try {
      await sessionStore.save(sessionOf(1));
      const client = createAuthedClient(BASE, { fetch: never });
      const ordinary = client.GET("/v1/identidad/cuentas").catch((e: unknown) => e);
      const upload = client.uploads
        .GET("/v1/identidad/cuentas")
        .then(() => "resolved")
        .catch((e: unknown) => e);
      let uploadSettled = false;
      void upload.then(() => {
        uploadSettled = true;
      });
      await jest.advanceTimersByTimeAsync(10_000);
      expect((await ordinary) as Error).toMatchObject({ name: "TimeoutError" });
      await jest.advanceTimersByTimeAsync(UPLOAD_TIMEOUT_MS - 10_001);
      expect(uploadSettled).toBe(false);
      await jest.advanceTimersByTimeAsync(1);
      expect((await upload) as Error).toMatchObject({ name: "TimeoutError" });
      expect(UPLOAD_TIMEOUT_MS).toBe(120_000);
    } finally {
      jest.useRealTimers();
    }
  });

  it("shares the session and its single renewal with the ordinary client", async () => {
    await sessionStore.save(sessionOf(1));
    const server = fakeServer((call) =>
      call.path === "/v1/identidad/renovar"
        ? json(200, sessionOf(2))
        : call.auth === "Bearer access-2"
          ? json(200, accounts)
          : json(401, {}),
    );
    const client = createAuthedClient(BASE, { fetch: server.fetchFn });
    const [a, b] = await Promise.all([
      client.GET("/v1/identidad/cuentas"),
      client.uploads.GET("/v1/identidad/cuentas"),
    ]);
    expect(a.data).toEqual(accounts);
    expect(b.data).toEqual(accounts);
    expect(server.calls.filter((c) => c.path === "/v1/identidad/renovar")).toHaveLength(1);
  });
});

describe("changePassword", () => {
  it("sends X-Refresh-Token and replaces the stored session with the new one", async () => {
    await sessionStore.save(sessionOf(1));
    const server = fakeServer(() => json(200, sessionOf(2)));
    const client = createAuthedClient(BASE, { fetch: server.fetchFn });
    const result = await client.changePassword({
      currentPassword: "abc12345",
      newPassword: "xyz98765",
    });
    expect(result.ok).toBe(true);
    expect(server.calls[0]).toMatchObject({ auth: "Bearer access-1", refresh: "refresh-1" });
    expect(await sessionStore.load()).toEqual(sessionOf(2));
  });

  it("keeps the stored session when the change fails", async () => {
    await sessionStore.save(sessionOf(1));
    const server = fakeServer(() => json(400, { error: { code: "WEAK_PASSWORD", message: "x" } }));
    const client = createAuthedClient(BASE, { fetch: server.fetchFn });
    const result = await client.changePassword({ currentPassword: "abc12345", newPassword: "x" });
    expect(result).toEqual({ ok: false, status: 400, code: "WEAK_PASSWORD" });
    expect(await sessionStore.load()).toEqual(sessionOf(1));
  });
});

describe("changePassword without network", () => {
  it("resolves to status 0 instead of throwing, and keeps the session", async () => {
    await sessionStore.save(sessionOf(1));
    const client = createAuthedClient(BASE, {
      fetch: () => Promise.reject(new TypeError("Network request failed")),
    });
    const result = await client.changePassword({
      currentPassword: "abc12345",
      newPassword: "xyz98765",
    });
    expect(result).toEqual({ ok: false, status: 0 });
    expect(await sessionStore.load()).toEqual(sessionOf(1));
  });
});

describe("revokeSession", () => {
  it("calls salir with only the refresh token (no Bearer), without renewing", async () => {
    const server = fakeServer(() => new Response(null, { status: 401 }));
    await revokeSession(BASE, sessionOf(1), { fetch: server.fetchFn });
    expect(server.calls).toEqual([
      {
        path: "/v1/identidad/salir",
        method: "POST",
        auth: null,
        refresh: "refresh-1",
      },
    ]);
  });

  it("does nothing when there is no refresh token", async () => {
    const server = fakeServer(() => new Response(null, { status: 204 }));
    await revokeSession(BASE, { ...sessionOf(1), refreshToken: "" }, { fetch: server.fetchFn });
    expect(server.calls).toEqual([]);
  });

  it("swallows network errors", async () => {
    await expect(
      revokeSession(BASE, sessionOf(1), {
        fetch: () => {
          throw new Error("offline");
        },
      }),
    ).resolves.toBeUndefined();
  });
});
