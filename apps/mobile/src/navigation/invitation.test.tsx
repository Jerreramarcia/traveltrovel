import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent } from "@testing-library/react-native";
import { router, useRouter } from "expo-router";
import { renderRouter, screen } from "expo-router/testing-library";
import { type ReactNode, useState } from "react";
import { Pressable, Text } from "react-native";
import "../lib/i18n";
import AuthRouteLayout from "../../app/(auth)/_layout";
import InvitationRoute from "../../app/invitacion/[token]";
import { installFakeApi, reply } from "../lib/testing";
import { RootNavigator } from "./RootNavigator";
import { setPostLoginTarget } from "../features/identidad/postLoginTarget";
import { SessionContext, type SessionState } from "../features/identidad/useSession";
import { setPendingJoin } from "../features/grupo/pendingJoin";
import { TRIP_ID } from "../features/grupo/testing";

// Criterio 4 del spec: sin sesión, «Crear cuenta y unirme» lleva al registro y, al terminar el
// acceso, la app vuelve a la invitación, se une una sola vez y queda en «unido».

jest.mock("../lib/api");

const TOKEN = "Ab3_dE-fGh1JkLmNoPqRsT";
const acceptRoute = `POST /v1/invitaciones/${TOKEN}/aceptar`;

let setStatus: (status: SessionState["status"]) => void = () => undefined;
function FakeSession({ children }: { children: ReactNode }) {
  const [status, set] = useState<SessionState["status"]>("signedOut");
  setStatus = set;
  const value: SessionState = {
    status,
    session: null,
    signIn: () => Promise.resolve(),
    signOut: () => Promise.resolve(),
  };
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

function Root() {
  const [client] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: false } } }),
  );
  return (
    <QueryClientProvider client={client}>
      <FakeSession>
        <RootNavigator />
      </FakeSession>
    </QueryClientProvider>
  );
}

function stub(name: string) {
  return function Stub() {
    const r = useRouter();
    return (
      <>
        <Text>{name}</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="volver"
          onPress={() => {
            r.back();
          }}
        >
          <Text>volver</Text>
        </Pressable>
      </>
    );
  };
}

const routes = {
  _layout: Root,
  "(tabs)/descubrir": stub("Descubrir"),
  "(tabs)/mis-viajes": stub("Mis viajes"),
  "(auth)/_layout": AuthRouteLayout,
  "(auth)/entrar": stub("Entrar"),
  "(auth)/crear-cuenta": stub("Crear cuenta"),
  "invitacion/[token]": InvitationRoute,
  "viajes/[tripId]/unido": stub("Unido"),
};

const press = async (name: string) => {
  await fireEvent.press(screen.getByRole("button", { name }));
};

function serve() {
  return installFakeApi({
    [`GET /v1/invitaciones/${TOKEN}`]: () =>
      reply(200, {
        kind: "link",
        role: "traveler",
        trip: { name: "Kioto", startDate: "2030-10-14", endDate: "2030-10-17" },
        inviterFirstName: "Ana",
        memberCount: 3,
      }),
    [acceptRoute]: () => reply(200, { tripId: TRIP_ID }),
  });
}

/** Abre la invitación encima de Mis viajes, como al tocar el enlace con la app abierta. */
async function openInvitation() {
  const app = await renderRouter(routes, { initialUrl: "/mis-viajes" });
  await act(() => {
    router.push(`/invitacion/${TOKEN}`);
  });
  expect(await screen.findByText("Te invita Ana")).toBeTruthy();
  return app;
}

/** Pulsa «volver» hasta que no haya más historial y devuelve las rutas que fue visitando. */
async function backAll(getPathname: () => string) {
  const visited = [getPathname()];
  for (let i = 0; i < 6 && router.canGoBack(); i++) {
    await press("volver");
    visited.push(getPathname());
  }
  return visited;
}

beforeEach(() => {
  setPendingJoin(null);
  setPostLoginTarget(null);
});

describe("invitación sin sesión", () => {
  it("«Crear cuenta y unirme»: registro, vuelta a la invitación, una sola unión y «unido»", async () => {
    const calls = serve();
    const app = await openInvitation();
    expect(screen.queryByRole("button", { name: "Unirme al viaje" })).toBeNull();
    expect(screen.getByRole("button", { name: "Entrar y unirme" })).toBeTruthy();
    await press("Crear cuenta y unirme");
    expect(await screen.findByText("Crear cuenta")).toBeTruthy();
    expect(screen).toHavePathname("/crear-cuenta");
    await act(() => {
      setStatus("signedIn");
    });
    expect(await screen.findByText("Unido")).toBeTruthy();
    expect(screen).toHavePathname(`/viajes/${TRIP_ID}/unido`);
    expect(calls.filter((c) => c.key === acceptRoute)).toHaveLength(1);
    const visited = await backAll(() => app.getPathname());
    expect(visited).not.toContain("/crear-cuenta");
    expect(visited).not.toContain("/entrar");
    expect(visited).not.toContain(`/invitacion/${TOKEN}`);
    // Ninguna unión de más al volver.
    expect(calls.filter((c) => c.key === acceptRoute)).toHaveLength(1);
  });

  it("«Entrar y unirme»: al iniciar sesión vuelve a la invitación y se une", async () => {
    const calls = serve();
    await openInvitation();
    await press("Entrar y unirme");
    expect(await screen.findByText("Entrar")).toBeTruthy();
    await act(() => {
      setStatus("signedIn");
    });
    expect(await screen.findByText("Unido")).toBeTruthy();
    expect(calls.filter((c) => c.key === acceptRoute)).toHaveLength(1);
  });

  it("si vuelve del acceso sin entrar, la unión pendiente se olvida", async () => {
    const calls = serve();
    await openInvitation();
    await press("Entrar y unirme");
    expect(await screen.findByText("Entrar")).toBeTruthy();
    await press("volver");
    expect(await screen.findByText("Te invita Ana")).toBeTruthy();
    await act(() => {
      setStatus("signedIn");
    });
    expect(await screen.findByRole("button", { name: "Unirme al viaje" })).toBeTruthy();
    expect(calls.filter((c) => c.key === acceptRoute)).toHaveLength(0);
  });
});
