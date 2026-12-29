import { renderHook, waitFor } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import "../../lib/i18n";
import { installFakeApi, reply } from "../../lib/testing";
import { SessionProvider } from "../identidad";
import { planDetailFixture, planId, stopId } from "./testing";
import { findPlanStop } from "./planMedia";
import { usePlanStopMedia } from "./tripStopMedia";

jest.mock("../../lib/api");
jest.mock("expo-secure-store", () =>
  jest
    .requireActual<typeof import("../../lib/secureStoreMock")>("../../lib/secureStoreMock")
    .secureStoreMock(),
);

/** La versión 2 del plan: paradas con ids nuevos y el linaje de las de la 1 (`stopId(n)`). */
const newId = (n: number) => `f6b00000-0002-4000-8000-${String(100 + n).padStart(12, "0")}`;
function version2() {
  const v1 = planDetailFixture();
  return {
    ...v1,
    version: 2,
    itinerary: v1.itinerary.map((day) => ({
      ...day,
      stops: day.stops.map((stop, i) => ({
        ...stop,
        id: newId(i + 1),
        originStopId: stopId(i + 1),
      })),
    })),
    media: v1.media.map((media) => ({
      ...media,
      stopId: media.stopId === null ? null : newId(Number(media.stopId.slice(-3)) - 100),
    })),
  };
}

async function render(stops: { stopId: string; planId: string; planStopId: string }[]) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <SessionProvider>{children}</SessionProvider>
    </QueryClientProvider>
  );
  return await renderHook(() => usePlanStopMedia(stops), { wrapper });
}

describe("usePlanStopMedia", () => {
  it("una parada copiada de la versión 1 sigue teniendo sus fotos y su consejo cuando se aprueba la 2", async () => {
    installFakeApi({ [`GET /v1/planes/${planId(1)}`]: () => reply(200, version2()) });
    const { result } = await render([
      { stopId: "trip-stop-a", planId: planId(1), planStopId: stopId(1) },
    ]);
    await waitFor(() => {
      expect(result.current["trip-stop-a"]?.media).toHaveLength(3);
    });
    expect(result.current["trip-stop-a"]?.tip).toBe("Pide el pastel de nata recién hecho.");
  });

  it("si guardó el id de la parada (sin linaje), la encuentra igual mientras esa versión siga", async () => {
    installFakeApi({ [`GET /v1/planes/${planId(1)}`]: () => reply(200, version2()) });
    const { result } = await render([
      { stopId: "trip-stop-b", planId: planId(1), planStopId: newId(3) },
    ]);
    await waitFor(() => {
      expect(result.current["trip-stop-b"]?.media).toHaveLength(2);
    });
    expect(result.current["trip-stop-b"]?.tip).toBeNull();
  });
});

describe("findPlanStop", () => {
  it("encuentra la parada por su id o por su linaje; un id que no es de ninguna, nada", () => {
    const plan = version2();
    expect(findPlanStop(plan, newId(2))?.stop.name).toBe("Miradouro da Graça");
    expect(findPlanStop(plan, stopId(2))?.stop.id).toBe(newId(2));
    expect(findPlanStop(plan, stopId(2))?.day.day).toBe(1);
    expect(findPlanStop(plan, "f6b00000-0009-4000-8000-000000000000")).toBeUndefined();
  });
});
