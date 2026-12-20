import * as Sentry from "@sentry/cloudflare";
import { describe, expect, it } from "vitest";
import { scrubSentryEvent, sentryOptions, withSentryRequest } from "./sentry-error-reporter.js";

const SECRETS = ["ana@example.com", "hunter2-password", "params:"];

function dirtyEvent() {
  return {
    message: "fallo para ana@example.com",
    exception: {
      values: [
        {
          type: "DrizzleQueryError",
          value:
            'Failed query: insert into "x" values ($1) params: ana@example.com,hunter2-password',
        },
        { type: "Error", value: "causa: ana@example.com" },
      ],
    },
    request: {
      url: "https://api.test/v1/identidad/entrar",
      data: '{"email":"ana@example.com","password":"hunter2-password"}',
      cookies: { s: "x" },
      query_string: "email=ana@example.com",
      headers: { "x-refresh-token": "r-1", authorization: "Bearer t" },
    },
    user: { ip_address: "1.2.3.4" },
    extra: { email: "ana@example.com", password: "hunter2-password" },
    breadcrumbs: [{ message: "POST ana@example.com", data: { token: "t" } }],
  };
}

describe("scrubSentryEvent", () => {
  it("leaves no request body, email, params or password in the event", () => {
    const out = scrubSentryEvent(dirtyEvent());
    const json = JSON.stringify(out);
    for (const secret of SECRETS) expect(json).not.toContain(secret);
    expect(json).not.toContain("r-1");
    expect(out.request).not.toHaveProperty("data");
    expect(out.request).not.toHaveProperty("cookies");
    expect(out.request).not.toHaveProperty("query_string");
    expect(out.user).not.toHaveProperty("ip_address");
    expect(out.exception.values[0]?.type).toBe("DrizzleQueryError");
  });
});

describe("scrubSentryEvent and the person's location", () => {
  it("drops the query string from request.url and from breadcrumb URLs", () => {
    const out = scrubSentryEvent({
      request: {
        url: "https://api.test/v1/lugares/traslado?fromLat=34.9671&fromLng=135.7727&toLat=1&toLng=2",
      },
      breadcrumbs: [
        {
          category: "fetch",
          data: { url: "https://photon.test/api?q=x&lat=34.9671&lon=135.7727" },
        },
      ],
    });
    const json = JSON.stringify(out);
    expect(json).not.toMatch(/34\.9671|135\.7727|fromLat|lat=/);
    expect(out.request.url).toBe("https://api.test/v1/lugares/traslado");
    expect(out.breadcrumbs[0]?.data.url).toBe("https://photon.test/api");
  });
});

describe("sentryOptions", () => {
  it("turns off bodies, headers, cookies, IP and query params, and scrubs in beforeSend", () => {
    const options = sentryOptions("https://k@o.ingest.sentry.io/1", "production");
    expect(options.dataCollection).toEqual({
      httpBodies: [],
      httpHeaders: false,
      userInfo: false,
      cookies: false,
      urlQueryParams: false,
      databaseQueryData: false,
    });
    const out = options.beforeSend(dirtyEvent());
    for (const secret of SECRETS) expect(JSON.stringify(out)).not.toContain(secret);
  });
});

describe("withSentryRequest (end to end with a fake transport)", () => {
  it("sends a captured error without email, params, password or request body", async () => {
    const sent: string[] = [];
    const request = new Request("https://api.test/v1/identidad/entrar?email=ana@example.com", {
      method: "POST",
      headers: { "content-type": "application/json", "x-refresh-token": "r-1" },
      body: JSON.stringify({ email: "ana@example.com", password: "hunter2-password" }),
    });
    const waits: Promise<unknown>[] = [];
    const context = {
      waitUntil: (p: Promise<unknown>) => waits.push(p),
      passThroughOnException: () => undefined,
    } as unknown as ExecutionContext;
    const options = sentryOptions("https://k@o.ingest.sentry.io/1", "production");
    // Mismo cableado que `withSentryRequest`, con transporte falso.
    const { wrapRequestHandler } = await import("@sentry/cloudflare/request");
    await wrapRequestHandler(
      {
        options: {
          ...options,
          transport: () => ({
            send: (envelope: unknown) => {
              sent.push(JSON.stringify(envelope));
              return Promise.resolve({ statusCode: 200 });
            },
            flush: () => Promise.resolve(true),
          }),
        },
        request,
        context,
      },
      async () => {
        await request.clone().text();
        Sentry.captureException(
          new Error("Failed query: select 1 params: ana@example.com,hunter2-password"),
        );
        return new Response(null, { status: 500 });
      },
    );
    await Promise.all(waits);
    await Sentry.flush(2000);
    expect(sent.length).toBeGreaterThan(0);
    const all = sent.join("\n");
    for (const secret of SECRETS) expect(all).not.toContain(secret);
    expect(all).not.toContain("r-1");
    expect(typeof withSentryRequest).toBe("function");
  });
});
