import { CURRENCY_SYMBOLS, type Currency, formatMoney, type Money } from "@app/shared";
import { colors, spacing, typography } from "@app/ui";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text as NativeText, View } from "react-native";
import { FieldError, TextAction, TextField } from "../../ui";

/**
 * «Lo que te cobraron» de un gasto en otra moneda: por defecto se convierte al cambio del día
 * (con la estimación si la hay) y «Cambiar» abre el campo para escribir lo que cobró el banco, en
 * la moneda del viaje. `notice` avisa de que se borró lo escrito porque cambió el importe, la
 * moneda o la fecha.
 */
export function ChargedAmountField({
  tripCurrency,
  estimate,
  value,
  onChange,
  notice,
  error,
}: {
  tripCurrency: Currency;
  /** Estimación con la última conversión que devolvió la API; `null` si no hay. */
  estimate: Money | null;
  /** Lo escrito, o `null` mientras se usa el cambio del día. */
  value: string | null;
  onChange: (value: string | null) => void;
  notice: boolean;
  error?: string | undefined;
}) {
  const { t } = useTranslation();
  if (value !== null) {
    return (
      <View style={styles.field}>
        <TextField
          label={t("gastos.form.charged.label", {
            symbol: CURRENCY_SYMBOLS[tripCurrency] ?? tripCurrency,
          })}
          value={value}
          onChangeText={onChange}
          keyboardType="numeric"
          error={error}
        />
        <TextAction
          size="small"
          label={t("gastos.form.charged.useDaily")}
          onPress={() => {
            onChange(null);
          }}
        />
      </View>
    );
  }
  return (
    <View style={styles.field}>
      <View style={styles.row}>
        <NativeText style={styles.estimate}>
          {estimate === null
            ? t("gastos.form.charged.noEstimate")
            : t("gastos.form.charged.estimate", { amount: formatMoney(estimate) })}
        </NativeText>
        <TextAction
          size="small"
          label={t("gastos.form.charged.change")}
          onPress={() => {
            onChange("");
          }}
        />
      </View>
      {error !== undefined ? <FieldError message={error} /> : null}
      {notice ? (
        <NativeText accessibilityLiveRegion="polite" style={styles.notice}>
          {t("gastos.form.charged.reset")}
        </NativeText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: spacing.xs },
  row: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: spacing.sm },
  estimate: { ...typography.caption, color: colors.textBody },
  notice: { ...typography.caption, color: colors.accent },
});
