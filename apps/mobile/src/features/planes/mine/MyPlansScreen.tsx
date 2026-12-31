import { Button, CircleIconButton, colors, radius, spacing, typography } from "@app/ui";
import { useRouter } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text as NativeText, View } from "react-native";
import { useGoBack } from "../../../navigation/useGoBack";
import { AuthScreen, TextAction } from "../../../ui";
import { NeedsNetwork, OfflineBanner, useIsOnline } from "../../sinconexion";
import { StateScreen } from "../../sistema";
import type { MyPlan } from "../publish/api";
import { Confirm } from "../publish/Confirm";
import { useMyPlans } from "../publish/hooks";
import { stepHref } from "../publish/steps";
import { usePlanActions } from "./hooks";
import { ActionError, PlanRow } from "./parts";
import { badgeOf, lineOf } from "./state";

/**
 * «Mis planes publicados» (boceto PlanesPublicados), sin ventas. Un borrador se retoma donde se
 * quedó y se puede eliminar; los demás abren su pantalla.
 */
export function MyPlansScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const goBack = useGoBack("/perfil");
  const online = useIsOnline();
  const query = useMyPlans();
  if (query.data === undefined) {
    const retry = { label: t("state.retry"), onPress: () => void query.refetch() };
    // Sin red la petición queda en pausa: no hay nada que esperar.
    if (!online) return <StateScreen kind="offline" primary={retry} />;
    return query.isError ? (
      <StateScreen kind="error" primary={retry} />
    ) : (
      <StateScreen kind="loading" />
    );
  }
  return (
    <AuthScreen
      label={t("planes.publish.mine.label")}
      title={t("planes.mine.title")}
      titleSize="largeTitle"
      subtitle={t("planes.mine.subtitle")}
      onBack={goBack}
      gap={spacing.sm}
      notice={<OfflineBanner />}
      footer={
        <Button
          label={t("planes.publish.mine.create")}
          onPress={() => {
            router.push("/publicar");
          }}
        />
      }
    >
      {query.data.length === 0 ? (
        <NativeText style={styles.note}>{t("planes.publish.mine.empty")}</NativeText>
      ) : null}
      {query.data.map((plan) => (
        <Entry key={plan.id} plan={plan} />
      ))}
      {query.data.some((plan) => plan.status === "hidden") ? (
        <NativeText style={styles.note}>{t("planes.mine.hiddenNote")}</NativeText>
      ) : null}
    </AuthScreen>
  );
}

function Entry({ plan }: { plan: MyPlan }) {
  const { t } = useTranslation();
  const router = useRouter();
  const online = useIsOnline();
  const actions = usePlanActions(plan.id);
  const [deleting, setDeleting] = useState(false);
  const draft = plan.status === "draft";
  const line = lineOf(t, plan);
  return (
    <View style={styles.entry}>
      <View style={styles.card}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${plan.title}, ${line}, ${badgeOf(t, plan).label}`}
          onPress={() => {
            router.push(draft ? stepHref(plan.id, plan.draftStep ?? 2) : `/mis-planes/${plan.id}`);
          }}
          style={styles.open}
        >
          <PlanRow plan={plan} line={line} size={THUMB} />
        </Pressable>
        {draft ? (
          <CircleIconButton
            icon="trash"
            accessibilityLabel={t("planes.mine.deleteDraft", { title: plan.title })}
            onPress={() => {
              setDeleting(true);
            }}
          />
        ) : null}
      </View>
      {plan.status === "removed" ? (
        <TextAction
          block
          size="label"
          label={t("planes.mine.rejected.rules")}
          onPress={() => {
            router.push("/mis-planes/normas");
          }}
        />
      ) : null}
      {deleting ? (
        <>
          <Confirm
            title={t("planes.mine.deleteTitle")}
            body={t("planes.mine.deleteBody")}
            confirm={t("planes.mine.deleteConfirm")}
            disabled={!online || actions.busy}
            onConfirm={() => void actions.remove()}
            onCancel={() => {
              setDeleting(false);
            }}
          />
          <NeedsNetwork />
          <ActionError status={actions.failed} />
        </>
      ) : null}
    </View>
  );
}

// Portada de cada fila (56 en el boceto).
const THUMB = 56;

const styles = StyleSheet.create({
  entry: { gap: spacing.sm },
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    backgroundColor: colors.white,
    borderRadius: radius.chip,
    padding: spacing.sm2,
  },
  open: { flex: 1 },
  note: { ...typography.captionSmall, color: colors.textSecondary },
});
