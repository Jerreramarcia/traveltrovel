import { Button, colors, radius, spacing, typography } from "@app/ui";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text as NativeText, View } from "react-native";
import { TextAction } from "../../../ui";

/** Pregunta antes de algo que no se puede deshacer, en el sitio de la acción. */
export function Confirm({
  title,
  body,
  confirm,
  disabled = false,
  onConfirm,
  onCancel,
}: {
  title: string;
  body: string;
  confirm: string;
  disabled?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  return (
    <View style={styles.card} accessibilityLiveRegion="polite">
      <NativeText style={styles.title}>{title}</NativeText>
      <NativeText style={styles.body}>{body}</NativeText>
      <Button label={confirm} disabled={disabled} onPress={onConfirm} />
      <TextAction block label={t("planes.publish.cancel")} onPress={onCancel} />
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: spacing.sm,
    padding: spacing.md2,
    borderRadius: radius.sm,
    backgroundColor: colors.white,
  },
  title: { ...typography.bodyStrong, color: colors.text },
  body: { ...typography.caption, color: colors.textSecondary },
});
