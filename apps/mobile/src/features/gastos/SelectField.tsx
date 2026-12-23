import { colors, controlHeight, Icon, iconSize, radius, spacing, typography } from "@app/ui";
import { useState } from "react";
import { Pressable, StyleSheet, Text as NativeText, View } from "react-native";
import { RadioRow } from "../../ui";

/** Una opción de `SelectField`; `value` es lo que se guarda. */
export type SelectOption<T extends string> = { value: T; label: string };

/**
 * Selector de una opción entre varias: una fila con la elegida que se abre en la lista de
 * opciones, como `CurrencyPicker`.
 */
export function SelectField<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: SelectOption<T>[];
  onChange: (value: T) => void;
}) {
  const [open, setOpen] = useState(false);
  const shown = options.find((option) => option.value === value)?.label ?? "";
  return (
    <View style={styles.field}>
      <NativeText style={styles.label}>{label}</NativeText>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${shown}`}
        accessibilityState={{ expanded: open }}
        onPress={() => {
          setOpen(!open);
        }}
        style={styles.trigger}
      >
        <NativeText style={styles.value}>{shown}</NativeText>
        <View style={open ? styles.open : undefined}>
          <Icon name="chevron-right" size={iconSize.row} color={colors.textSecondary} />
        </View>
      </Pressable>
      {open ? (
        <View accessibilityRole="radiogroup" style={styles.list}>
          {options.map((option) => (
            <RadioRow
              key={option.value}
              label={option.label}
              checked={option.value === value}
              onPress={() => {
                onChange(option.value);
                setOpen(false);
              }}
            />
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: spacing.xs },
  label: { ...typography.label, color: colors.text },
  trigger: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    minHeight: controlHeight.default,
    paddingHorizontal: spacing.md2,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
  },
  open: { transform: [{ rotate: "90deg" }] },
  value: { ...typography.bodyText, flex: 1, color: colors.text },
  list: { gap: spacing.sm },
});
