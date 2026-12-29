import {
  colors,
  controlHeight,
  Icon,
  type IconName,
  iconSize,
  radius,
  spacing,
  typography,
} from "@app/ui";
import { Pressable, StyleSheet, Text as NativeText, View } from "react-native";

export type ViewToggleItem<T extends string> = { value: T; label: string; icon: IconName };

/** Conmutador en píldora «Compacto / Con fotos» (bocetos Timeline y TimelineFotos). */
export function ViewToggle<T extends string>({
  items,
  value,
  onChange,
}: {
  items: readonly ViewToggleItem<T>[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <View style={styles.row}>
      <View style={styles.box}>
        {items.map((item) => {
          const selected = item.value === value;
          return (
            <Pressable
              key={item.value}
              accessibilityRole="button"
              accessibilityLabel={item.label}
              accessibilityState={{ selected }}
              onPress={() => {
                if (!selected) onChange(item.value);
              }}
              style={[styles.item, selected && styles.itemOn]}
            >
              <Icon
                name={item.icon}
                size={iconSize.action}
                color={selected ? colors.white : colors.text}
              />
              <NativeText style={[styles.label, selected && styles.labelOn]}>
                {item.label}
              </NativeText>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", justifyContent: "flex-end" },
  box: {
    flexDirection: "row",
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.chip + spacing.xxs2,
    padding: spacing.xxs2,
  },
  item: {
    minHeight: controlHeight.min,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs2,
    paddingHorizontal: spacing.md2,
    borderRadius: radius.chip + spacing.xxs2,
  },
  itemOn: { backgroundColor: colors.text },
  label: { ...typography.labelSmall, color: colors.text },
  labelOn: { color: colors.white },
});
