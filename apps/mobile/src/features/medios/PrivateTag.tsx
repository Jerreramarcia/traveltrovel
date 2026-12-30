import { colors, Icon, radius, spacing, typography } from "@app/ui";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text as NativeText, View } from "react-native";

const ICON = 11;

/**
 * El candado «Solo tú» de lo que va en un recuerdo privado. Por defecto flota en la esquina de su
 * miniatura; con `inline`, va en la línea (en el visor, junto al autor).
 */
export function PrivateTag({ inline = false, testID }: { inline?: boolean; testID?: string }) {
  const { t } = useTranslation();
  return (
    <View
      testID={testID}
      pointerEvents="none"
      style={[styles.tag, inline ? styles.inline : styles.floating]}
    >
      <Icon name="lock" size={ICON} color={colors.white} />
      <NativeText numberOfLines={1} style={styles.text}>
        {t("medios.album.private")}
      </NativeText>
    </View>
  );
}

const styles = StyleSheet.create({
  tag: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xxs2,
    backgroundColor: colors.overlay,
    borderRadius: radius.chip / 2,
    paddingHorizontal: spacing.xs2,
    paddingVertical: spacing.xxs,
  },
  floating: { position: "absolute", left: spacing.xs2, top: spacing.xs2, maxWidth: "65%" },
  inline: { alignSelf: "flex-start" },
  text: { ...typography.captionTinyStrong, color: colors.white, flexShrink: 1 },
});
