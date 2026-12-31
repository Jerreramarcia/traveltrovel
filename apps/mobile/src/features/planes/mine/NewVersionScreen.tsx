import { Button, colors, Icon, iconSize, radius, spacing, typography } from "@app/ui";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text as NativeText, View } from "react-native";
import { useGoBack } from "../../../navigation/useGoBack";
import { AuthScreen, TextAction } from "../../../ui";
import { NeedsNetwork, OfflineBanner, useIsOnline } from "../../sinconexion";
import { usePlan } from "../hooks";
import type { MyPlan } from "../publish/api";
import { stepHref } from "../publish/steps";
import { DeletePlan } from "./DeletePlan";
import { usePlanActions } from "./hooks";
import { ActionError } from "./parts";
import { RemovalNotice } from "./RemovalNotice";
import { VisibilityAction } from "./VisibilityAction";

/**
 * «Revisar plan» (boceto EditarPlan): ocultar o mostrar un plan publicado y preparar su versión
 * siguiente. Los avisos de visitantes son de otra fase. Un plan que nunca se publicó solo espera
 * (o se retoma) y se puede eliminar. Uno retirado por moderación dice por qué y solo vuelve con
 * una versión nueva aprobada.
 */
export function NewVersionScreen({ plan }: { plan: MyPlan }) {
  const { t } = useTranslation();
  const router = useRouter();
  const goBack = useGoBack("/mis-planes");
  const online = useIsOnline();
  const actions = usePlanActions(plan.id);
  const published = plan.publishedVersion;
  const hidden = plan.status === "hidden";
  const removed = plan.status === "removed";
  const next = (published ?? 0) + 1;
  // La versión siguiente está enviada: no se toca hasta que se revise.
  const waiting = plan.hasDraftVersion && plan.draftStep === null;
  const editable = published !== null && !waiting;
  const detail = usePlan(plan.id, published !== null);

  /** Abre un paso de la versión siguiente, que se crea si aún no existe. */
  const edit = async (screen: "detalles" | "paradas" | "revisar") => {
    if (!plan.hasDraftVersion) {
      const result = await actions.newVersion();
      if (!result.ok) return;
    }
    router.push(`/publicar/${plan.id}/${screen}`);
  };

  const notice =
    published === null
      ? t(
          plan.status === "in_review"
            ? "planes.mine.version.inReview"
            : "planes.mine.version.unfinished",
        )
      : removed
        ? waiting
          ? t("planes.mine.removed.waiting", { version: next })
          : t("planes.mine.removed.stays")
        : waiting
          ? t(hidden ? "planes.mine.version.waitingHidden" : "planes.mine.version.waiting", {
              version: next,
            })
          : t(hidden ? "planes.mine.version.staysHidden" : "planes.mine.version.stays");

  return (
    <AuthScreen
      label={
        published === null
          ? plan.title
          : t("planes.mine.version.label", { title: plan.title, version: published })
      }
      title={t("planes.mine.version.title")}
      titleSize="largeTitle"
      onBack={goBack}
      gap={spacing.sm}
      notice={<OfflineBanner />}
      footer={
        editable ? (
          <>
            <Button
              label={
                removed
                  ? t("planes.mine.removed.send")
                  : t("planes.mine.version.publish", { version: next })
              }
              disabled={!online || actions.busy}
              onPress={() => void edit("revisar")}
            />
            <NeedsNetwork />
          </>
        ) : published === null && plan.draftStep !== null ? (
          <Button
            label={t("planes.mine.version.resume")}
            onPress={() => {
              router.push(stepHref(plan.id, plan.draftStep ?? 2));
            }}
          />
        ) : undefined
      }
    >
      {hidden ? <NativeText style={styles.body}>{t("planes.mine.hiddenNote")}</NativeText> : null}
      <RemovalNotice removal={plan.removal} />
      <View style={styles.card} accessibilityLiveRegion="polite">
        <Icon name="clock" size={iconSize.action} color={colors.accent} />
        <NativeText style={styles.notice}>{notice}</NativeText>
      </View>
      {published === null ? null : (
        <>
          <NativeText accessibilityRole="header" style={styles.heading}>
            {t("planes.mine.version.stops")}
          </NativeText>
          {editable ? (
            <Button
              variant="secondary"
              label={t("planes.mine.version.editStops")}
              disabled={!online || actions.busy}
              onPress={() => void edit("paradas")}
            />
          ) : null}
          {detail.data === undefined ? (
            <NativeText style={styles.body}>
              {t(detail.isError ? "planes.mine.version.stopsError" : "planes.mine.version.loading")}
            </NativeText>
          ) : (
            detail.data.itinerary.flatMap((day) =>
              day.stops.map((stop) => (
                <View key={stop.id} style={styles.row}>
                  <View style={styles.pin}>
                    <Icon name="map-pin" size={iconSize.back} color={colors.accent} />
                  </View>
                  <NativeText style={styles.name}>
                    {t("planes.mine.version.stop", { name: stop.name, day: day.day })}
                  </NativeText>
                </View>
              )),
            )
          )}
        </>
      )}
      <ActionError status={actions.failed} />
      {editable ? (
        <TextAction
          block
          size="label"
          label={t("planes.mine.version.details")}
          disabled={!online || actions.busy}
          onPress={() => void edit("detalles")}
        />
      ) : null}
      {published === null ? (
        <DeletePlan planId={plan.id} />
      ) : (
        <>
          <TextAction
            block
            size="label"
            label={t("planes.mine.version.see")}
            onPress={() => {
              router.push(`/planes/${plan.id}`);
            }}
          />
          <VisibilityAction plan={plan} />
        </>
      )}
    </AuthScreen>
  );
}

// Tesela de cada parada (44 en el boceto).
const PIN = 44;

const styles = StyleSheet.create({
  card: {
    flexDirection: "row",
    gap: spacing.sm2,
    backgroundColor: colors.accentLight,
    borderRadius: radius.chip,
    padding: spacing.md,
  },
  notice: { ...typography.bodySmall, color: colors.textBody, flex: 1 },
  heading: { ...typography.labelSmall, color: colors.textSecondary, textTransform: "uppercase" },
  body: { ...typography.bodySmall, color: colors.textBody },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    backgroundColor: colors.white,
    borderRadius: radius.chip,
    padding: spacing.sm2,
  },
  pin: {
    width: PIN,
    height: PIN,
    borderRadius: radius.input,
    backgroundColor: colors.accentLight,
    alignItems: "center",
    justifyContent: "center",
  },
  name: { ...typography.rowTitle, color: colors.text, flex: 1 },
});
