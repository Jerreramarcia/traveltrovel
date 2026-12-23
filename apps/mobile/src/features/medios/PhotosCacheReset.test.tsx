import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render } from "@testing-library/react-native";
import "../../lib/i18n";
import { sessionStore } from "../../lib/session";
import { installFakeApi, sessionFixture } from "../../lib/testing";
import { SessionProvider } from "../identidad";
import { peekPickedPhotos, setPickedPhotos } from "./pickedPhotos";
import { PhotosCacheReset } from "./PhotosCacheReset";

jest.mock("../../lib/api");
jest.mock("expo-secure-store", () =>
  jest
    .requireActual<typeof import("../../lib/secureStoreMock")>("../../lib/secureStoreMock")
    .secureStoreMock(),
);

const userA = sessionFixture({
  user: { id: "0190a000-0000-7000-8000-0000000000a1", emailVerified: true },
});
const userB = sessionFixture({
  accessToken: "access-2",
  user: { id: "0190a000-0000-7000-8000-0000000000b2", emailVerified: true },
});

async function mount() {
  installFakeApi({});
  await sessionStore.clear();
  await sessionStore.save(userA);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(["fotos", "trip-1"], { pages: [{ photos: [{ id: "p" }] }] });
  setPickedPhotos("trip-1", [
    { uri: "file:///a.jpg", width: 1, height: 1, exif: { GPSLatitude: 35 } },
  ]);
  await render(
    <QueryClientProvider client={client}>
      <SessionProvider>
        <PhotosCacheReset />
      </SessionProvider>
    </QueryClientProvider>,
  );
  return client;
}

describe("PhotosCacheReset", () => {
  it("forgets the album and the photos being chosen when the session closes", async () => {
    const client = await mount();
    expect(client.getQueryData(["fotos", "trip-1"])).toBeDefined();
    await act(async () => {
      await sessionStore.clear();
    });
    expect(client.getQueryData(["fotos", "trip-1"])).toBeUndefined();
    expect(peekPickedPhotos("trip-1")).toEqual([]);
  });

  it("forgets them when another account signs in", async () => {
    const client = await mount();
    await act(async () => {
      await sessionStore.save(userB);
    });
    expect(client.getQueryData(["fotos", "trip-1"])).toBeUndefined();
    expect(peekPickedPhotos("trip-1")).toEqual([]);
  });
});
