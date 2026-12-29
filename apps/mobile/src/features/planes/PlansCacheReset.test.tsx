import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react-native";
import { sessionFixture } from "../../lib/testing";
import { PlansCacheReset } from "./PlansCacheReset";

const mockSession = jest.fn();
jest.mock("../identidad", () => ({ useSession: () => mockSession() as unknown }));

const state = (signedIn: boolean) => ({
  status: signedIn ? "signedIn" : "signedOut",
  session: signedIn ? sessionFixture() : null,
});

describe("PlansCacheReset", () => {
  it("forgets the plans when the session closes", async () => {
    const client = new QueryClient();
    client.setQueryData(["planes", "x", "lista", {}], { pages: [] });
    client.setQueryData(["revisor", "x"], true);
    client.setQueryData(["otra"], 1);
    mockSession.mockReturnValue(state(true));
    const ui = () => (
      <QueryClientProvider client={client}>
        <PlansCacheReset />
      </QueryClientProvider>
    );
    const view = await render(ui());
    expect(client.getQueryData(["planes", "x", "lista", {}])).toBeDefined();
    mockSession.mockReturnValue(state(false));
    await view.rerender(ui());
    expect(client.getQueryData(["planes", "x", "lista", {}])).toBeUndefined();
    expect(client.getQueryData(["revisor", "x"])).toBeUndefined();
    expect(client.getQueryData(["otra"])).toBe(1);
  });
});
