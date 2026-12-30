import { Button, colors, InfoList, spacing, typography } from "@app/ui";
import { useRouter } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text as NativeText, View } from "react-native";
import { Checkbox, FieldError, TextAction } from "../../ui";
import { useGoBack } from "../../navigation/useGoBack";
import type { Trip } from "./api";
import { TripScreen, WithTrip } from "./ui";
import { useDeleteTrip } from "./useTrips";

/** Eliminar el viaje: se borra del todo, así que hay que marcar que se entiende. */
export function DeleteTripScreen({ tripId }: { tripId: string }) {
  return <WithTrip tripId={tripId}>{(trip) => <Confirm trip={trip} />}</WithTrip>;
}

function Confirm({ trip }: { trip: Trip }) {
  const { t } = useTranslation();
  const router = useRouter();
  const goBack = useGoBack(`/viajes/${trip.id}/ficha`);
  const remove = useDeleteTrip(trip.id);
  const [acknowledged, setAcknowledged] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setBusy(true);
    setError(null);
    const result = await remove();
    if (!result.ok) {
      setError(t("viajes.remove.error"));
      setBusy(false);
      return;
    }
    // La pila queda solo con la despedida: ninguna pantalla del viaje sigue montada.
    if (router.canDismiss()) router.dismissAll();
    router.replace({ pathname: "/viajes/eliminado", params: { name: trip.name } });
  }

  return (
    <TripScreen
      badge="trash"
      badgeTone="danger"
      anchor="top"
      label={t("viajes.remove.title")}
      title={t("viajes.remove.question", { name: trip.name })}
      subtitle={t("viajes.remove.lead")}
      gap={spacing.md}
      footer={
        <>
          <Button
            label={t("viajes.remove.submit")}
            disabled={!acknowledged || busy}
            {...(acknowledged ? {} : { disabledReason: t("viajes.remove.needAck") })}
            onPress={() => {
              void submit();
            }}
          />
          <Button
            label={t("viajes.remove.cancel")}
            variant="secondary"
            onPress={() => {
              goBack();
            }}
          />
        </>
      }
    >
      <InfoList items={[{ icon: "list", text: t("viajes.remove.item1") }]} />
      <Checkbox
        label={t("viajes.remove.acknowledge")}
        checked={acknowledged}
        onChange={setAcknowledged}
      />
      <View style={styles.prefer}>
        <NativeText style={styles.preferText}>{t("viajes.remove.prefer")}</NativeText>
        <TextAction
          size="small"
          label={t("viajes.remove.archiveInstead")}
          onPress={() => {
            router.replace(`/viajes/${trip.id}/archivar`);
          }}
        />
        <NativeText style={styles.preferText}>{t("viajes.remove.insteadSuffix")}</NativeText>
      </View>
      {error !== null ? <FieldError message={error} /> : null}
    </TripScreen>
  );
}

const styles = StyleSheet.create({
  prefer: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: spacing.xs },
  preferText: { ...typography.caption, color: colors.textBody },
});
