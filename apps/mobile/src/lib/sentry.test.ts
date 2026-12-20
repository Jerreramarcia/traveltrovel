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

  it("strips the query and fragment from HTTP breadcrumbs so no coordinate survives", () => {
    const url =
      "http://api.test/v1/lugares/traslado?fromLat=35.012&fromLng=135.768&toLat=35.1&toLng=135.7#x";
    const fetchCrumb: Breadcrumb = {
      category: "fetch",
      data: {
        url,
        method: "GET",
        status_code: 200,
        "http.query": "fromLat=35.012",
        "http.fragment": "x",
      },
    };
    const xhrCrumb: Breadcrumb = { category: "xhr", data: { url, method: "GET" } };
    for (const crumb of [fetchCrumb, xhrCrumb]) {
      const out = scrubBreadcrumb(crumb);
      expect(JSON.stringify(out)).not.toMatch(/35\.|135\.|fromLat/);
      expect(out.data?.["url"]).toBe("http://api.test/v1/lugares/traslado");
      expect(out.data?.["method"]).toBe("GET");
    }
  });
});
