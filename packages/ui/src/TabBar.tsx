import { createContext, useContext } from "react";
import { Pressable, StyleSheet, Text as NativeText, View } from "react-native";
import { Icon } from "./Icon";
import type { IconName } from "./icons";
import {
  colors,
  controlHeight,
  iconSize,
  layout,
  radius,
  shadows,
  spacing,
  typography,
} from "./tokens";

// Hueco que la barra deja tapado abajo: su alto, la separación con el borde (solo la cápsula) y
// el margen del área segura, más un poco de aire. Las pantallas de pestaña lo suman a su final.
export function tabBarClearance(bottomInset: number, variant: TabBarVariant = "capsule"): number {
  return variant === "docked"
    ? layout.tabDocked + bottomInset + spacing.lg
    : layout.tabCapsule + spacing.sm2 + bottomInset + spacing.lg;
}

/** `capsule` flota con márgenes (la barra principal); `docked` va pegada abajo (la del viaje). */
export type TabBarVariant = "capsule" | "docked";

const ClearanceContext = createContext(tabBarClearance(0));

/** Lo da la barra de pestañas (con el área segura real); fuera de ella, sin margen del área segura. */
export const TabBarClearanceProvider = ClearanceContext.Provider;

/** Espacio inferior que una pantalla de pestaña deja libre para la cápsula flotante. */
export function useTabBarClearance(): number {
  return useContext(ClearanceContext);
}

// Forma mínima de `BottomTabBarProps` de Expo Router (sin `navigation`: pulsar una pestaña es
// `emitter.emit` y, si nadie lo cancela, `navigateToTab(key)`, que ya lleva los parámetros de la
// ruta). Así @app/ui no depende de la navegación y la prop `tabBar` de `Tabs` la acepta tal cual.
export type TabBarProps = {
  state: { index: number; routes: { key: string; name: string }[] };
  descriptors: Record<string, { options: { title?: string; tabBarAccessibilityLabel?: string } }>;
  emitter: {
    emit: (event: { type: "tabPress"; target: string; canPreventDefault: true }) => {
      defaultPrevented: boolean;
    };
  };
  navigateToTab: (routeKey: string) => void;
  // Icono por nombre de ruta.
  icons: Record<string, IconName>;
  // Margen inferior del área segura (`useSafeAreaInsets().bottom`).
  bottomInset: number;
  // Con texto (las pestañas del viaje): el título bajo el icono y la elegida en `accent`.
  showLabels?: boolean;
  // Pegada abajo a todo el ancho, con borde arriba (boceto TimelineFoto): solo las pestañas del viaje.
  variant?: TabBarVariant;
};

export function TabBar({
  state,
  descriptors,
  emitter,
  navigateToTab,
  icons,
  bottomInset,
  showLabels = false,
  variant = "capsule",
}: TabBarProps) {
  const docked = variant === "docked";
  return (
    <View
      accessibilityRole="tablist"
      style={
        docked
          ? [
              styles.docked,
              {
                minHeight: layout.tabDocked + bottomInset,
                paddingBottom: spacing.xs2 + bottomInset,
              },
            ]
          : [styles.bar, { bottom: bottomInset + spacing.sm2 }]
      }
    >
      {state.routes.map((route, index) => {
        const selected = state.index === index;
        const options = descriptors[route.key]?.options;
        const label = options?.title ?? route.name;
        const icon = icons[route.name];
        const onPress = () => {
          const event = emitter.emit({
            type: "tabPress",
            target: route.key,
            canPreventDefault: true,
          });
          if (!selected && !event.defaultPrevented) navigateToTab(route.key);
        };
        const color = selected ? colors.accent : colors.textSecondary;
        return (
          <Pressable
            key={route.key}
            accessibilityRole="tab"
            testID={`tab-${route.name}`}
            accessibilityLabel={options?.tabBarAccessibilityLabel ?? label}
            accessibilityState={{ selected }}
            onPress={onPress}
            style={styles.tab}
          >
            {showLabels ? (
              <>
                {icon ? <Icon name={icon} size={iconSize.tabLabeled} color={color} /> : null}
                {/* Tope al texto grande: la cápsula tiene el hueco contado (`tabBarClearance`). */}
                <NativeText
                  style={[styles.label, { color }]}
                  numberOfLines={1}
                  maxFontSizeMultiplier={1.3}
                >
                  {label}
                </NativeText>
              </>
            ) : (
              <View style={[styles.pill, selected && styles.pillSelected]}>
                {icon ? <Icon name={icon} size={iconSize.tabOnly} color={color} /> : null}
              </View>
            )}
          </Pressable>
        );
      })}
    </View>
  );
}

// Cápsula flotante: sin ancho completo, con márgenes laterales, redonda y con sombra suave.
export const styles = StyleSheet.create({
  bar: {
    position: "absolute",
    left: spacing.lg3,
    right: spacing.lg3,
    minHeight: layout.tabCapsule,
    flexDirection: "row",
    alignItems: "center",
    borderRadius: layout.tabCapsule / 2,
    backgroundColor: colors.white,
    paddingHorizontal: spacing.sm,
    ...shadows.raised,
  },
  // Barra del viaje: a todo el ancho y pegada abajo, sin sombra, con su borde de arriba.
  docked: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: "row",
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.white,
  },
  tab: {
    flex: 1,
    minHeight: layout.tabCapsule,
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.xxs2,
  },
  label: typography.tabLabel,
  pill: {
    width: layout.tabPill,
    minHeight: controlHeight.compact,
    borderRadius: radius.chip,
    alignItems: "center",
    justifyContent: "center",
  },
  pillSelected: { backgroundColor: colors.accentLight },
});
