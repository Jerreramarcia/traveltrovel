import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react-native";
import { Text } from "react-native";
import { sessionStore } from "../../../lib/session";
import { apiError, installFakeApi, reply, sessionFixture } from "../../../lib/testing";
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

/** Pinta la sonda con la sesión guardada; `remount` la vuelve a abrir con la misma caché. */
async function probe(queue: () => Response) {
  await sessionStore.clear();
  await sessionStore.save(sessionFixture());
  const calls = installFakeApi({ "GET /v1/revision/planes": queue });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const ui = () => (
    <QueryClientProvider client={client}>
      <SessionProvider>
        <Probe />
      </SessionProvider>
    </QueryClientProvider>
  );
  let view = await render(ui());
  const remount = async () => {
    await view.unmount();
    view = await render(ui());
  };
  const answered = async () => {
    await waitFor(() => {
      expect(client.isFetching()).toBe(0);
      // La de «guest», de antes de cargar la sesión, se queda pendiente: se mira la de la cuenta.
      const state = client.getQueryState(["revisor", sessionFixture().user.id]);
      expect(state?.status).toMatch(/success|error/);
    });
  };
  return { calls, client, remount, answered };
}

describe("useIsReviewer", () => {
  it("pregunta una vez por sesión, aunque la pantalla se vuelva a abrir", async () => {
    const { calls, client, remount } = await probe(() => reply(200, { plans: [] }));
    expect(await screen.findByText("revisa")).toBeTruthy();
    await remount();
    expect(await screen.findByText("revisa")).toBeTruthy();
    expect(calls).toHaveLength(1);
    client.clear();
  });

  it("un 404 es que no revisa, y no se vuelve a preguntar", async () => {
    const { calls, client, remount, answered } = await probe(() => apiError(404, "NOT_FOUND"));
    await answered();
    await remount();
    await answered();
    expect(screen.getByText("no revisa")).toBeTruthy();
    expect(calls).toHaveLength(1);
    client.clear();
  });

  it.each([
    ["un 500", () => apiError(500, "INTERNAL")],
    [
      "no tener red",
      () => {
        throw new TypeError("sin red");
      },
    ],
  ])("%s no decide nada: se vuelve a preguntar", async (_name, failure) => {
    let answer: () => Response = failure;
    const { calls, client, remount, answered } = await probe(() => answer());
    await answered();
    expect(screen.getByText("no revisa")).toBeTruthy();
    answer = () => reply(200, { plans: [] });
    await remount();
    expect(await screen.findByText("revisa")).toBeTruthy();
    expect(calls).toHaveLength(2);
    client.clear();
  });
});
