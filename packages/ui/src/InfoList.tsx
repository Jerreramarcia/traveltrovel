import { StyleSheet, Text as NativeText, View } from "react-native";
import { Icon } from "./Icon";
import type { IconName } from "./icons";
import { colors, iconSize, radius, spacing, typography } from "./tokens";

export type InfoListItem = { icon: IconName; text: string; tone?: "accent" | "danger" };

/** Tarjeta blanca con filas de icono y texto («Tu perfil y tus ajustes.»). */
export function InfoList({ items }: { items: readonly InfoListItem[] }) {
  return (
    <View style={styles.info}>
      {items.map((item) => (
        <View key={item.text} style={styles.infoRow}>
          <View style={styles.infoIcon}>
            <Icon
              name={item.icon}
              size={iconSize.row}
              color={item.tone === "danger" ? colors.danger : colors.accent}
            />
          </View>
          <NativeText style={styles.infoText}>{item.text}</NativeText>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  info: {
    backgroundColor: colors.white,
    borderRadius: radius.sm,
    padding: spacing.md2,
    gap: spacing.md,
  },
  infoRow: { flexDirection: "row", alignItems: "flex-start", gap: spacing.md },
  infoIcon: { marginTop: spacing.xxs },
  infoText: { ...typography.bodySmall, flex: 1, color: colors.text },
});
