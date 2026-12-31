import { Button, colors, Icon, iconSize, radius, spacing, typography } from "@app/ui";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text as NativeText, View } from "react-native";
import { useGoBack } from "../../../navigation/useGoBack";
import { AuthScreen, TextAction } from "../../../ui";
import { OfflineBanner } from "../../sinconexion";
import type { MyPlan } from "../publish/api";
import { REASON_ICONS } from "../reasons";
import { useDraft } from "../publish/hooks";
import { DeletePlan } from "./DeletePlan";
import { PlanImage, PlanRow } from "./parts";
import { RemovalNotice } from "./RemovalNotice";
import { dayOf } from "./state";
import { VisibilityAction } from "./VisibilityAction";

/** «Plan rechazado» (boceto PlanRechazado): lo que marcó la revisión, con sus paradas y fotos. */
export function RejectedScreen({ plan }: { plan: MyPlan }) {
  const { t } = useTranslation();
  const router = useRouter();
  const goBack = useGoBack("/mis-planes");
  const draft = useDraft(plan.id).query.data;
  const rejection = plan.rejection;
  if (rejection === null) return null;
  const stops = draft?.itinerary.flatMap((day) => day.stops) ?? [];
  const reviewed =
    dayOf(rejection.at) === dayOf(new Date().toISOString())
      ? t("planes.mine.rejected.today")
      : t("planes.mine.rejected.on", { date: dayOf(rejection.at) });

  return (
    <AuthScreen
      label={t("planes.mine.rejected.label")}
      onBack={goBack}
      gap={spacing.md}
      notice={<OfflineBanner />}
      footer={
        <Button
          label={t("planes.mine.rejected.fix")}
          onPress={() => {
            router.push(`/mis-planes/${plan.id}/corregir`);
          }}
        />
      }
    >
      <View style={styles.card}>
        <PlanRow plan={plan} line={reviewed} size={THUMB} />
      </View>
      <RemovalNotice removal={plan.removal} />
      <NativeText accessibilityRole="header" style={styles.heading}>
        {t("planes.mine.rejected.heading")}
      </NativeText>
      <View style={[styles.card, styles.reasons]}>
        {rejection.reasons.map((item, position) => {
          const names = (item.stopIds ?? []).flatMap((id) =>
            stops.filter((stop) => stop.id === id).map((stop) => stop.name),
          );
          const count =
            item.reason === "missing_prices"
              ? (item.stopIds?.length ?? 0)
              : (item.mediaIds?.length ?? 0);
          // Sin paradas ni fotos marcadas, la frase no da número.
          const title =
            item.reason === "photos_not_own" && count > 0
              ? t("planes.mine.reasons.photos_not_own.counted", { count })
              : t(`planes.mine.reasons.${item.reason}.title`);
          const body =
            item.reason === "missing_prices" && count > 0
              ? t("planes.mine.reasons.missing_prices.counted", { count })
              : t(`planes.mine.reasons.${item.reason}.body`);
          return (
            <View key={position} style={styles.reason}>
              <Icon name={REASON_ICONS[item.reason]} size={iconSize.action} color={colors.accent} />
              <View style={styles.texts}>
                <NativeText style={styles.text}>
                  <NativeText style={styles.strong}>{title}</NativeText> {body}
                </NativeText>
                {names.map((name, index) => (
                  <NativeText key={index} style={styles.stop}>
                    {name}
                  </NativeText>
                ))}
                {item.mediaIds === undefined ? null : (
                  <View style={styles.photos}>
                    {item.mediaIds.map((mediaId, index) => {
                      const stopId = item.media?.find((m) => m.mediaId === mediaId)?.stopId;
                      const name = stops.find((stop) => stop.id === stopId)?.name;
                      const photo = t("planes.mine.photo", { number: index + 1 });
                      return (
                        <View key={mediaId} style={styles.photo}>
                          <PlanImage
                            planId={plan.id}
                            mediaId={mediaId}
                            size={THUMB}
                            label={name === undefined ? photo : `${photo}, ${name}`}
                          />
                          {name === undefined ? null : (
                            <NativeText style={styles.stop}>{name}</NativeText>
                          )}
                        </View>
                      );
                    })}
                  </View>
                )}
              </View>
            </View>
          );
        })}
      </View>
      {rejection.note === null ? null : (
        <View style={styles.card}>
          <NativeText style={styles.strong}>{t("planes.mine.rejected.note")}</NativeText>
          <NativeText style={styles.text}>{rejection.note}</NativeText>
        </View>
      )}
      <NativeText style={styles.after}>
        {t("planes.mine.rejected.after")}
        {plan.publishedVersion === null || plan.status === "removed"
          ? ""
          : ` ${t("planes.mine.rejected.stillPublished")}`}
      </NativeText>
      {plan.removal === null ? (
        <TextAction
          block
          size="label"
          label={t("planes.mine.rejected.rules")}
          onPress={() => {
            router.push("/mis-planes/normas");
          }}
        />
      ) : null}
      {plan.publishedVersion === null ? (
        <DeletePlan planId={plan.id} />
      ) : (
        <VisibilityAction plan={plan} />
      )}
    </AuthScreen>
  );
}

// Portada de la cabecera y miniaturas de las fotos marcadas (48 en el boceto).
const THUMB = 48;

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.white,
    borderRadius: radius.chip,
    padding: spacing.md,
    gap: spacing.xs2,
  },
  heading: { ...typography.heading, color: colors.text },
  reasons: { gap: spacing.md },
  reason: { flexDirection: "row", gap: spacing.md },
  texts: { flex: 1, gap: spacing.xs },
  text: { ...typography.bodySmall, color: colors.text },
  strong: { ...typography.label, color: colors.text },
  stop: { ...typography.caption, color: colors.textSecondary },
  photos: { flexDirection: "row", flexWrap: "wrap", gap: spacing.xs2 },
  photo: { flexDirection: "row", alignItems: "center", gap: spacing.xs2 },
  after: { ...typography.bodySmall, color: colors.textBody },
});
