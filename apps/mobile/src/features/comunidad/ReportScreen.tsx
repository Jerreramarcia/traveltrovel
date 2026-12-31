import { Button, colors, spacing, typography } from "@app/ui";
import { type Href, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text as NativeText } from "react-native";
import { useConfirmDiscard } from "../../navigation/useConfirmDiscard";
import { useGoBack } from "../../navigation/useGoBack";
import { AuthScreen, FieldError, RadioRow, TextField } from "../../ui";
import { needAccountHref, useIsGuest } from "../planes";
import { ApiFailure } from "../viajes";
import type { CreateReportInput, ReportTarget } from "./api";
import { useReport } from "./hooks";
import { REPORT_REASONS, reasonLabel } from "./reportOptions";
import { type ReportSubject, WithReportSubject } from "./reportSubject";

/** «Cuéntanos más (opcional)»: el tope de la API. */
const TEXT_MAX = 500;

type Props = {
  /** El plan de la cosa (el propio plan, el de la foto o el de la reseña); `null` en una lista. */
  planId: string | null;
  target: ReportTarget;
  targetId: string;
};

/**
 * Denunciar (boceto 61): el título según la cosa («Denunciar este plan», «… foto», «… reseña» o
 * «… lista»), la línea con la cosa y su autor, sus motivos, «Cuéntanos más (opcional)» y el texto
 * del spec. «Enviar denuncia» está apagado sin motivo; al enviar, Denuncia enviada ocupa su sitio.
 * Salir con algo elegido o escrito pregunta antes. Solo con cuenta: sin ella, lleva a «Crea tu
 * cuenta». Repetir una denuncia no suma: la API devuelve la misma.
 */
export function ReportScreen({ planId, target, targetId }: Props) {
  const router = useRouter();
  const guest = useIsGuest();
  useEffect(() => {
    if (!guest) return;
    router.replace(
      planId === null ? "/necesitas-cuenta?accion=denunciar" : needAccountHref(planId, "denunciar"),
    );
  }, [guest, planId, router]);
  if (guest) return null;
  return (
    <WithReportSubject target={target} targetId={targetId} planId={planId}>
      {(subject) => <Report subject={subject} />}
    </WithReportSubject>
  );
}

/** Denuncia enviada, en el sitio de Denunciar: la de una lista vive junto a la lista. */
export const reportSentHref = (subject: Pick<ReportSubject, "target" | "targetId" | "planId">) =>
  (subject.target === "list" || subject.planId === null
    ? `/listas/${subject.targetId}/denuncia-enviada`
    : `/planes/${subject.planId}/denuncia-enviada?target=${subject.target}&id=${subject.targetId}`) as Href;

/** Une dos frases sin repetir el punto de un nombre que ya acaba en él («Marta R.»). */
const sentences = (first: string, second: string) =>
  `${first}${first.endsWith(".") ? "" : "."} ${second}`;

function errorKey(failure: unknown) {
  if (failure instanceof ApiFailure) {
    if (failure.code === "RATE_LIMITED") return "comunidad.report.errors.rateLimited" as const;
    if (failure.status === 404) return "comunidad.report.errors.gone" as const;
    if (failure.status === 0) return "sinconexion.needsNetwork" as const;
  }
  return "comunidad.report.errors.generic" as const;
}

function Report({ subject }: { subject: ReportSubject }) {
  const { t } = useTranslation();
  const router = useRouter();
  const goBack = useGoBack(subject.backHref);
  const report = useReport();
  const [reason, setReason] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const { dialog, allowLeave } = useConfirmDiscard(reason !== null || text.trim() !== "", "report");
  const { target } = subject;

  const send = async () => {
    if (reason === null || report.isPending) return;
    setError(null);
    const trimmed = text.trim();
    // El motivo sale de los de su tipo: la unión de la API lo pide junto a su `targetType`.
    const input = {
      targetType: target,
      targetId: subject.targetId,
      ...(target === "list" || subject.planId === null ? {} : { planId: subject.planId }),
      reason,
      text: trimmed === "" ? null : trimmed,
    } as CreateReportInput;
    try {
      await report.mutateAsync(input);
      allowLeave();
      router.replace(reportSentHref(subject));
    } catch (failure) {
      setError(t(errorKey(failure)));
    }
  };

  return (
    <AuthScreen
      label={t("comunidad.report.label")}
      onBack={goBack}
      title={t(`comunidad.report.titles.${target}`)}
      subtitle={sentences(
        t(`comunidad.report.lines.${target}`, { title: subject.title, author: subject.author }),
        t(`comunidad.report.questions.${target}`),
      )}
      gap={spacing.sm}
      footer={
        <Button
          label={t("comunidad.report.send")}
          disabled={reason === null}
          loading={report.isPending}
          disabledReason={reason === null ? t("comunidad.report.needReason") : undefined}
          onPress={() => {
            void send();
          }}
        />
      }
    >
      {REPORT_REASONS[target].map((one) => (
        <RadioRow
          key={one}
          label={reasonLabel(t, target, one)}
          checked={reason === one}
          onPress={() => {
            setReason(one);
          }}
        />
      ))}
      <TextField
        label={t("comunidad.report.more")}
        placeholder={t("comunidad.report.placeholder")}
        value={text}
        onChangeText={setText}
        multiline
        maxLength={TEXT_MAX}
      />
      <NativeText style={styles.note}>{t("comunidad.report.anonymous")}</NativeText>
      {error === null ? null : <FieldError message={error} />}
      {dialog}
    </AuthScreen>
  );
}

const styles = StyleSheet.create({
  note: { ...typography.caption, color: colors.textSecondary },
});
