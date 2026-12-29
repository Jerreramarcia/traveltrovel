import { fireEvent } from "@testing-library/react-native";
import { router, useRouter } from "expo-router";
import { renderRouter, screen } from "expo-router/testing-library";
import { Pressable, Text } from "react-native";
import "../lib/i18n";
import Index from "../../app/index";
import TabsLayout from "../../app/(tabs)/_layout";
import TripsLayout from "../../app/viajes/_layout";
import SettingsLayout from "../../app/ajustes/_layout";
import { useGoBack } from "./useGoBack";
import { RootNavigator } from "./RootNavigator";

// Pantalla de mentira: un botón por acción de navegación. Se prueba la estructura de rutas
// (raíz, pestañas, viajes, ajustes) y no las pantallas reales, que ya tienen sus tests.
// Pantalla de Ajustes con la acción de guardar que usan las reales: `useGoBack` con fallback.
function ColdIdioma() {
  const goBack = useGoBack("/ajustes");
  return (
    <>
      <Text>Idioma</Text>
      <Pressable accessibilityRole="button" accessibilityLabel="guardar" onPress={goBack}>
        <Text>guardar</Text>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="volver" onPress={goBack}>
        <Text>volver</Text>
      </Pressable>
    </>
  );
}

function stub(
  name: string,
  actions: Record<string, (router: ReturnType<typeof useRouter>) => void> = {},
) {
  return function Stub() {
    const router = useRouter();
    return (
      <>
        <Text>{name}</Text>
        {Object.entries(actions).map(([label, run]) => (
          <Pressable
            key={label}
            accessibilityRole="button"
            accessibilityLabel={label}
            onPress={() => {
              run(router);
            }}
          >
            <Text>{label}</Text>
          </Pressable>
        ))}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="volver"
          onPress={() => {
            router.back();
          }}
        >
          <Text>volver</Text>
        </Pressable>
      </>
    );
  };
}

const routes = {
  _layout: RootNavigator,
  "(tabs)/_layout": TabsLayout,
  "(tabs)/descubrir": stub("Descubrir"),
  "(tabs)/guardados": stub("Guardados"),
  "(tabs)/mis-viajes": stub("Mis viajes", {
    abrir: (r) => {
      r.push("/viajes/t1");
    },
    nuevo: (r) => {
      r.push("/viajes/nuevo");
    },
  }),
  "(tabs)/perfil": stub("Perfil", {
    ajustes: (r) => {
      r.push("/ajustes");
    },
  }),
  "viajes/_layout": TripsLayout,
  "viajes/[tripId]/subidas": () => null,
  "viajes/[tripId]/index": stub("Viaje", {
    ficha: (r) => {
      r.push("/viajes/t1/ficha");
    },
  }),
  "viajes/[tripId]/ficha": stub("Ficha", {
    editar: (r) => {
      r.push("/viajes/t1/editar");
    },
    archivar: (r) => {
      r.push("/viajes/t1/archivar");
    },
    eliminar: (r) => {
      r.push("/viajes/t1/eliminar");
    },
  }),
  "viajes/[tripId]/editar": stub("Editar", {
    guardar: (r) => {
      r.back();
    },
  }),
  "viajes/[tripId]/archivar": stub("Archivar", {
    confirmar: (r) => {
      r.replace("/viajes/t1/archivado");
    },
  }),
  "viajes/[tripId]/archivado": stub("Archivado", {
    aMisViajes: (r) => {
      r.dismissTo("/mis-viajes");
    },
    deshacer: (r) => {
      r.dismissTo("/viajes/t1/ficha");
    },
  }),
  "viajes/[tripId]/eliminar": stub("Eliminar", {
    confirmar: (r) => {
      if (r.canDismiss()) r.dismissAll();
      r.replace("/viajes/eliminado");
    },
  }),
  "viajes/eliminado": stub("Eliminado", {
    aMisViajes: (r) => {
      r.dismissTo("/mis-viajes");
    },
  }),
  "viajes/nuevo": stub("Nuevo", {
    crear: (r) => {
      r.push("/viajes/crear");
    },
  }),
  "viajes/crear": stub("Crear", {
    guardar: (r) => {
      if (r.canDismiss()) r.dismissAll();
      r.replace("/viajes/t2");
    },
  }),
  "ajustes/_layout": SettingsLayout,
  "ajustes/index": stub("Ajustes", {
    eliminarCuenta: (r) => {
      r.push("/ajustes/eliminar-cuenta");
    },
    idioma: (r) => {
      r.push("/ajustes/idioma");
    },
  }),
  "ajustes/idioma": ColdIdioma,
  "ajustes/eliminar-cuenta": stub("Eliminar cuenta", {
    confirmar: (r) => {
      if (r.canDismiss()) r.dismissAll();
      r.replace("/ajustes/cuenta-eliminada");
    },
  }),
  "ajustes/cuenta-eliminada": stub("Cuenta eliminada", {
    explorar: (r) => {
      r.dismissTo("/descubrir");
    },
  }),
  index: Index,
};

