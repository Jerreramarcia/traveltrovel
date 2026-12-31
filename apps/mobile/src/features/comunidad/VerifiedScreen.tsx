import { colors, fonts, Icon, iconSize, radius, spacing, typography } from "@app/ui";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text as NativeText, View } from "react-native";
import { useGoBack } from "../../navigation/useGoBack";
import { AuthScreen } from "../../ui";

const POINTS = ["photos", "route", "updated"] as const;
// Medidas del boceto PlanProbado: el escudo en un círculo de 56 y los números en uno de 32.
const BADGE = 56;
const NUMBER = 32;

/**
 * «Qué significa "Plan probado"» (boceto PlanProbado): los tres puntos y «Lo que no garantiza».
 * El punto 3 del boceto («y a quien lo compró») se adapta a los planes gratis: «avisamos al
 * creador» (spec §2.4.7). Pública y sin red: es solo texto.
 */
export function VerifiedScreen() {
  const { t } = useTranslation();
  const goBack = useGoBack("/descubrir");
  return (
    <AuthScreen
      label={t("comunidad.verified.screen.label")}
      onBack={goBack}
      title={t("comunidad.verified.screen.title")}
      subtitle={t("comunidad.verified.screen.subtitle")}
      gap={spacing.md}
      notice={
        <View style={styles.badge}>
          <Icon name="shield" size={iconSize.tabOnly} color={colors.accent} />
        </View>
      }
    >
      {POINTS.map((point, index) => (
        <View key={point} style={styles.point}>
          <View style={styles.number}>
            <NativeText style={styles.numberText}>{String(index + 1)}</NativeText>
          </View>
          <View style={styles.pointTexts}>
            <NativeText style={styles.pointTitle}>
              {t(`comunidad.verified.screen.points.${point}.title`)}
            </NativeText>
            <NativeText style={styles.pointBody}>
              {t(`comunidad.verified.screen.points.${point}.body`)}
            </NativeText>
          </View>
        </View>
      ))}
      <View style={styles.card}>
        <NativeText style={styles.cardText}>
          <NativeText style={styles.cardStrong}>
            {t("comunidad.verified.screen.notGuaranteedTitle")}
          </NativeText>{" "}
          {t("comunidad.verified.screen.notGuaranteedBody")}
        </NativeText>
      </View>
    </AuthScreen>
  );
}

const styles = StyleSheet.create({
  badge: {
    width: BADGE,
    minHeight: BADGE,
    borderRadius: BADGE / 2,
    backgroundColor: colors.accentLight,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: spacing.md,
  },
  point: { flexDirection: "row", gap: spacing.md },
  number: {
    alignSelf: "flex-start",
    width: NUMBER,
    minHeight: NUMBER,
    borderRadius: NUMBER / 2,
    backgroundColor: colors.accent,
    alignItems: "center",
    justifyContent: "center",
  },
  numberText: { ...typography.label, fontFamily: fonts.bodyBold, color: colors.white },
  pointTexts: { flex: 1, gap: spacing.xxs },
  pointTitle: { ...typography.bodyStrong, color: colors.text },
  pointBody: { ...typography.caption, fontSize: 13.5, lineHeight: 20, color: colors.textBody },
  card: { backgroundColor: colors.white, borderRadius: radius.sm, padding: spacing.md },
  cardText: { ...typography.caption, lineHeight: 19, color: colors.textBody },
  cardStrong: { fontFamily: fonts.bodyBold },
});
