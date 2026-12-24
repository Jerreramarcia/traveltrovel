import { colors, spacing, typography } from "@app/ui";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text as NativeText, View } from "react-native";
import { RadioRow } from "../../../ui";
import type { BookingVisibility } from "../api";
import { SectionLabel } from "../parts";

/** «Quién la ve»: todo el grupo o solo yo, según lo que permita el rol y la reserva. */
export function VisibilitySection({
  value,
  groupAllowed,
  privateAllowed,
  onChange,
}: {
  value: BookingVisibility;
  groupAllowed: boolean;
  privateAllowed: boolean;
  onChange: (visibility: BookingVisibility) => void;
}) {
  const { t } = useTranslation();
  return (
    <View accessibilityRole="radiogroup" style={styles.section}>
      <SectionLabel text={t("cartera.form.visibility").toUpperCase()} />
      {groupAllowed ? (
        <RadioRow
          label={t("cartera.form.group")}
          checked={value === "group"}
          onPress={() => {
            onChange("group");
          }}
        />
      ) : null}
      {privateAllowed ? (
        <RadioRow
          label={t("cartera.form.private")}
          checked={!groupAllowed || value === "private"}
          onPress={() => {
            onChange("private");
          }}
        />
      ) : null}
      {groupAllowed ? null : (
        <NativeText style={styles.hint}>{t("cartera.form.privateOnly")}</NativeText>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.sm },
  hint: { ...typography.caption, color: colors.textSecondary },
});
