import type { UseQueryResult } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { Text } from "react-native";
import "../../lib/i18n";
import { UpdateGate } from "./UpdateGate";
import { useSystemStatus, type SystemStatus } from "./useSystemStatus";

jest.mock("./useSystemStatus");

const mockedUseSystemStatus = jest.mocked(useSystemStatus);
const refetch = jest.fn();

function mockQuery(state: { data?: SystemStatus; isError?: boolean }) {
  mockedUseSystemStatus.mockReturnValue({
    data: state.data,
    isError: state.isError ?? false,
    refetch,
  } as unknown as UseQueryResult<SystemStatus>);
}

function status(overrides: Partial<SystemStatus>): SystemStatus {
  return { status: "ok", minAppVersion: "0.1.0", environment: "local", ...overrides };
}

async function renderGate(currentVersion: string) {
  await render(
    <UpdateGate currentVersion={currentVersion}>
      <Text>Contenido</Text>
    </UpdateGate>,
  );
}

beforeEach(() => {
  refetch.mockReset();
});

describe("UpdateGate", () => {
  it("blocks the app when the version is below the minimum", async () => {
    mockQuery({ data: status({ minAppVersion: "1.0.0" }) });
    await renderGate("0.9.0");
    expect(screen.getByText("Actualiza la app")).toBeTruthy();
    expect(screen.queryByText("Contenido")).toBeNull();
  });

  it("shows the children when the version equals the minimum", async () => {
    mockQuery({ data: status({ minAppVersion: "0.1.0" }) });
    await renderGate("0.1.0");
    expect(screen.getByText("Contenido")).toBeTruthy();
    expect(screen.queryByText("Actualiza la app")).toBeNull();
  });

  it("does not block when the API is degraded and warns about the connection", async () => {
    mockQuery({ data: status({ status: "degraded", minAppVersion: null }) });
    await renderGate("0.1.0");
    expect(screen.getByText("Contenido")).toBeTruthy();
    expect(screen.getByText("Sin conexión con el servidor")).toBeTruthy();
  });

  it("does not block on a network error and offers a retry that refetches", async () => {
    mockQuery({ isError: true });
    await renderGate("0.1.0");
    expect(screen.getByText("Contenido")).toBeTruthy();
    expect(screen.getByText("Sin conexión con el servidor")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Reintentar" }));
    expect(refetch).toHaveBeenCalledTimes(1);
  });
});
