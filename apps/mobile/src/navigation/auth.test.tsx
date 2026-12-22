import { act, fireEvent } from "@testing-library/react-native";
import { router, useRouter } from "expo-router";
import { renderRouter, screen } from "expo-router/testing-library";
import { type ReactNode, useState } from "react";
import { Pressable, Text } from "react-native";
import "../lib/i18n";
import TabsLayout from "../../app/(tabs)/_layout";
import SettingsLayout from "../../app/ajustes/_layout";
import AuthRouteLayout from "../../app/(auth)/_layout";
import { GoogleReturnScreen } from "../features/identidad/GoogleReturnScreen";
import { SessionGuard } from "../features/identidad/SessionGuard";
import { SessionContext, type SessionState } from "../features/identidad/useSession";
import { RootNavigator } from "./RootNavigator";

// Sesión de mentira que los botones de las pantallas cambian. Cubre el acceso y la salida.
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
  return (
    <FakeSession>
      <RootNavigator />
    </FakeSession>
  );
}

function stub(
  name: string,
  actions: Record<string, (r: ReturnType<typeof useRouter>) => void> = {},
) {
  return function Stub() {
    const r = useRouter();
    return (
      <>
        <Text>{name}</Text>
        {Object.entries(actions).map(([label, run]) => (
          <Pressable
            key={label}
            accessibilityRole="button"
            accessibilityLabel={label}
            onPress={() => {
              run(r);
            }}
          >
            <Text>{label}</Text>
          </Pressable>
        ))}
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

const guarded = (name: string, actions?: Parameters<typeof stub>[1]) => {
  const Inner = stub(name, actions);
  return function Guarded() {
    return (
      <SessionGuard redirectTo="/entrar">
        <Inner />
      </SessionGuard>
    );
  };
};

const routes = {
  _layout: Root,
  "(tabs)/_layout": TabsLayout,
  "(tabs)/descubrir": stub("Descubrir"),
  "(tabs)/guardados": stub("Guardados"),
  "(tabs)/mis-viajes": stub("Mis viajes", {
    entrar: (r) => {
      r.push("/entrar");
    },
  }),
  "(tabs)/perfil": stub("Perfil", {
    primerosPasos: (r) => {
      r.push("/primeros-pasos");
    },
    ajustes: (r) => {
      r.push("/ajustes");
    },
  }),
  "(auth)/_layout": AuthRouteLayout,
  "(auth)/entrar": stub("Entrar", {
    crearCuenta: (r) => {
      r.push("/crear-cuenta");
    },
    explorar: (r) => {
      r.dismissTo("/descubrir");
    },
    iniciarSesion: () => {
      setStatus("signedIn");
    },
  }),
  "auth/google": GoogleReturnScreen,
  "(auth)/crear-cuenta": stub("Crear cuenta", {
    verificar: (r) => {
      r.push("/verificar");
    },
  }),
  "(auth)/verificar": stub("Verificar", {
    verificado: () => {
      setStatus("signedIn");
    },
  }),
  "primeros-pasos": stub("Primeros pasos", {
    terminar: (r) => {
      r.dismissTo("/descubrir");
    },
  }),
  "ajustes/_layout": SettingsLayout,
  "ajustes/index": guarded("Ajustes", {
    cerrarSesion: () => {
      setStatus("signedOut");
    },
  }),
};

const press = async (name: string) => {
  await fireEvent.press(screen.getByRole("button", { name }));
};

/** Pulsa «volver» hasta que no haya más historial y devuelve las rutas que fue visitando. */
async function backAll(getPathname: () => string) {
  const visited = [getPathname()];
  for (let i = 0; i < 6 && router.canGoBack(); i++) {
    await press("volver");
    visited.push(getPathname());
  }
  return visited;
}

/** Nombres de las rutas de la pila raíz: tras salir del acceso solo debe quedar un `(tabs)`. */
const rootRoutes = (app: { getRouterState: () => unknown }) => {
  const state = app.getRouterState() as { routes: { state?: { routes: { name: string }[] } }[] };
  return (state.routes[0]?.state?.routes ?? []).map((route) => route.name);
};

describe("navegación del acceso", () => {
  it("entrar -> iniciar sesión: volver no regresa al formulario de acceso", async () => {
    const app = await renderRouter(routes, { initialUrl: "/mis-viajes" });
    const getPathname = () => app.getPathname();
    await press("entrar");
    expect(await screen.findByText("Entrar")).toBeTruthy();
    await act(() => {
      setStatus("signedIn");
    });
    expect(await screen.findByText("Descubrir")).toBeTruthy();
    expect(screen).toHavePathname("/descubrir");
    expect(rootRoutes(app)).toEqual(["(tabs)"]);
    const visited = await backAll(getPathname);
    expect(visited).not.toContain("/entrar");
    expect(visited).not.toContain("/crear-cuenta");
  });

  it("crear cuenta -> verificar -> sesión iniciada: volver no regresa a los formularios", async () => {
    const app = await renderRouter(routes, { initialUrl: "/mis-viajes" });
    const getPathname = () => app.getPathname();
    await press("entrar");
    await press("crearCuenta");
    await press("verificar");
    expect(await screen.findByText("Verificar")).toBeTruthy();
    await act(() => {
      setStatus("signedIn");
    });
    expect(await screen.findByText("Descubrir")).toBeTruthy();
    expect(screen).toHavePathname("/descubrir");
    expect(rootRoutes(app)).toEqual(["(tabs)"]);
    const visited = await backAll(getPathname);
    expect(visited).not.toContain("/entrar");
    expect(visited).not.toContain("/crear-cuenta");
    expect(visited).not.toContain("/verificar");
  });

  it("entrar -> explorar sin cuenta: volver no regresa a Entrar", async () => {
    const app = await renderRouter(routes, { initialUrl: "/mis-viajes" });
    const getPathname = () => app.getPathname();
    await press("entrar");
    await press("explorar");
    expect(await screen.findByText("Descubrir")).toBeTruthy();
    expect(screen).toHavePathname("/descubrir");
    expect(rootRoutes(app)).toEqual(["(tabs)"]);
    const visited = await backAll(getPathname);
    expect(visited).not.toContain("/entrar");
  });

  it("cerrar sesión desde Ajustes: volver no llega a Ajustes ni a otra pantalla privada", async () => {
    const app = await renderRouter(routes, { initialUrl: "/perfil" });
    const getPathname = () => app.getPathname();
    await act(() => {
      setStatus("signedIn");
    });
    await press("ajustes");
    expect(await screen.findByText("Ajustes")).toBeTruthy();
    await press("cerrarSesion");
    expect(await screen.findByText("Entrar")).toBeTruthy();
    const visited = await backAll(getPathname);
    expect(visited).not.toContain("/ajustes");
  });

  it("volver de Google con el acceso ya abierto: dismissTo no duplica (auth) en la pila raíz", async () => {
    const app = await renderRouter(routes, { initialUrl: "/mis-viajes" });
    await press("entrar");
    expect(await screen.findByText("Entrar")).toBeTruthy();
    await act(() => {
      router.push("/auth/google");
    });
    expect(await screen.findByText("Entrar")).toBeTruthy();
    expect(screen).toHavePathname("/entrar");
    const names = rootRoutes(app);
    expect(names.filter((name) => name === "(auth)")).toHaveLength(1);
    expect(names).not.toContain("auth/google");
  });

  it("primeros pasos -> terminar deja una sola pila de pestañas en Descubrir", async () => {
    const app = await renderRouter(routes, { initialUrl: "/perfil" });
    await press("primerosPasos");
    expect(await screen.findByText("Primeros pasos")).toBeTruthy();
    await press("terminar");
    expect(await screen.findByText("Descubrir")).toBeTruthy();
    expect(screen).toHavePathname("/descubrir");
    expect(rootRoutes(app)).toEqual(["(tabs)"]);
  });
});
