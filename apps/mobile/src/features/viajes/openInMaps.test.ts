import { Linking, Platform } from "react-native";
import { openDirections, openInMaps } from "./openInMaps";

const place = { name: "Fushimi Inari", lat: 34.9671, lng: 135.7727 };

describe("openInMaps", () => {
  let openURL: jest.SpyInstance;

  beforeEach(() => {
    openURL = jest.spyOn(Linking, "openURL").mockResolvedValue(undefined);
  });
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("opens Apple Maps on iOS", async () => {
    Platform.OS = "ios";
    await openInMaps(place);
    expect(openURL).toHaveBeenCalledWith(
      "https://maps.apple.com/?ll=34.9671,135.7727&q=Fushimi%20Inari",
    );
  });

  it("opens a geo: link on Android", async () => {
    Platform.OS = "android";
    await openInMaps(place);
    expect(openURL).toHaveBeenCalledWith(
      "geo:34.9671,135.7727?q=34.9671,135.7727(Fushimi%20Inari)",
    );
  });
});

describe("openDirections", () => {
  const from = { lat: 34.9671, lng: 135.7727 };
  const to = { lat: 35.0394, lng: 135.7292 };
  let openURL: jest.SpyInstance;

  beforeEach(() => {
    openURL = jest.spyOn(Linking, "openURL").mockResolvedValue(undefined);
  });
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("opens Apple Maps in transit mode on iOS", async () => {
    Platform.OS = "ios";
    await openDirections(from, to, "transit");
    expect(openURL).toHaveBeenCalledWith(
      "maps://?saddr=34.9671,135.7727&daddr=35.0394,135.7292&dirflg=r",
    );
  });

  it("opens Google Maps in transit mode on Android and on the web", async () => {
    const google =
      "https://www.google.com/maps/dir/?api=1&origin=34.9671,135.7727&destination=35.0394,135.7292&travelmode=transit";
    for (const os of ["android", "web"] as const) {
      Platform.OS = os;
      await openDirections(from, to, "transit");
      expect(openURL).toHaveBeenLastCalledWith(google);
    }
  });
});
