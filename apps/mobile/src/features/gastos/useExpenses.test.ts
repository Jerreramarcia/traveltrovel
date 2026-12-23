import { deviceTimeZone } from "./useExpenses";

afterEach(() => jest.restoreAllMocks());

const withZone = (timeZone: string | undefined) => {
  jest.spyOn(Intl, "DateTimeFormat").mockImplementation(
    () =>
      ({
        resolvedOptions: () => ({ timeZone }),
      }) as unknown as Intl.DateTimeFormat,
  );
};

describe("deviceTimeZone", () => {
  it("returns the IANA zone of the device", () => {
    withZone("Asia/Tokyo");
    expect(deviceTimeZone()).toBe("Asia/Tokyo");
  });

  it("falls back to UTC when the zone is empty or missing", () => {
    withZone("");
    expect(deviceTimeZone()).toBe("UTC");
    withZone(undefined);
    expect(deviceTimeZone()).toBe("UTC");
  });
});
