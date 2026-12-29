import { Button, colors, radius, spacing, typography } from "@app/ui";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text as NativeText } from "react-native";
import { useGoBack } from "../../../navigation/useGoBack";
import { AuthScreen } from "../../../ui";
import { StateScreen } from "../../sistema";
import type { MyPlan } from "./api";
import { useMyPlans } from "./hooks";
import { stepHref } from "./steps";

/**
 * Entrada provisional a «Mis planes publicados»: la lista con su estado, para retomar un borrador.
 * La pantalla del boceto PlanesPublicados (ocultar, rechazos, versiones) es la tarea 16.
 */
export function MyPlansScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const goBack = useGoBack("/perfil");
  const query = useMyPlans();
  if (query.data === undefined) {
    return query.isError ? (
      <StateScreen
        kind="error"
        primary={{ label: t("state.retry"), onPress: () => void query.refetch() }}
      />
    ) : (
      <StateScreen kind="loading" />
    );
  }
  const statusOf = (plan: MyPlan) => t(`planes.publish.status.${plan.status}`);
  return (
    <AuthScreen
      label={t("planes.publish.mine.label")}
      onBack={goBack}
      gap={spacing.sm}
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
        <NativeText style={styles.status}>{t("planes.publish.mine.empty")}</NativeText>
      ) : null}
      {query.data.map((plan) => {
        const step = plan.draftStep;
        return (
          <Pressable
            key={plan.id}
            accessibilityRole="button"
            accessibilityLabel={`${plan.title}, ${statusOf(plan)}`}
            accessibilityState={{ disabled: step === null }}
            disabled={step === null}
            onPress={() => {
              if (step !== null) router.push(stepHref(plan.id, step));
            }}
            style={styles.row}
          >
            <NativeText style={styles.title}>{plan.title}</NativeText>
            <NativeText style={styles.status}>{statusOf(plan)}</NativeText>
          </Pressable>
        );
      })}
    </AuthScreen>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: spacing.xl * 2 + spacing.sm,
    justifyContent: "center",
    backgroundColor: colors.white,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.md2,
    paddingVertical: spacing.sm2,
  },
  title: { ...typography.rowTitle, color: colors.text },
  status: { ...typography.captionSmall, color: colors.textSecondary },
});
