import { screen } from "@testing-library/react-native";
import "../../lib/i18n";
import { installFakeApi, reply } from "../../lib/testing";
import { InvitationNotice } from "./InvitationNotice";
import { setPendingJoin } from "./pendingJoin";
import { renderApp } from "./testing";

jest.mock("../../lib/api");
jest.mock("expo-secure-store", () =>
  jest
    .requireActual<typeof import("../../lib/secureStoreMock")>("../../lib/secureStoreMock")
    .secureStoreMock(),
);

const TOKEN = "Ab3_dE-fGh1JkLmNoPqRsT";

function serve() {
  return installFakeApi({
    [`GET /v1/invitaciones/${TOKEN}`]: () =>
      reply(200, {
        kind: "link",
        role: "traveler",
        trip: { name: "Kioto", startDate: "2030-10-14", endDate: "2030-10-17" },
        inviterFirstName: "Juanma",
        memberCount: 2,
      }),
  });
}

beforeEach(() => {
  setPendingJoin(null);
});

describe("InvitationNotice", () => {
  it("shows «Te unirás a …» for the invitation of the route", async () => {
    serve();
    await renderApp(<InvitationNotice token={TOKEN} />);
    expect(await screen.findByText("Te unirás a Kioto")).toBeTruthy();
    expect(screen.getByText(/Te invita Juanma · 14–17 oct 2030/)).toBeTruthy();
  });

  it("falls back to the pending join", async () => {
    serve();
    setPendingJoin(TOKEN);
    await renderApp(<InvitationNotice />);
    expect(await screen.findByText("Te unirás a Kioto")).toBeTruthy();
  });

  it("renders nothing without an invitation", async () => {
    const calls = serve();
    const { toJSON } = await renderApp(<InvitationNotice token="hola" />);
    expect(toJSON()).toBeNull();
    expect(calls).toHaveLength(0);
  });
});