const press = async (name: string) => {
  await fireEvent.press(screen.getByRole("button", { name }));
};

describe("navegación entre pantallas", () => {
  it("Mis viajes -> viaje -> volver vuelve a Mis viajes", async () => {
    await renderRouter(routes, { initialUrl: "/mis-viajes" });
    expect(screen).toHavePathname("/mis-viajes");
    await press("abrir");
    expect(await screen.findByText("Viaje")).toBeTruthy();
    expect(screen).toHavePathname("/viajes/t1");
    await press("volver");
    expect(await screen.findByText("Mis viajes")).toBeTruthy();
    expect(screen).toHavePathname("/mis-viajes");
  });

  it("viaje -> ficha -> volver vuelve al viaje -> volver a Mis viajes", async () => {
    await renderRouter(routes, { initialUrl: "/mis-viajes" });
    await press("abrir");
    await press("ficha");
    expect(await screen.findByText("Ficha")).toBeTruthy();
    await press("volver");
    expect(await screen.findByText("Viaje")).toBeTruthy();
    expect(screen).toHavePathname("/viajes/t1");
    await press("volver");
    expect(await screen.findByText("Mis viajes")).toBeTruthy();
    expect(screen).toHavePathname("/mis-viajes");
  });

  it("Perfil -> Ajustes -> Idioma -> volver -> volver acaba en Perfil", async () => {
    await renderRouter(routes, { initialUrl: "/perfil" });
    await press("ajustes");
    await press("idioma");
    expect(await screen.findByText("Idioma")).toBeTruthy();
    expect(screen).toHavePathname("/ajustes/idioma");
    await press("volver");
    expect(await screen.findByText("Ajustes")).toBeTruthy();
    expect(screen).toHavePathname("/ajustes");
    await press("volver");
    expect(await screen.findByText("Perfil")).toBeTruthy();
    expect(screen).toHavePathname("/perfil");
  });

  it("Mis viajes -> Nuevo -> Crear -> guardar abre el viaje y volver lleva a Mis viajes", async () => {
    await renderRouter(routes, { initialUrl: "/mis-viajes" });
    await press("nuevo");
    await press("crear");
    await press("guardar");
    expect(await screen.findByText("Viaje")).toBeTruthy();
    expect(screen).toHavePathname("/viajes/t2");
    await press("volver");
    expect(await screen.findByText("Mis viajes")).toBeTruthy();
    expect(screen).toHavePathname("/mis-viajes");
  });

  it("editar viaje -> guardar vuelve a la ficha, nunca al formulario", async () => {
    await renderRouter(routes, { initialUrl: "/mis-viajes" });
    await press("abrir");
    await press("ficha");
    await press("editar");
    await press("guardar");
    expect(await screen.findByText("Ficha")).toBeTruthy();
    expect(screen).toHavePathname("/viajes/t1/ficha");
    await press("volver");
    expect(screen).toHavePathname("/viajes/t1");
    await press("volver");
    expect(screen).toHavePathname("/mis-viajes");
  });

  it("archivar -> archivado -> Mis viajes: volver no reabre el viaje ni la confirmación", async () => {
    await renderRouter(routes, { initialUrl: "/mis-viajes" });
    await press("abrir");
    await press("ficha");
    await press("archivar");
    await press("confirmar");
    expect(await screen.findByText("Archivado")).toBeTruthy();
    await press("aMisViajes");
    expect(await screen.findByText("Mis viajes")).toBeTruthy();
    expect(screen).toHavePathname("/mis-viajes");
    expect(screen.queryByText("Archivar")).toBeNull();
    // Solo queda el historial de pestañas: volver lleva a la primera pestaña y no hay más.
    await press("volver");
    expect(screen).toHavePathname("/descubrir");
    expect(router.canGoBack()).toBe(false);
  });

  it("archivado -> deshacer abre la ficha y volver no pasa por la confirmación", async () => {
    await renderRouter(routes, { initialUrl: "/mis-viajes" });
    await press("abrir");
    await press("ficha");
    await press("archivar");
    await press("confirmar");
    await press("deshacer");
    expect(await screen.findByText("Ficha")).toBeTruthy();
    await press("volver");
    expect(screen).toHavePathname("/viajes/t1");
    await press("volver");
    expect(screen).toHavePathname("/mis-viajes");
  });

  it("eliminar -> eliminado -> Mis viajes: sin camino de vuelta al viaje borrado", async () => {
    await renderRouter(routes, { initialUrl: "/mis-viajes" });
    await press("abrir");
    await press("ficha");
    await press("eliminar");
    await press("confirmar");
    expect(await screen.findByText("Eliminado")).toBeTruthy();
    expect(screen).toHavePathname("/viajes/eliminado");
    await press("aMisViajes");
    expect(await screen.findByText("Mis viajes")).toBeTruthy();
    expect(screen).toHavePathname("/mis-viajes");
    await press("volver");
    expect(screen).toHavePathname("/descubrir");
    expect(router.canGoBack()).toBe(false);
  });

  it("eliminar -> eliminado -> volver (gesto o botón del sistema) lleva a Mis viajes", async () => {
    await renderRouter(routes, { initialUrl: "/mis-viajes" });
    await press("abrir");
    await press("ficha");
    await press("eliminar");
    await press("confirmar");
    await press("volver");
    expect(await screen.findByText("Mis viajes")).toBeTruthy();
    expect(screen).toHavePathname("/mis-viajes");
  });

  it("la raíz abre Descubrir sin dejar una entrada a la que volver", async () => {
    await renderRouter(routes, { initialUrl: "/" });
    expect(await screen.findByText("Descubrir")).toBeTruthy();
    expect(screen).toHavePathname("/descubrir");
    expect(router.canGoBack()).toBe(false);
  });

  it("eliminar cuenta -> cuenta eliminada -> explorar: Ajustes no queda en la pila", async () => {
    await renderRouter(routes, { initialUrl: "/perfil" });
    await press("ajustes");
    await press("eliminarCuenta");
    await press("confirmar");
    expect(await screen.findByText("Cuenta eliminada")).toBeTruthy();
    await press("explorar");
    expect(await screen.findByText("Descubrir")).toBeTruthy();
    expect(screen).toHavePathname("/descubrir");
    expect(router.canGoBack()).toBe(false);
  });

  it("enlace profundo a una subpantalla: guardar (useGoBack) lleva al fallback y no se queda parado", async () => {
    await renderRouter(routes, { initialUrl: "/ajustes/idioma" });
    expect(await screen.findByText("Idioma")).toBeTruthy();
    expect(router.canGoBack()).toBe(false);
    await press("guardar");
    expect(await screen.findByText("Ajustes")).toBeTruthy();
    expect(screen).toHavePathname("/ajustes");
  });
});
