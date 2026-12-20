import { Button, colors, fonts, radius, spacing, Text } from "@app/ui";
import { useRouter } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text as NativeText, View } from "react-native";
import { FieldError, TextAction } from "../identidad";
import { StateScreen } from "../sistema";
import type { Stop, Trip } from "./api";
import { formatDuration, formatMoney, formatStopTime, formatTravel } from "./format";
import { DayTabs } from "./ItineraryParts";
import { openInMaps } from "./openInMaps";
import { StopForm } from "./StopForm";
import { TripFrame, WithTrip } from "./ui";
import { useDeleteStop, useMoveStop } from "./useTrips";

/** Tarjeta de una parada: sus datos, abrirla en Mapas, editarla, moverla de día o eliminarla. */
export function StopCardScreen({ tripId, stopId }: { tripId: string; stopId: string }) {
  return <WithTrip tripId={tripId}>{(trip) => <Card trip={trip} stopId={stopId} />}</WithTrip>;
}

function Card({ trip, stopId }: { trip: Trip; stopId: string }) {
  const { t } = useTranslation();
  const router = useRouter();
  const day = trip.days.find((d) => d.stops.some((s) => s.id === stopId));
  const stop = day?.stops.find((s) => s.id === stopId);
  if (day === undefined || stop === undefined) {
    return (
      <StateScreen
        kind="error"
        title={t("viajes.stop.notFoundTitle")}
        message={t("viajes.stop.notFoundBody")}
        primary={{
          label: t("viajes.stop.back"),
          onPress: () => {
            router.back();
          },
        }}
      />
    );
  }
  const index = day.stops.indexOf(stop);
  return <StopDetails trip={trip} stop={stop} index={index} total={day.stops.length} />;
}

function StopDetails({
  trip,
  stop,
  index,
  total,
}: {
  trip: Trip;
  stop: Stop;
  index: number;
  total: number;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const move = useMoveStop(trip.id);
  const remove = useDeleteStop(trip.id);
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<"open" | "move" | "delete" | null>(null);

  const time = formatStopTime(stop.startTime, stop.durationMinutes);
  const lines = [
    time,
    stop.durationMinutes === null ? null : formatDuration(stop.durationMinutes),
    stop.estimatedCost === null
      ? null
      : t("viajes.itinerary.approx", { amount: formatMoney(stop.estimatedCost) }),
  ].filter((line) => line !== null);

  const moveToDay = async (dayNumber: number) => {
    if (dayNumber === stop.dayNumber) return;
    setError(null);
    // Al final del día de destino: `index` es el índice final tras sacarla de su día.
    const target = trip.days.find((d) => d.dayNumber === dayNumber)?.stops.length ?? 0;
    const result = await move(stop.id, { dayNumber, index: target });
    if (!result.ok) setError("move");
  };

  const open = () => {
    setError(null);
    openInMaps({ name: stop.place.name, lat: stop.place.lat, lng: stop.place.lng }).catch(() => {
      setError("open");
    });
  };

  const confirmDelete = async () => {
    setError(null);
    const result = await remove(stop.id);
    if (result.ok) router.back();
    else setError("delete");
  };

  return (
    <TripFrame
      title={stop.place.name}
      subtitle={t("viajes.stop.position", { day: stop.dayNumber, index: index + 1, total })}
      exitLabel={t("viajes.stop.back")}
      onExit={() => {
        router.back();
      }}
    >
      {editing ? (
        <StopForm
          trip={trip}
          stop={stop}
          onSaved={() => {
            setEditing(false);
          }}
        />
      ) : (
        <>
          <View style={styles.card}>
            {lines.map((line) => (
              <NativeText key={line} style={styles.line}>
                {line}
              </NativeText>
            ))}
            {stop.place.address !== null ? (
              <NativeText style={styles.secondary}>{stop.place.address}</NativeText>
            ) : null}
            {stop.travelFromPrevious !== null ? (
              <NativeText style={styles.secondary}>
                {formatTravel(stop.travelFromPrevious)}
              </NativeText>
            ) : null}
            {stop.notes !== null ? (
              <NativeText style={styles.notes}>{stop.notes}</NativeText>
            ) : null}
          </View>
          <Button label={t("viajes.stop.openInMaps")} onPress={open} />
          <Button
            label={t("viajes.stop.edit")}
            variant="secondary"
            onPress={() => {
              setEditing(true);
            }}
          />
          {trip.dayCount > 1 ? (
            <View style={styles.moveDay}>
              <Text variant="secondary">{t("viajes.stop.moveDay")}</Text>
              <DayTabs
                dayCount={trip.dayCount}
                selected={stop.dayNumber}
                onSelect={(dayNumber) => {
                  void moveToDay(dayNumber);
                }}
              />
            </View>
          ) : null}
          {confirming ? (
            <View style={styles.moveDay}>
              <NativeText style={styles.line}>{t("viajes.stop.deleteQuestion")}</NativeText>
              <Button
                label={t("viajes.stop.deleteConfirm")}
                onPress={() => {
                  void confirmDelete();
                }}
              />
              <TextAction
                label={t("viajes.stop.deleteCancel")}
                onPress={() => {
                  setConfirming(false);
                }}
              />
            </View>
          ) : (
            <Button
              label={t("viajes.stop.delete")}
              variant="secondary"
              onPress={() => {
                setConfirming(true);
              }}
            />
          )}
          {error !== null ? <FieldError message={t(ERROR_KEYS[error])} /> : null}
        </>
      )}
    </TripFrame>
  );
}

const ERROR_KEYS = {
  open: "viajes.stop.openError",
  move: "viajes.stop.moveError",
  delete: "viajes.stop.deleteError",
} as const;

const styles = StyleSheet.create({
  card: {
    gap: spacing.xs,
    padding: spacing.lg,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: "#FFFFFF",
  },
  line: { fontFamily: fonts.body, fontSize: 15, fontWeight: "600", color: colors.text },
  secondary: { fontFamily: fonts.body, fontSize: 13, color: colors.textSecondary },
  notes: { fontFamily: fonts.body, fontSize: 14, color: colors.text, marginTop: spacing.sm },
  moveDay: { gap: spacing.sm },
});
