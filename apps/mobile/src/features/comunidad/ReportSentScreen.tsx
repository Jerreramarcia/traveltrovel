import { Button, colors, typography } from "@app/ui";
import { useRouter } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text as NativeText } from "react-native";
import { useToast } from "../../lib/toast";
import { useGoBack } from "../../navigation/useGoBack";
import { AuthScreen, TextAction } from "../../ui";
import { getNetwork } from "../sinconexion";
import type { ReportTarget } from "./api";
import { useToggleHiddenCreator } from "./hooks";
import { type ReportSubject, WithReportSubject } from "./reportSubject";

/**
 * Denuncia enviada (boceto 62): «Gracias por avisarnos», «Dejar de ver planes de <autor>» (o «las
 * reseñas de <autor>» si era una reseña; nada si no tiene página, como los planes de la app),
 * «Volver al plan» (o «a la lista»), que lleva a la ficha del plan aunque lo denunciado fuera una
 * de sus fotos o reseñas, e «Ir al inicio». Nunca dice nada de quién más lo ha denunciado.
 */
export function ReportSentScreen({
  planId,
  target,
  targetId,
}: {
  planId: string | null;
  target: ReportTarget;
  targetId: string;
}) {
  return (
    <WithReportSubject target={target} targetId={targetId} planId={planId}>
      {(subject) => <Sent subject={subject} />}
    </WithReportSubject>
  );
}

function Sent({ subject }: { subject: ReportSubject }) {
  const { t } = useTranslation();
  const router = useRouter();
  const toast = useToast();
  const goBack = useGoBack(subject.backHref);
  const hide = useToggleHiddenCreator();
  const [hidden, setHidden] = useState(false);
  const profileId = subject.authorProfileId;
  const planId = subject.planId;
  const toThing =
    planId === null
      ? goBack
      : () => {
          router.dismissTo(`/planes/${planId}`);
        };

  const hideAuthor = async () => {
    if (profileId === null || hide.isPending) return;
    try {
      await hide.mutateAsync({ profileId, hidden: true });
      setHidden(true);
    } catch {
      toast.show({
        message: t(
          getNetwork().online ? "comunidad.reportSent.hideError" : "sinconexion.needsNetwork",
        ),
      });
    }
  };

  return (
    <AuthScreen
      label={t("comunidad.reportSent.label")}
      onBack={goBack}
      badge="check"
      title={t("comunidad.reportSent.title")}
      subtitle={t("comunidad.reportSent.body")}
      footer={
        <>
          <Button
            label={t(
              subject.target === "list"
                ? "comunidad.reportSent.backToList"
                : "comunidad.reportSent.backToPlan",
            )}
            onPress={toThing}
          />
          <Button
            label={t("comunidad.reportSent.home")}
            variant="secondary"
            onPress={() => {
              router.dismissTo("/descubrir");
            }}
          />
        </>
      }
    >
      {profileId === null ? null : hidden ? (
        <NativeText accessibilityRole="alert" style={styles.done}>
          {t("comunidad.reportSent.hidden", { name: subject.author })}
        </NativeText>
      ) : (
        <TextAction
          label={t(
            subject.target === "review"
              ? "comunidad.reportSent.hideReviews"
              : "comunidad.reportSent.hidePlans",
            { name: subject.author },
          )}
          size="label"
          block
          disabled={hide.isPending}
          onPress={() => {
            void hideAuthor();
          }}
        />
      )}
    </AuthScreen>
  );
}

const styles = StyleSheet.create({
  done: { ...typography.label, color: colors.textSecondary, textAlign: "center" },
});
