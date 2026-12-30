import {
  borderWidth,
  Button,
  colors,
  controlHeight,
  Icon,
  iconSize,
  radius,
  spacing,
  typography,
} from "@app/ui";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text as NativeText, View } from "react-native";

/**
 * Pie de la ficha de un plan (boceto PlanUsar): «Usar este plan» como acción principal y el
 * marcador, que refleja si está guardado y alterna en el mismo sitio.
 */
export function PlanFooter({
  saved,
  onToggleSave,
  onUse,
}: {
  saved: boolean;
  onToggleSave: () => void;
  onUse: () => void;
}) {
  const { t } = useTranslation();
  const label = t(saved ? "planes.plan.savedShort" : "planes.plan.saveShort");
  return (
    <View style={styles.footer}>
      <View style={styles.main}>
        <Button label={t("planes.plan.use")} onPress={onUse} />
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ selected: saved }}
        onPress={onToggleSave}
        style={styles.save}
      >
        <Icon
          name="bookmark"
          size={iconSize.row}
          color={colors.text}
          fill={saved ? colors.text : "none"}
        />
        <NativeText style={styles.saveText}>{label}</NativeText>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  footer: {
    flexDirection: "row",
    gap: spacing.sm2,
    paddingTop: spacing.md,
    paddingHorizontal: spacing.lg3,
    paddingBottom: spacing.lg,
    backgroundColor: colors.white,
    borderTopWidth: borderWidth.thin,
    borderTopColor: colors.border,
  },
  main: { flex: 1 },
  save: {
    minHeight: controlHeight.default,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    paddingHorizontal: spacing.lg2,
    borderRadius: radius.pill,
    borderWidth: borderWidth.strong,
    borderColor: colors.text,
  },
  saveText: { ...typography.bodyStrong, color: colors.text },
});
