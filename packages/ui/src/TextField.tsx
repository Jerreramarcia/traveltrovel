import { useState } from "react";
import { StyleSheet, Text as NativeText, TextInput, View, type TextInputProps } from "react-native";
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

export type TextFieldProps = Omit<TextInputProps, "style"> & {
  label: string;
  value: string;
  onChangeText: (text: string) => void;
  error?: string;
  help?: string;
  icon?: IconName;
  // Sin margen inferior: para pantallas que separan los campos con `gap`.
  flush?: boolean;
};

export function TextField({
  label,
  value,
  onChangeText,
  error,
  help,
  icon,
  flush = false,
  onFocus,
  onBlur,
  ...inputProps
}: TextFieldProps) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={[styles.container, flush && styles.flush]}>
      <NativeText style={styles.label}>{label}</NativeText>
      <View
        style={[
          styles.field,
          inputProps.multiline && styles.fieldMultiline,
          focused && styles.focused,
          error ? styles.invalid : null,
        ]}
      >
        {icon ? <Icon name={icon} size={iconSize.row} color={colors.textSecondary} /> : null}
        <TextInput
          placeholderTextColor={colors.textSecondary}
          {...inputProps}
          accessibilityLabel={label}
          value={value}
          onChangeText={onChangeText}
          onFocus={(event) => {
            setFocused(true);
            onFocus?.(event);
          }}
          onBlur={(event) => {
            setFocused(false);
            onBlur?.(event);
          }}
          style={[styles.input, inputProps.multiline && styles.inputMultiline]}
        />
      </View>
      {error ? (
        <NativeText accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.error}>
          {error}
        </NativeText>
      ) : help ? (
        <NativeText style={styles.help}>{help}</NativeText>
      ) : null}
    </View>
  );
}

export const styles = StyleSheet.create({
  container: { marginBottom: spacing.md },
  flush: { marginBottom: 0 },
  label: { ...typography.labelSmall, color: colors.text, marginBottom: spacing.xs2 },
  field: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm2,
    minHeight: controlHeight.default,
    backgroundColor: colors.white,
    borderColor: colors.border,
    borderWidth: borderWidth.thin,
    borderRadius: radius.input,
    paddingHorizontal: spacing.md2,
  },
  fieldMultiline: { alignItems: "flex-start", paddingVertical: spacing.md },
  focused: { borderColor: colors.accent },
  invalid: { borderColor: colors.danger },
  input: { ...typography.body, flex: 1, minWidth: 0, color: colors.text, padding: 0 },
  inputMultiline: { minHeight: controlHeight.default * 2, textAlignVertical: "top" },
  error: { ...typography.captionSmall, color: colors.danger, marginTop: spacing.xs },
  help: { ...typography.captionSmall, color: colors.textSecondary, marginTop: spacing.xs },
});
