import { type Currency, formatMoney } from "@app/shared";
import { borderWidth, colors, controlHeight, radius, spacing, typography } from "@app/ui";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text as NativeText, TextInput, View } from "react-native";
import { CheckBoxMark } from "../../ui";
import type { SplitMode, SplitResult } from "./expenseDraft";

/** Quien puede entrar en el reparto; `active: false` es quien ya salió del viaje. */
export type SplitPerson = { id: string; name: string; active: boolean };

/**
 * «Dividir entre»: con `Partes iguales` cada persona se marca y se ve su parte; con
 * `Importes exactos` cada una tiene su campo y se avisa de lo que falta o sobra. Quien ya salió
 * sigue en el reparto del gasto, marcado «(ya no está)».
 */
export function SplitEditor({
  people,
  currency,
  mode,
  onModeChange,
  included,
  onToggle,
  exact,
  onExactChange,
  result,
}: {
  people: SplitPerson[];
  currency: Currency;
  mode: SplitMode;
  onModeChange: (mode: SplitMode) => void;
  included: string[];
  onToggle: (id: string) => void;
  exact: Record<string, string>;
  onExactChange: (id: string, text: string) => void;
  /** Reparto ya calculado por el formulario (importes de cada uno y lo que falta). */
  result: SplitResult;
}) {
  const { t } = useTranslation();
  const amountOf = (id: string) => result.shares.find((share) => share.participantId === id);
  const difference = result.difference;
  return (
    <View style={styles.field}>
      <View style={styles.header}>
        <NativeText accessibilityRole="header" style={styles.label}>
          {t("gastos.form.splitBetween")}
        </NativeText>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={
            mode === "equal" ? t("gastos.form.splitEqual") : t("gastos.form.splitExact")
          }
          accessibilityHint={t("gastos.form.splitSwitchHint")}
          onPress={() => {
            onModeChange(mode === "equal" ? "exact" : "equal");
          }}
          style={styles.mode}
        >
          <NativeText style={styles.modeText}>
            {mode === "equal" ? t("gastos.form.splitEqual") : t("gastos.form.splitExact")}
          </NativeText>
        </Pressable>
      </View>
      {people.map((person) => {
        const share = amountOf(person.id);
        const gone = person.active ? null : (
          <NativeText style={styles.gone}>{t("gastos.form.gone")}</NativeText>
        );
        if (mode === "exact") {
          return (
            <View key={person.id} style={styles.row}>
              <View style={styles.name}>
                <NativeText style={styles.nameText}>{person.name}</NativeText>
                {gone}
              </View>
              <TextInput
                accessibilityLabel={t("gastos.form.shareOf", { name: person.name })}
                value={exact[person.id] ?? ""}
                onChangeText={(text) => {
                  onExactChange(person.id, text);
                }}
                keyboardType="numeric"
                placeholder="0"
                placeholderTextColor={colors.textSecondary}
                style={styles.input}
              />
            </View>
          );
        }
        const checked = included.includes(person.id);
        return (
          <Pressable
            key={person.id}
            accessibilityRole="checkbox"
            accessibilityLabel={
              person.active ? person.name : `${person.name} ${t("gastos.form.gone")}`
            }
            accessibilityState={{ checked }}
            onPress={() => {
              onToggle(person.id);
            }}
            style={[styles.row, styles.check, checked && styles.checked]}
          >
            <CheckBoxMark checked={checked} />
            <View style={styles.name}>
              <NativeText style={styles.nameText}>{person.name}</NativeText>
              {gone}
            </View>
            <NativeText style={styles.amount}>
              {share === undefined
                ? "—"
                : formatMoney({ amountMinor: share.amountMinor, currency })}
            </NativeText>
          </Pressable>
        );
      })}
      {mode === "exact" && difference !== 0 ? (
        <NativeText accessibilityLiveRegion="polite" style={styles.difference}>
          {difference > 0
            ? t("gastos.form.missing", {
                amount: formatMoney({ amountMinor: difference, currency }),
              })
            : t("gastos.form.over", {
                amount: formatMoney({ amountMinor: -difference, currency }),
              })}
        </NativeText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: spacing.sm },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  label: { ...typography.label, color: colors.text },
  mode: { minHeight: controlHeight.min, justifyContent: "center" },
  modeText: { ...typography.labelSmall, color: colors.accent },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    minHeight: controlHeight.min,
  },
  check: {
    paddingHorizontal: spacing.md2,
    borderRadius: radius.sm,
    borderWidth: borderWidth.mark,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  checked: { borderColor: colors.accent, backgroundColor: colors.accentTint },
  name: {
    flex: 1,
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "baseline",
    gap: spacing.xs,
  },
  nameText: { ...typography.bodyText, color: colors.text },
  gone: { ...typography.captionSmall, color: colors.textSecondary },
  amount: { ...typography.bodyStrong, color: colors.text },
  input: {
    ...typography.bodyText,
    minWidth: 96,
    minHeight: controlHeight.min,
    paddingHorizontal: spacing.md,
    textAlign: "right",
    color: colors.text,
    backgroundColor: colors.white,
    borderWidth: borderWidth.thin,
    borderColor: colors.border,
    borderRadius: radius.sm,
  },
  difference: { ...typography.caption, color: colors.danger },
});
