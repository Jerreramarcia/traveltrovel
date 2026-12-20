import { Button, Text } from "@app/ui";
import { useRouter } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text as NativeText, View } from "react-native";
import { colors, fonts, spacing } from "@app/ui";
import { Checkbox, FieldError, TextAction } from "../identidad";
import type { Trip } from "./api";
import { TripFrame, WithTrip } from "./ui";
import { useDeleteTrip } from "./useTrips";

/** Eliminar el viaje: se borra del todo, así que hay que marcar que se entiende. */
export function DeleteTripScreen({ tripId }: { tripId: string }) {
  return <WithTrip tripId={tripId}>{(trip) => <Confirm trip={trip} />}</WithTrip>;
}

function Confirm({ trip }: { trip: Trip }) {
  const { t } = useTranslation();
  const router = useRouter();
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
    <TripFrame
      title={t("viajes.remove.question", { name: trip.name })}
      subtitle={t("viajes.remove.lead")}
      exitLabel={t("viajes.remove.cancel")}
      onExit={() => {
        router.back();
      }}
    >
      <Text>• {t("viajes.remove.item1")}</Text>
      <Checkbox
        label={t("viajes.remove.acknowledge")}
        checked={acknowledged}
        onChange={setAcknowledged}
      />
      <View style={styles.prefer}>
        <NativeText style={styles.preferText}>{t("viajes.remove.prefer")}</NativeText>
        <TextAction
          label={t("viajes.remove.archiveInstead")}
          onPress={() => {
            router.replace(`/viajes/${trip.id}/archivar`);
          }}
        />
        <NativeText style={styles.preferText}>{t("viajes.remove.insteadSuffix")}</NativeText>
      </View>
      {error !== null ? <FieldError message={error} /> : null}
      <Button
        label={t("viajes.remove.submit")}
        disabled={!acknowledged || busy}
        onPress={() => {
          void submit();
        }}
      />
    </TripFrame>
  );
}

const styles = StyleSheet.create({
  prefer: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: spacing.xs },
  preferText: { fontFamily: fonts.body, fontSize: 15, color: colors.textSecondary },
});
