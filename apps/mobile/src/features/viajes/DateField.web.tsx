import { borderWidth, colors, controlHeight, radius, spacing, typography } from "@app/ui";
import { createElement } from "react";
import { StyleSheet, Text as NativeText, View } from "react-native";
import { FieldError } from "../identidad";

type DateFieldProps = {
  label: string;
  placeholder: string;
  /** `YYYY-MM-DD` o vacío. */
  value: string;
  onChange: (value: string) => void;
  /** `YYYY-MM-DD`: no se puede elegir una fecha anterior. */
  minimum?: string;
  error?: string | undefined;
};

/** Web (solo desarrollo y maqueta): `<input type="date">` del navegador; el valor sigue siendo `YYYY-MM-DD`. */
export function DateField({ label, placeholder, value, onChange, minimum, error }: DateFieldProps) {
  return (
    <View style={styles.field}>
      <NativeText style={styles.label}>{label}</NativeText>
      {createElement("input", {
        type: "date",
        value,
        min: minimum,
        placeholder,
        "aria-label": label,
        onChange: (event: { target: { value: string } }) => {
          onChange(event.target.value);
        },
        style: {
          minHeight: controlHeight.default,
          boxSizing: "border-box",
          borderRadius: radius.input,
          border: `${String(borderWidth.thin)}px solid ${error === undefined ? colors.border : colors.danger}`,
          backgroundColor: colors.white,
          padding: `0 ${String(spacing.md2)}px`,
          fontFamily: typography.body.fontFamily,
          fontSize: typography.body.fontSize,
          color: colors.text,
        },
      })}
      {error !== undefined ? <FieldError message={error} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: spacing.xs2 },
  label: { ...typography.labelSmall, color: colors.text },
});
