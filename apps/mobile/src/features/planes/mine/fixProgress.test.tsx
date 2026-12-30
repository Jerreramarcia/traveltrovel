import { act, waitFor } from "@testing-library/react-native";
import { kvStore } from "../../sinconexion";
import { renderApp, stopId } from "../testing";
import { draftFixture, PLAN } from "../publish/testing";
import { fixKey, fixPoints, useFixProgress } from "./fixProgress";
import { rejected } from "./testing";

jest.mock("../../../lib/api");
jest.mock("expo-secure-store", () =>
  jest
    .requireActual<typeof import("../../../lib/secureStoreMock")>("../../../lib/secureStoreMock")
    .secureStoreMock(),
);

const PROFILE = "u1";

const AT = "2026-11-03T12:00:00.000Z";

async function probe(version = 1, at = AT) {
  const seen: { current?: ReturnType<typeof useFixProgress> } = {};
  function Probe() {
    seen.current = useFixProgress(PLAN, version, at);
    return null;
  }
  await renderApp(<Probe />, { signedIn: true });
  return seen;
}

describe("useFixProgress", () => {
  beforeEach(async () => {
    await Promise.all((await kvStore.getAllKeys()).map((key) => kvStore.removeItem(key)));
  });

  it("keeps what is done per account, plan and version", async () => {
    const first = await probe();
    await act(async () => {
      first.current?.mark("a");
      first.current?.reviewed("b", true);
      await Promise.resolve();
    });
    await waitFor(() => {
      expect([...(first.current?.done ?? [])].sort()).toEqual(["a", "b"]);
    });
    const [key] = await kvStore.getAllKeys();
    expect(key).toMatch(new RegExp(`^fix\\..+\\.${PLAN}\\.1\\.v1$`));
    const again = await probe();
    await waitFor(() => {
      expect(again.current?.done.has("a")).toBe(true);
    });
    const next = await probe(2);
    expect(next.current?.done.size).toBe(0);
  });

  it("starts from scratch on the next rejection of the same version", async () => {
    const first = await probe();
    await act(async () => {
      first.current?.mark("a");
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(first.current?.done.has("a")).toBe(true);
    });
    const later = "2026-11-09T12:00:00.000Z";
    const next = await probe(1, later);
    await act(async () => {
      next.current?.mark("b");
      await Promise.resolve();
    });
    await waitFor(() => {
      expect([...(next.current?.done ?? [])]).toEqual(["b"]);
    });
  });

  it("unticks what I had reviewed", async () => {
    const seen = await probe();
    await act(async () => {
      seen.current?.reviewed("b", true);
      seen.current?.reviewed("b", false);
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(seen.current?.done.has("b")).toBe(false);
    });
  });

  it("builds the key of the brief", () => {
    expect(fixKey(PROFILE, PLAN, 3)).toBe(`fix.${PROFILE}.${PLAN}.3.v1`);
  });
});

describe("fixPoints", () => {
  const points = (reasons: NonNullable<ReturnType<typeof rejected>["rejection"]>["reasons"]) =>
    fixPoints(reasons, draftFixture(), new Set());

  it("makes one point per marked stop", () => {
    expect(points([{ reason: "missing_prices", stopIds: [stopId(1), stopId(2)] }])).toMatchObject([
      { key: `missing_prices:stop:${stopId(1)}`, target: { kind: "stop", stopId: stopId(1) } },
      { key: `missing_prices:stop:${stopId(2)}`, target: { kind: "stop", stopId: stopId(2) } },
    ]);
  });

  it("sends a photo to the album of its stop, and a general reason to the details", () => {
    expect(
      points([
        { reason: "photos_not_own", mediaIds: ["m"], media: [{ mediaId: "m", stopId: stopId(3) }] },
        { reason: "copied_content" },
      ]),
    ).toMatchObject([
      { target: { kind: "album", stopId: stopId(3) }, number: 1 },
      { key: "copied_content:all", target: { kind: "details" }, review: true },
    ]);
  });

  it("keeps a removed stop only if it was already done", () => {
    const reasons = [{ reason: "personal_data" as const, stopIds: [stopId(99)] }];
    expect(points(reasons)).toMatchObject([{ key: "personal_data:all" }]);
    expect(
      fixPoints(reasons, draftFixture(), new Set([`personal_data:stop:${stopId(99)}`])),
    ).toMatchObject([{ key: `personal_data:stop:${stopId(99)}`, target: null }]);
  });
});
