import { guarded } from "./apiResult";

const failing = (headers?: Record<string, string>) => () =>
  Promise.resolve({
    error: { error: { code: "RATE_LIMITED" } },
    response: new Response(null, { status: 429, ...(headers === undefined ? {} : { headers }) }),
  });

describe("guarded", () => {
  it("keeps Retry-After in seconds when the response has it", async () => {
    expect(await guarded(failing({ "Retry-After": "12" }))).toEqual({
      ok: false,
      status: 429,
      code: "RATE_LIMITED",
      retryAfter: 12,
    });
  });

  it("leaves it out when it is missing or not a number", async () => {
    expect(await guarded(failing())).toEqual({ ok: false, status: 429, code: "RATE_LIMITED" });
    expect(await guarded(failing({ "Retry-After": "mañana" }))).toEqual({
      ok: false,
      status: 429,
      code: "RATE_LIMITED",
    });
  });
});
