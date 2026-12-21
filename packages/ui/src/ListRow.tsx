import { Children, Fragment, type ReactNode } from "react";
import { Pressable, StyleSheet, Text as NativeText, View } from "react-native";
import { Icon } from "./Icon";
import type { IconName } from "./icons";
import {
  borderWidth,
  colors,
  controlHeight,
  iconSize,
  radius,
  spacing,
  typography,
} from "./tokens";

export type ListRowProps = {
  label: string;
  value?: string;
  icon?: IconName;
  onPress?: () => void;
  tone?: "default" | "danger";
  // Las cadenas "chevron" y "check" son iconos; cualquier otro nodo se pinta tal cual.
  // eslint-disable-next-line @typescript-eslint/no-redundant-type-constituents
  trailing?: "chevron" | "check" | ReactNode;
  accessibilityHint?: string;
};

export type ListSectionProps = {
  title?: string;
  children: ReactNode;
};

export function ListSection({ title, children }: ListSectionProps) {
  return (
    <View style={styles.section}>
      {title ? <NativeText style={styles.sectionTitle}>{title}</NativeText> : null}
      <View style={[styles.card, !title && styles.cardStandalone]}>
        {Children.toArray(children).map((child, index) => (
          <Fragment key={index}>
            {index > 0 ? <View style={styles.divider} /> : null}
            {child}
          </Fragment>
        ))}
      </View>
    </View>
  );
}

function Trailing({ trailing }: { trailing: ListRowProps["trailing"] }) {
  if (trailing === "chevron") {
    return <Icon name="chevron-right" size={iconSize.action} color={colors.textSecondary} />;
  }
  if (trailing === "check") {
    return <Icon name="check" size={iconSize.row} color={colors.accent} />;
  }
  return <>{trailing}</>;
}

export function ListRow({
  label,
  value,
  icon,
  onPress,
  tone = "default",
  trailing,
  accessibilityHint,
}: ListRowProps) {
  const danger = tone === "danger";
  const content = (
    <>
      {icon ? (
        <Icon
          name={icon}
          size={iconSize.row}
          color={danger ? colors.danger : colors.textSecondary}
        />
      ) : null}
      <NativeText numberOfLines={2} style={[styles.label, danger && styles.labelDanger]}>
        {label}
      </NativeText>
      {value ? (
        <NativeText numberOfLines={1} style={styles.value}>
          {value}
        </NativeText>
      ) : null}
      {trailing ? <Trailing trailing={trailing} /> : null}
    </>
  );
  if (!onPress) return <View style={styles.row}>{content}</View>;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityHint={accessibilityHint}
      accessibilityState={trailing === "check" ? { selected: true } : undefined}
      onPress={onPress}
      style={styles.row}
    >
      {content}
    </Pressable>
  );
}

export const styles = StyleSheet.create({
  section: { marginBottom: spacing.xs2 },
  sectionTitle: {
    ...typography.labelSmall,
    color: colors.textSecondary,
    marginTop: spacing.xs2,
    marginBottom: spacing.xs2,
  },
  card: {
    backgroundColor: colors.white,
    borderRadius: radius.sm,
    padding: spacing.xs,
  },
  // Sin título (p. ej. «Cerrar sesión» solo) el boceto da más aire a la tarjeta.
  cardStandalone: { padding: spacing.sm },
  divider: { height: borderWidth.thin, backgroundColor: colors.border },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    minHeight: controlHeight.row,
    paddingHorizontal: spacing.xs,
    paddingVertical: spacing.xs,
  },
  label: { ...typography.bodyMedium, flex: 1, color: colors.text },
  labelDanger: { color: colors.danger },
  value: { ...typography.caption, flexShrink: 1, maxWidth: "50%", color: colors.textSecondary },
});
