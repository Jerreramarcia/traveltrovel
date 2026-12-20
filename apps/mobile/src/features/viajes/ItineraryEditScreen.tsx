import { Button, colors, fonts, spacing, Text } from "@app/ui";
import { useRouter } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text as NativeText, View } from "react-native";
import DraggableFlatList from "react-native-draggable-flatlist";
import { FieldError } from "../identidad";
import type { Stop, Trip } from "./api";
import { DayTabs, initialDay, StopRow } from "./ItineraryParts";
import { formatDateRange } from "./tripDates";
import { WithTrip } from "./ui";
import { useMoveStop } from "./useTrips";

/** Editor del itinerario: añadir paradas y reordenarlas arrastrando dentro de su día. */
export function ItineraryEditScreen({ tripId }: { tripId: string }) {
  return <WithTrip tripId={tripId}>{(trip) => <Editor trip={trip} />}</WithTrip>;
}

function Editor({ trip }: { trip: Trip }) {
  const { t } = useTranslation();
  const router = useRouter();
  const move = useMoveStop(trip.id);
  const [day, setDay] = useState(() => initialDay(trip));
  // Orden provisional mientras el servidor responde; al llegar el viaje se pinta lo que devuelve.
  const [dragged, setDragged] = useState<Stop[] | null>(null);
  const [error, setError] = useState(false);
  const stops = trip.days.find((d) => d.dayNumber === day)?.stops ?? [];
  const base = `/viajes/${trip.id}`;

  const drop = async (from: number, to: number) => {
    const stop = stops[from];
    if (stop === undefined || from === to) return;
    setError(false);
    const next = [...stops];
    next.splice(from, 1);
    next.splice(to, 0, stop);
    setDragged(next);
    // `to` es el índice final en el día, justo lo que espera la API; ella decide si la parada
    // conserva su hora.
    const result = await move(stop.id, { dayNumber: day, index: to });
    setDragged(null);
    if (!result.ok) setError(true);
  };

  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        <View style={styles.title}>
          <Text variant="heading">{t("viajes.itinerary.editTitle")}</Text>
          <Text variant="secondary">
            {trip.name} · {formatDateRange(trip.startDate, trip.endDate)}
          </Text>
        </View>
        <Button
          label={t("viajes.itinerary.done")}
          onPress={() => {
            router.back();
          }}
        />
      </View>
      <Text variant="secondary">{t("viajes.itinerary.editLead")}</Text>
      <DayTabs dayCount={trip.dayCount} selected={day} onSelect={setDay} />
      {error ? <FieldError message={t("viajes.itinerary.moveError")} /> : null}
      <DraggableFlatList
        containerStyle={styles.list}
        contentContainerStyle={styles.listContent}
        data={dragged ?? stops}
        keyExtractor={(stop) => stop.id}
        onDragEnd={({ from, to }) => {
          void drop(from, to);
        }}
        renderItem={({ item, drag }) => (
          <StopRow
            stop={item}
            onPress={() => {
              router.push(`${base}/parada/${item.id}`);
            }}
            handle={
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("viajes.itinerary.reorder")}
                onPressIn={drag}
                hitSlop={8}
                style={styles.handle}
              >
                <NativeText style={styles.handleIcon}>≡</NativeText>
              </Pressable>
            }
          />
        )}
        ListFooterComponent={
          <Button
            label={t("viajes.itinerary.addStop")}
            variant="secondary"
            onPress={() => {
              router.push(`${base}/sitio?dia=${String(day)}`);
            }}
          />
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, gap: spacing.md, padding: spacing.xl, backgroundColor: colors.background },
  header: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: spacing.md,
  },
  title: { flex: 1, gap: spacing.xs },
  list: { flex: 1 },
  listContent: { gap: spacing.sm, paddingBottom: spacing.xl },
  handle: { minWidth: 48, minHeight: 48, alignItems: "center", justifyContent: "center" },
  handleIcon: { fontFamily: fonts.body, fontSize: 22, color: colors.textSecondary },
});
