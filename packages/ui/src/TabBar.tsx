import { Pressable, StyleSheet, Text as NativeText, View } from "react-native";
import { Icon } from "./Icon";
import type { IconName } from "./icons";
import { borderWidth, colors, iconSize, layout, spacing, typography } from "./tokens";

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
};

export function TabBar({
  state,
  descriptors,
  emitter,
  navigateToTab,
  icons,
  bottomInset,
}: TabBarProps) {
  return (
    <View accessibilityRole="tablist" style={[styles.bar, { paddingBottom: bottomInset }]}>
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
            accessibilityLabel={options?.tabBarAccessibilityLabel ?? label}
            accessibilityState={{ selected }}
            onPress={onPress}
            style={styles.tab}
          >
            {icon ? <Icon name={icon} size={iconSize.tab} color={color} /> : null}
            <NativeText
              numberOfLines={1}
              style={[selected ? styles.labelActive : styles.label, { color }]}
            >
              {label}
            </NativeText>
          </Pressable>
        );
      })}
    </View>
  );
}

export const styles = StyleSheet.create({
  bar: {
    flexDirection: "row",
    minHeight: layout.tabBar,
    backgroundColor: colors.white,
    borderTopWidth: borderWidth.thin,
    borderTopColor: colors.border,
  },
  tab: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.xxs2,
    paddingHorizontal: spacing.xs,
  },
  label: { ...typography.tab },
  labelActive: { ...typography.tabActive },
});
