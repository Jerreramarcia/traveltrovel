import { CURRENCIES, CURRENCY_SYMBOLS, type Currency } from "@app/shared";
import { colors, controlHeight, Icon, iconSize, radius, spacing, typography } from "@app/ui";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text as NativeText, View } from "react-native";
import { RadioRow } from "./fields";

/** `EUR € · Euro`: el símbolo tras el código si lo hay (`CHF · Franco suizo` si no). */
export function useCurrencyLabel() {
  const { t } = useTranslation();
  return (code: Currency) => {
    const symbol = CURRENCY_SYMBOLS[code];
    return `${code}${symbol === undefined ? "" : ` ${symbol}`} · ${t(`currencyScreen.${code}`)}`;
  };
}

/**
 * Selector de divisa: una fila con la elegida que se abre en la lista de las 30 divisas, con
 * código y nombre. `pinned` (la del perfil) va arriba. `disabled` la deja fija, con `hint` debajo.
 */
export function CurrencyPicker({
  label,
  value,
  onChange,
  pinned,
  disabled = false,
  hint,
}: {
  label: string;
  value: Currency;
  onChange: (currency: Currency) => void;
  pinned?: Currency;
  disabled?: boolean;
  hint?: string;
}) {
  const [open, setOpen] = useState(false);
  const labelOf = useCurrencyLabel();
  const options =
    pinned === undefined ? CURRENCIES : [pinned, ...CURRENCIES.filter((code) => code !== pinned)];
  return (
    <View style={styles.field}>
      <NativeText style={styles.label}>{label}</NativeText>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${labelOf(value)}`}
        accessibilityState={{ disabled, expanded: open }}
        disabled={disabled}
        onPress={() => {
          setOpen(!open);
        }}
        style={[styles.trigger, disabled && styles.disabled]}
      >
        <NativeText style={styles.value}>{labelOf(value)}</NativeText>
        {disabled ? null : (
          <View style={open ? styles.open : undefined}>
            <Icon name="chevron-right" size={iconSize.row} color={colors.textSecondary} />
          </View>
        )}
      </Pressable>
      {open && !disabled ? (
        <View accessibilityRole="radiogroup" style={styles.list}>
          {options.map((code) => (
            <RadioRow
              key={code}
              label={labelOf(code)}
              checked={code === value}
              onPress={() => {
                onChange(code);
                setOpen(false);
              }}
            />
          ))}
        </View>
      ) : null}
      {hint === undefined ? null : <NativeText style={styles.hint}>{hint}</NativeText>}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: spacing.xs },
  label: { ...typography.caption, color: colors.textSecondary },
  trigger: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    minHeight: controlHeight.default,
    paddingHorizontal: spacing.md2,
    backgroundColor: colors.white,
    borderRadius: radius.sm,
  },
  disabled: { opacity: 0.6 },
  open: { transform: [{ rotate: "90deg" }] },
  value: { ...typography.bodyText, flex: 1, color: colors.text },
  list: { gap: spacing.sm },
  hint: { ...typography.caption, color: colors.textSecondary },
});
