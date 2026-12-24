import {
  borderWidth,
  colors,
  controlHeight,
  Icon,
  iconSize,
  radius,
  ScreenHeader,
  spacing,
  typography,
  opacity,
} from "@app/ui";
import { useRouter } from "expo-router";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text as NativeText, View } from "react-native";
import DraggableFlatList from "react-native-draggable-flatlist";
import { FieldError } from "../../ui";
import { useGoBack } from "../../navigation/useGoBack";
import { NeedsNetwork, useIsOnline } from "../sinconexion";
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
  const goBack = useGoBack(`/viajes/${trip.id}`);
  const move = useMoveStop(trip.id);
  const [day, setDay] = useState(() => initialDay(trip));
  // Orden provisional mientras el servidor responde; al llegar el viaje se pinta lo que devuelve.
  const [dragged, setDragged] = useState<Stop[] | null>(null);
  const [error, setError] = useState(false);
  const stops = trip.days.find((d) => d.dayNumber === day)?.stops ?? [];
  const base = `/viajes/${trip.id}`;
  // Añadir paradas necesita red.
  const online = useIsOnline();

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
      <View style={styles.top}>
        <ScreenHeader
          title={t("viajes.itinerary.editTitle")}
          plainTitle
          backLabel={t("settings.back")}
          onBack={() => {
            goBack();
          }}
          action={{
            label: t("viajes.itinerary.done"),
            filled: true,
            onPress: () => {
              goBack();
            },
          }}
        />
        <NativeText accessibilityRole="header" style={styles.title}>
          {trip.name} · {formatDateRange(trip.startDate, trip.endDate)}
        </NativeText>
        <NativeText style={styles.lead}>{t("viajes.itinerary.editLead")}</NativeText>
        <DayTabs
          variant="pills"
          dayCount={trip.dayCount}
          selected={day}
          onSelect={(next) => {
            if (pending.current === 0) setDay(next);
          }}
        />
      </View>
      {error ? (
        <View style={styles.error}>
          <FieldError message={t("viajes.itinerary.moveError")} />
        </View>
      ) : null}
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
                <Icon name="grip" size={iconSize.back} color={colors.textSecondary} />
              </Pressable>
            }
          />
        )}
        ListFooterComponent={
          <View style={styles.footer}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("viajes.itinerary.addStop")}
              {...(online ? {} : { accessibilityHint: t("sinconexion.needsNetwork") })}
              accessibilityState={{ disabled: !online }}
              disabled={!online}
              onPress={() => {
                router.push(`${base}/sitio?dia=${String(day)}`);
              }}
              style={[styles.add, !online && styles.disabled]}
            >
              <Icon name="plus" size={iconSize.text} color={colors.textBody} />
              <NativeText style={styles.addLabel}>{t("viajes.itinerary.addStop")}</NativeText>
            </Pressable>
            <NeedsNetwork />
          </View>
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  top: { paddingHorizontal: spacing.lg3, paddingTop: spacing.lg3 },
  title: { ...typography.title, color: colors.text, marginBottom: spacing.xs },
  lead: { ...typography.secondary, color: colors.textBody, marginBottom: spacing.sm2 },
  error: { paddingHorizontal: spacing.lg3, paddingTop: spacing.sm },
  list: { flex: 1 },
  listContent: {
    paddingHorizontal: spacing.lg3,
    paddingTop: spacing.md,
    paddingBottom: spacing.xl,
  },
  handle: {
    width: 36,
    minHeight: controlHeight.min,
    alignItems: "center",
    justifyContent: "center",
  },
  add: {
    minHeight: controlHeight.default,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    marginTop: spacing.xs,
    borderRadius: radius.sm,
    borderWidth: borderWidth.strong,
    borderStyle: "dashed",
    borderColor: colors.borderInput,
  },
  addLabel: { ...typography.label, color: colors.textBody },
  footer: { gap: spacing.xs2 },
  disabled: { opacity: opacity.disabled },
});
