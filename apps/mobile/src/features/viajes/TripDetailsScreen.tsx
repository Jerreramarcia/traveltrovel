import { colors, fonts, radius, spacing, Text } from "@app/ui";
import { useRouter } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text as NativeText, View } from "react-native";
import { FieldError, TextAction } from "../identidad";
import type { Trip } from "./api";
import { formatDateRange, tripPhase } from "./tripDates";
import { ActionRow, TripFrame, WithTrip } from "./ui";
import { useReopenTrip } from "./useTrips";

/** Ficha del viaje: nombre, fechas, destino y las acciones de editar, archivar y eliminar. */
export function TripDetailsScreen({ tripId }: { tripId: string }) {
  return <WithTrip tripId={tripId}>{(trip) => <Details trip={trip} />}</WithTrip>;
}

function Details({ trip }: { trip: Trip }) {
  const { t } = useTranslation();
  const router = useRouter();
  const reopen = useReopenTrip(trip.id);
  const [error, setError] = useState<string | null>(null);
  const phase = tripPhase(trip, new Date());
  const dates = formatDateRange(trip.startDate, trip.endDate);
  const status = trip.archived
    ? t("viajes.status.archived")
    : phase.status === "ongoing"
      ? t("viajes.status.ongoingDay", { day: phase.day, total: trip.dayCount })
      : phase.status === "upcoming"
        ? t("viajes.status.inDays", { count: phase.daysToStart ?? 0 })
        : t("viajes.status.past");
  const base = `/viajes/${trip.id}`;

  return (
    <TripFrame
      title={t("viajes.details.title")}
      exitLabel={t("viajes.details.back")}
      onExit={() => {
        router.back();
      }}
    >
      <TextAction
        label={t("viajes.details.edit")}
        onPress={() => {
          router.push(`${base}/editar`);
        }}
      />
      <View style={styles.hero}>
        <Text variant="heading">{trip.name}</Text>
        <NativeText style={styles.heroLine}>
          {dates} · {t("viajes.details.nights", { count: trip.dayCount - 1 })}
        </NativeText>
        <NativeText style={styles.heroLine}>
          {trip.destination.name} · {t("viajes.details.stops", { count: trip.stopCount })}
        </NativeText>
        <NativeText style={styles.status}>{status}</NativeText>
      </View>
      <ActionRow
        title={t("viajes.details.datesAndDestination")}
        body={`${trip.destination.name} · ${dates}`}
        onPress={() => {
          router.push(`${base}/editar`);
        }}
      />
      {trip.archived ? (
        <ActionRow
          title={t("viajes.details.reopen")}
          body={t("viajes.details.reopenBody")}
          onPress={() => {
            setError(null);
            void reopen().then((result) => {
              if (!result.ok) setError(t("viajes.details.reopenError"));
            });
          }}
        />
      ) : (
        <ActionRow
          title={t("viajes.details.archive")}
          body={t("viajes.details.archiveBody")}
          onPress={() => {
            router.push(`${base}/archivar`);
          }}
        />
      )}
      <ActionRow
        danger
        title={t("viajes.details.delete")}
        body={t("viajes.details.deleteBody")}
        onPress={() => {
          router.push(`${base}/eliminar`);
        }}
      />
      {error !== null ? <FieldError message={error} /> : null}
    </TripFrame>
  );
}

const styles = StyleSheet.create({
  hero: {
    gap: spacing.xs,
    padding: spacing.lg,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: "#FFFFFF",
  },
  heroLine: { fontFamily: fonts.body, fontSize: 14, color: colors.textSecondary },
  status: { fontFamily: fonts.body, fontSize: 13, fontWeight: "600", color: colors.accent },
});
