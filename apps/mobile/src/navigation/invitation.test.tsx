import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent } from "@testing-library/react-native";
import { router, useRouter } from "expo-router";
import { renderRouter, screen } from "expo-router/testing-library";
import { type ReactNode, useState } from "react";
import { Pressable, Text } from "react-native";
import "../lib/i18n";
import AuthRouteLayout from "../../app/(auth)/_layout";
import InvitationRoute from "../../app/invitacion/[token]";
import { installFakeApi, reply, sessionFixture } from "../lib/testing";
import { OnboardingGate } from "../features/perfil";
import { profileFixture } from "../features/perfil/testing";
import { InvitationMarkersReset } from "../features/grupo/InvitationMarkersReset";
import { getPendingJoin } from "../features/grupo/pendingJoin";
import { RootNavigator } from "./RootNavigator";
import { setPostLoginTarget, takePostLoginTarget } from "../features/identidad/postLoginTarget";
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
    session: status === "signedIn" ? sessionFixture() : null,
    signIn: () => Promise.resolve(),
    signOut: () => Promise.resolve(),
  };
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

// Con las puertas de la raíz, como en `app/_layout.tsx`.
let withGates = false;

function Root() {
  const [client] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: false } } }),
  );
  return (
    <QueryClientProvider client={client}>
      <FakeSession>
        <InvitationMarkersReset />
        {withGates ? (
          <OnboardingGate>
            <RootNavigator />
          </OnboardingGate>
        ) : (
          <RootNavigator />
        )}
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

function serve(extra: Record<string, () => Response | Promise<Response>> = {}) {
  return installFakeApi({
    ...extra,
    [`GET /v1/invitaciones/${TOKEN}`]: () =>
      reply(200, {
        kind: "link",
        role: "traveler",
        trip: { name: "Kioto", startDate: "2030-10-14", endDate: "2030-10-17" },
        inviterFirstName: "Ana",
        memberCount: 3,
      }),
    [`GET /v1/invitaciones/${TOKEN}/sin-cuenta`]: () => reply(200, { guests: [] }),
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
  withGates = false;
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

describe("invitación con una cuenta nueva (primeros pasos pendientes)", () => {
  it("espera a los primeros pasos: al terminarlos vuelve a la invitación, se une una vez y queda en «unido»", async () => {
    withGates = true;
    let profile = profileFixture({ onboardingCompleted: false });
    let releaseProfile: () => void = () => undefined;
    const profileLoaded = new Promise<void>((resolve) => {
      releaseProfile = resolve;
    });
    const calls = serve({
      // El perfil tarda: la carrera del revisor (sesión ya iniciada, perfil aún sin llegar).
      "GET /v1/perfil/yo": async () => {
        await profileLoaded;
        return reply(200, profile);
      },
      "PATCH /v1/perfil/yo": () => {
        profile = profileFixture({ onboardingCompleted: true });
        return reply(200, profile);
      },
    });
    await openInvitation();
    await press("Crear cuenta y unirme");
    expect(await screen.findByText("Crear cuenta")).toBeTruthy();
    await act(() => {
      setStatus("signedIn");
    });
    // Con el perfil cargándose no se consume nada ni se une.
    expect(calls.filter((c) => c.key === acceptRoute)).toHaveLength(0);
    expect(getPendingJoin()).toBe(TOKEN);
    await act(() => {
      releaseProfile();
    });
    await fireEvent.press(await screen.findByRole("button", { name: "Ahora no" }));
    expect(await screen.findByText("Unido")).toBeTruthy();
    expect(screen).toHavePathname(`/viajes/${TRIP_ID}/unido`);
    expect(calls.filter((c) => c.key === acceptRoute)).toHaveLength(1);
    expect(getPendingJoin()).toBeNull();
  });
});

describe("marcas de la invitación", () => {
  it("cerrar la sesión borra la unión pendiente y el destino", async () => {
    serve();
    await renderRouter(routes, { initialUrl: "/mis-viajes" });
    await act(() => {
      setStatus("signedIn");
    });
    setPendingJoin(TOKEN);
    setPostLoginTarget(`/invitacion/${TOKEN}`);
    await act(() => {
      setStatus("signedOut");
    });
    expect(getPendingJoin()).toBeNull();
    expect(takePostLoginTarget()).toBeNull();
  });
});
