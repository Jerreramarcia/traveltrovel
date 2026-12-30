import { Button, colors, InfoList, spacing, typography } from "@app/ui";
import { useRouter } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text as NativeText } from "react-native";
import { useGoBack } from "../../navigation/useGoBack";
import { AuthScreen, FieldError, QueryErrorCard, RadioRow } from "../../ui";
import { isOrganizer, type Trip, WithTrip } from "../viajes";
import type { Traveler } from "./api";
import { roleLabel } from "./parts";
import { useLeaveTrip, useTravelers } from "./useGroup";

/**
 * «¿Salir de …?» (boceto 70). Quien viaja o solo ve, confirma. El organizador elige antes a su
 * sucesor entre los miembros con cuenta; si es el único con cuenta, no puede salir: se le manda a
 * eliminar el viaje. Los avisos de gastos del boceto son de otra fase y no se pintan.
 */
export function LeaveTripScreen({ tripId }: { tripId: string }) {
  return <WithTrip tripId={tripId}>{(trip) => <Leave trip={trip} />}</WithTrip>;
}

/** Puede organizar quien tiene cuenta y no eres tú (las personas sin cuenta, nunca). */
const canOrganize = (member: Traveler) => !member.isMe && member.role !== "guest";

function Leave({ trip }: { trip: Trip }) {
  const { t } = useTranslation();
  const router = useRouter();
  const goBack = useGoBack(`/viajes/${trip.id}/ficha`);
  const organizer = isOrganizer(trip);
  // Los viajeros solo hacen falta para elegir sucesor.
  const travelers = useTravelers(trip.id, { enabled: organizer });
  const leave = useLeaveTrip(trip.id);
  const [successorId, setSuccessorId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const candidates = (travelers.data?.members ?? []).filter(canOrganize);
  const onlyAccount = organizer && travelers.data !== undefined && candidates.length === 0;
  const successor = candidates.find((member) => member.participantId === successorId);

  async function submit() {
    setBusy(true);
    setError(null);
    const result = await leave(
      successor === undefined ? {} : { newOrganizerParticipantId: successor.participantId },
    );
    if (!result.ok) {
      setError(
        result.code === "ORGANIZER_MUST_TRANSFER"
          ? t("grupo.leave.mustTransfer")
          : result.code === "LAST_ACCOUNT_MEMBER"
            ? t("grupo.leave.onlyAccount")
            : t("grupo.leave.error"),
      );
      setBusy(false);
      return;
    }
    // La pila queda solo con la despedida: ninguna pantalla del viaje que dejas sigue montada.
    if (router.canDismiss()) router.dismissAll();
    router.replace({
      pathname: "/viajes/salido",
      params: { trip: trip.name, organizer: successor?.name ?? "" },
    });
  }

  const cancel = (
    <Button
      label={t("grupo.leave.cancel")}
      variant="secondary"
      onPress={() => {
        goBack();
      }}
    />
  );

  return (
    <AuthScreen
      label={t("grupo.leave.label")}
      onBack={goBack}
      title={t("grupo.leave.title", { trip: trip.name })}
      subtitle={
        onlyAccount
          ? t("grupo.leave.onlyAccount")
          : organizer
            ? t("grupo.leave.organizerLead")
            : t("grupo.leave.travelerLead")
      }
      gap={spacing.sm}
      footer={
        onlyAccount ? (
          <>
            <Button
              label={t("grupo.leave.delete")}
              onPress={() => {
                router.replace(`/viajes/${trip.id}/eliminar`);
              }}
            />
            {cancel}
          </>
        ) : (
          <>
            <Button
              label={t("grupo.leave.submit")}
              disabled={busy || (organizer && successor === undefined)}
              {...(organizer && successor === undefined
                ? { disabledReason: t("grupo.leave.needSuccessor") }
                : {})}
              onPress={() => {
                void submit();
              }}
            />
            {cancel}
          </>
        )
      }
    >
      {organizer && !onlyAccount ? (
        <>
          {candidates.map((member) => (
            <RadioRow
              key={member.participantId}
              label={t("grupo.leave.option", {
                name: member.name,
                role: roleLabel(t, member.role),
              })}
              checked={member.participantId === successorId}
              disabled={busy}
              onPress={() => {
                setSuccessorId(member.participantId);
              }}
            />
          ))}
          {candidates.length > 0 ? (
            <NativeText style={styles.hint}>{t("grupo.leave.optionHint")}</NativeText>
          ) : null}
          {travelers.isError ? (
            <QueryErrorCard
              message={t("grupo.section.error")}
              onRetry={() => {
                void travelers.refetch();
              }}
            />
          ) : null}
        </>
      ) : null}
      {onlyAccount ? null : (
        <>
          <InfoList items={[{ icon: "list", text: t("grupo.leave.stopSeeing") }]} />
          {error !== null ? <FieldError message={error} /> : null}
        </>
      )}
    </AuthScreen>
  );
}

const styles = StyleSheet.create({
  // El boceto separa más la nota de la tarjeta de abajo que de la opción de arriba.
  hint: { ...typography.captionSmall, color: colors.textSecondary, marginBottom: spacing.xs2 },
});
