import { Linking, Platform } from "react-native";
import { openInMaps } from "./openInMaps";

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
