import { Button, colors, fonts, spacing, Text } from "@app/ui";
import { useRouter } from "expo-router";
import { useRef, useState } from "react";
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

  // Movimientos en vuelo: mientras haya alguno no se cambia de día ni se pinta otro orden que el provisional.
  const pending = useRef(0);
  const current = dragged ?? stops;

  const drop = async (from: number, to: number) => {
    const stop = current[from];
    if (stop === undefined || from === to || to < 0 || to >= current.length) return;
    setError(false);
    const next = [...current];
    next.splice(from, 1);
    next.splice(to, 0, stop);
    setDragged(next);
    pending.current += 1;
    // `to` es el índice final en el día, justo lo que espera la API; ella decide si la parada
    // conserva su hora. Los movimientos salen en paralelo y el servidor puede aplicarlos en
    // cualquier orden: la vista (`dragged`) se mantiene hasta la última respuesta, y entonces se
    // corrige sola con el itinerario que devuelve el servidor.
    const result = await move(stop.id, { dayNumber: day, index: to });
    pending.current -= 1;
    if (!result.ok) setError(true);
    if (pending.current === 0) setDragged(null);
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
      <DayTabs
        dayCount={trip.dayCount}
        selected={day}
        onSelect={(next) => {
          if (pending.current === 0) setDay(next);
        }}
      />
      {error ? <FieldError message={t("viajes.itinerary.moveError")} /> : null}
      <DraggableFlatList
        containerStyle={styles.list}
        contentContainerStyle={styles.listContent}
        data={current}
        keyExtractor={(stop) => stop.id}
        onDragEnd={({ from, to }) => {
          void drop(from, to);
        }}
        renderItem={({ item, drag, getIndex }) => (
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
                accessibilityActions={[
                  { name: "moveUp", label: t("viajes.itinerary.moveUp") },
                  { name: "moveDown", label: t("viajes.itinerary.moveDown") },
                ]}
                onAccessibilityAction={(event) => {
                  const index = getIndex() ?? 0;
                  const name = event.nativeEvent.actionName;
                  if (name === "moveUp") void drop(index, index - 1);
                  if (name === "moveDown") void drop(index, index + 1);
                }}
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
