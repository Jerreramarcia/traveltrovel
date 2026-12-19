import type { Breadcrumb, ErrorEvent } from "@sentry/react-native";
import { scrubBreadcrumb, scrubEvent } from "./sentry-scrub";

describe("sentry scrubbing", () => {
  it("removes Authorization and X-Refresh-Token from event requests", () => {
    const event = {
      type: undefined,
      request: {
        url: "http://api.test/v1/identidad/cuentas",
        headers: { Authorization: "Bearer secret", "x-refresh-token": "r", Accept: "*/*" },
      },
    } as ErrorEvent;
    const out = scrubEvent(event);
    expect(out.request?.headers).toEqual({ Accept: "*/*" });
    expect(JSON.stringify(out)).not.toMatch(/secret|"r"/);
  });

  it("removes sensitive headers from breadcrumbs", () => {
    const crumb: Breadcrumb = {
      category: "xhr",
      data: { url: "http://api.test", request_headers: { authorization: "Bearer secret", a: "b" } },
    };
    expect(JSON.stringify(scrubBreadcrumb(crumb))).not.toMatch(/secret/);
  });
});
