import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react-native";
import { Text } from "react-native";
import { sessionStore } from "../../../lib/session";
import { installFakeApi, reply, sessionFixture } from "../../../lib/testing";
import { SessionProvider } from "../../identidad";
import { useIsReviewer } from "./hooks";

jest.mock("../../../lib/api");
jest.mock("expo-secure-store", () =>
  jest
    .requireActual<typeof import("../../../lib/secureStoreMock")>("../../../lib/secureStoreMock")
    .secureStoreMock(),
);

function Probe() {
  return <Text>{useIsReviewer() ? "revisa" : "no revisa"}</Text>;
}

describe("useIsReviewer", () => {
  it("pregunta una vez por sesión, aunque la pantalla se vuelva a abrir", async () => {
    await sessionStore.clear();
    await sessionStore.save(sessionFixture());
    const calls = installFakeApi({
      "GET /v1/revision/planes": () => reply(200, { plans: [] }),
    });
    const client = new QueryClient();
    const ui = () => (
      <QueryClientProvider client={client}>
        <SessionProvider>
          <Probe />
        </SessionProvider>
      </QueryClientProvider>
    );
    const first = await render(ui());
    expect(await screen.findByText("revisa")).toBeTruthy();
    await first.unmount();
    await render(ui());
    expect(await screen.findByText("revisa")).toBeTruthy();
    expect(calls).toHaveLength(1);
    client.clear();
  });
});
