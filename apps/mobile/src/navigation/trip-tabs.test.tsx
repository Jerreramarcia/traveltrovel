import { fireEvent } from "@testing-library/react-native";
import { router, useRouter } from "expo-router";
import { renderRouter, screen } from "expo-router/testing-library";
import { Pressable, Text } from "react-native";
import "../lib/i18n";
import TabsLayout from "../../app/(tabs)/_layout";
import TripTabsLayout from "../../app/viajes/[tripId]/(pestanas)/_layout";
import TripsLayout from "../../app/viajes/_layout";
import { RootNavigator } from "./RootNavigator";
import { useTripTabId } from "./tripTabId";

// La barra propia del viaje (Plan · Hoy · Cartera · Gastos) con el `_layout` de verdad y pantallas de
// mentira: se prueba la estructura de rutas, no el contenido de cada pestaña. Las pantallas se llaman
// «Pantalla …» para no confundirse con el texto de las pestañas.

// Pantalla de mentira que lee el `tripId` como las rutas de verdad de las pestañas.
function withTripId(name: string) {
  return function WithTripId() {
    const tripId = useTripTabId();
    return <Text>{`${name} tripId=${tripId}`}</Text>;
  };
}

function stub(
  name: string,
  actions: Record<string, (router: ReturnType<typeof useRouter>) => void> = {},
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

const routes = {
  _layout: RootNavigator,
  "(tabs)/_layout": TabsLayout,
  "(tabs)/descubrir": stub("Descubrir"),
  "(tabs)/guardados": stub("Guardados"),
  "(tabs)/perfil": stub("Perfil"),
  "(tabs)/mis-viajes": stub("Mis viajes", {
    abrir: (r) => {
      r.push("/viajes/t1");
    },
    nuevo: (r) => {
      r.push("/viajes/nuevo");
    },
  }),
  "viajes/_layout": TripsLayout,
  "viajes/[tripId]/subidas": () => null,
  "viajes/[tripId]/(pestanas)/_layout": TripTabsLayout,
  "viajes/[tripId]/(pestanas)/index": stub("Pantalla Plan", {
    ficha: (r) => {
      r.push("/viajes/t1/ficha");
    },
  }),
  "viajes/[tripId]/(pestanas)/hoy": stub("Pantalla Hoy"),
  "viajes/[tripId]/(pestanas)/cartera": stub("Pantalla Cartera"),
  "viajes/[tripId]/(pestanas)/gastos": stub("Pantalla Gastos"),
  "viajes/[tripId]/ficha": stub("Ficha"),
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
};

const press = async (name: string) => {
  await fireEvent.press(screen.getByRole("button", { name }));
};

describe("barra del viaje", () => {
  it("abrir un viaje enseña Plan con la barra del viaje, no la principal", async () => {
    await renderRouter(routes, { initialUrl: "/mis-viajes" });
    await press("abrir");
    expect(await screen.findByText("Pantalla Plan")).toBeTruthy();
    expect(screen).toHavePathname("/viajes/t1");
    expect(screen.getByTestId("tab-index")).toBeTruthy();
    expect(screen.getByTestId("tab-hoy")).toBeTruthy();
    expect(screen.getByTestId("tab-gastos")).toBeTruthy();
    expect(screen.queryByTestId("tab-mis-viajes")).toBeNull();
    expect(screen.getByRole("tab", { name: "Plan" })).toBeTruthy();
  });

  it("tiene cuatro pestañas en orden: Plan · Hoy · Cartera · Gastos", async () => {
    await renderRouter(routes, { initialUrl: "/viajes/t1" });
    expect(await screen.findByText("Pantalla Plan")).toBeTruthy();
    const tabs = screen.getAllByRole("tab").map((tab) => tab.props.accessibilityLabel as string);
    expect(tabs).toEqual(["Plan", "Hoy", "Cartera", "Gastos"]);
  });

  it("las pestañas del viaje llevan su texto", async () => {
    await renderRouter(routes, { initialUrl: "/viajes/t1" });
    expect(await screen.findByText("Pantalla Plan")).toBeTruthy();
    for (const title of ["Plan", "Hoy", "Cartera", "Gastos"]) {
      expect(screen.getByText(title)).toBeTruthy();
    }
  });

  it("cada pestaña abre su pantalla con su URL", async () => {
    await renderRouter(routes, { initialUrl: "/viajes/t1" });
    await fireEvent.press(screen.getByTestId("tab-hoy"));
    expect(await screen.findByText("Pantalla Hoy")).toBeTruthy();
    expect(screen).toHavePathname("/viajes/t1/hoy");
    await fireEvent.press(screen.getByTestId("tab-cartera"));
    expect(await screen.findByText("Pantalla Cartera")).toBeTruthy();
    expect(screen).toHavePathname("/viajes/t1/cartera");
    await fireEvent.press(screen.getByTestId("tab-gastos"));
    expect(await screen.findByText("Pantalla Gastos")).toBeTruthy();
    expect(screen).toHavePathname("/viajes/t1/gastos");
  });

  it("Gastos -> atrás vuelve a Mis viajes, sin pasar por Plan", async () => {
    await renderRouter(routes, { initialUrl: "/mis-viajes" });
    await press("abrir");
    await fireEvent.press(screen.getByTestId("tab-gastos"));
    expect(await screen.findByText("Pantalla Gastos")).toBeTruthy();
    await press("volver");
    expect(await screen.findByText("Mis viajes")).toBeTruthy();
    expect(screen).toHavePathname("/mis-viajes");
  });

  it("un aviso que abre la ficha la deja encima de las pestañas y atrás vuelve al viaje", async () => {
    await renderRouter(routes, { initialUrl: "/mis-viajes" });
    await press("abrir");
    await press("ficha");
    expect(await screen.findByText("Ficha")).toBeTruthy();
    expect(screen).toHavePathname("/viajes/t1/ficha");
    await press("volver");
    expect(await screen.findByText("Pantalla Plan")).toBeTruthy();
    expect(screen).toHavePathname("/viajes/t1");
    await press("volver");
    expect(await screen.findByText("Mis viajes")).toBeTruthy();
  });

  it("crear un viaje termina en Plan y atrás lleva a Mis viajes", async () => {
    await renderRouter(routes, { initialUrl: "/mis-viajes" });
    await press("nuevo");
    await press("crear");
    await press("guardar");
    expect(await screen.findByText("Pantalla Plan")).toBeTruthy();
    expect(screen).toHavePathname("/viajes/t2");
    await press("volver");
    expect(await screen.findByText("Mis viajes")).toBeTruthy();
    expect(router.canGoBack()).toBe(true);
  });

  it("cada pestaña recibe el tripId del viaje, también la primera vez que se abre", async () => {
    await renderRouter(
      {
        ...routes,
        "viajes/[tripId]/(pestanas)/index": withTripId("Plan"),
        "viajes/[tripId]/(pestanas)/hoy": withTripId("Hoy"),
        "viajes/[tripId]/(pestanas)/cartera": withTripId("Cartera"),
        "viajes/[tripId]/(pestanas)/gastos": withTripId("Gastos"),
      },
      { initialUrl: "/viajes/t1" },
    );
    expect(await screen.findByText("Plan tripId=t1")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("tab-gastos"));
    expect(await screen.findByText("Gastos tripId=t1")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("tab-hoy"));
    expect(await screen.findByText("Hoy tripId=t1")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("tab-cartera"));
    expect(await screen.findByText("Cartera tripId=t1")).toBeTruthy();
  });
});
