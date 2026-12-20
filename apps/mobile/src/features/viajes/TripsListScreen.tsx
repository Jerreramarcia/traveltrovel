import { Button, colors, fonts, radius, spacing, Text } from "@app/ui";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { Pressable, ScrollView, StyleSheet, Text as NativeText, View } from "react-native";
import { useState } from "react";
import { StateScreen } from "../sistema";
import type { TripSummary } from "./api";
import { formatDateRange, tripPhase } from "./tripDates";
import { TripsEmptyState } from "./TripsEmptyState";
import { QueryFailure } from "./ui";
import { useTrips } from "./useTrips";

type Tab = "all" | "upcoming" | "past" | "archived";
const TABS: readonly Tab[] = ["all", "upcoming", "past", "archived"];

/** Mis viajes: En curso y próximos, pasados y archivados, cada uno en su pestaña. */
export function TripsListScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const query = useTrips();
  const [tab, setTab] = useState<Tab>("all");

  if (query.data === undefined) {
    return query.isError ? (
      <QueryFailure
        error={query.error}
        onRetry={() => {
          void query.refetch();
        }}
      />
    ) : (
      <StateScreen kind="loading" />
    );
  }
  const addTrip = () => {
    router.push("/viajes/nuevo");
  };
  const trips = query.data;
  const groups = groupTrips(trips, new Date());

  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        <View style={styles.title}>
          <Text variant="heading">{t("viajes.list.title")}</Text>
        </View>
        {trips.length > 0 ? (
          <Button label={t("viajes.list.newTrip")} variant="secondary" onPress={addTrip} />
        ) : null}
      </View>
      {trips.length === 0 ? (
        <TripsEmptyState onAdd={addTrip} />
      ) : (
        <>
          <View accessibilityRole="tablist" style={styles.tabs}>
            {TABS.map((value) => (
              <Pressable
                key={value}
                accessibilityRole="tab"
                accessibilityLabel={t(`viajes.list.tabs.${value}`)}
                accessibilityState={{ selected: tab === value }}
                onPress={() => {
                  setTab(value);
                }}
                style={[styles.tab, tab === value && styles.tabSelected]}
              >
                <NativeText style={[styles.tabLabel, tab === value && styles.tabLabelSelected]}>
                  {t(`viajes.list.tabs.${value}`)}
                </NativeText>
              </Pressable>
            ))}
          </View>
          <ScrollView contentContainerStyle={styles.list}>
            {groups[tab].length === 0 ? <Text variant="secondary">{t(EMPTY_KEY[tab])}</Text> : null}
            {groups[tab].map((trip) => (
              <TripCard
                key={trip.id}
                trip={trip}
                onPress={() => {
                  // La tarea 9 cambia este destino por el itinerario del viaje.
                  router.push(`/viajes/${trip.id}/ficha`);
                }}
              />
            ))}
          </ScrollView>
        </>
      )}
    </View>
  );
}

const EMPTY_KEY = {
  all: "viajes.list.emptyAll",
  upcoming: "viajes.list.emptyUpcoming",
  past: "viajes.list.emptyPast",
  archived: "viajes.list.emptyArchived",
} as const;

function groupTrips(trips: TripSummary[], now: Date): Record<Tab, TripSummary[]> {
  const upcoming: { trip: TripSummary; ongoing: boolean }[] = [];
  const past: TripSummary[] = [];
  const archived: TripSummary[] = [];
  for (const trip of trips) {
    if (trip.archived) archived.push(trip);
    else {
      // El estado sale de la zona del viaje, no de la del teléfono.
      const { status } = tripPhase(trip, now);
      if (status === "past") past.push(trip);
      else upcoming.push({ trip, ongoing: status === "ongoing" });
    }
  }
  upcoming.sort(
    (a, b) =>
      Number(b.ongoing) - Number(a.ongoing) || a.trip.startDate.localeCompare(b.trip.startDate),
  );
  const newestFirst = (a: TripSummary, b: TripSummary) => b.endDate.localeCompare(a.endDate);
  const current = upcoming.map((entry) => entry.trip);
  const finished = past.sort(newestFirst);
  return {
    // Sin archivados: en curso, próximos y, al final, los pasados.
    all: [...current, ...finished],
    upcoming: current,
    past: finished,
    archived: archived.sort(newestFirst),
  };
}

function TripCard({ trip, onPress }: { trip: TripSummary; onPress: () => void }) {
  const { t } = useTranslation();
  const phase = tripPhase(trip, new Date());
  const badge = trip.archived
    ? t("viajes.status.archived")
    : phase.status === "ongoing"
      ? t("viajes.status.ongoingDay", { day: phase.day, total: trip.dayCount })
      : phase.status === "upcoming"
        ? t("viajes.status.inDays", { count: phase.daysToStart ?? 0 })
        : t("viajes.status.past");
  const dates = formatDateRange(trip.startDate, trip.endDate);
  return (
    <Pressable
      testID="trip-card"
      accessibilityRole="button"
      accessibilityLabel={`${trip.name}, ${dates}, ${badge}`}
      onPress={onPress}
      style={styles.card}
    >
      <NativeText style={styles.cardTitle}>{trip.name}</NativeText>
      <NativeText style={styles.cardDates}>{dates}</NativeText>
      <NativeText style={[styles.badge, phase.status === "ongoing" && styles.badgeOngoing]}>
        {badge}
      </NativeText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, gap: spacing.lg },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  title: { flex: 1 },
  tabs: { flexDirection: "row", gap: spacing.sm },
  tab: {
    minHeight: 40,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
  },
  tabSelected: { backgroundColor: colors.accent, borderColor: colors.accent },
  tabLabel: { fontFamily: fonts.body, fontSize: 14, fontWeight: "600", color: colors.text },
  tabLabelSelected: { color: "#FFFFFF" },
  list: { gap: spacing.md, paddingBottom: spacing.xl },
  card: {
    gap: spacing.xs,
    padding: spacing.lg,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: "#FFFFFF",
  },
  cardTitle: { fontFamily: fonts.heading, fontSize: 19, color: colors.text },
  cardDates: { fontFamily: fonts.body, fontSize: 14, color: colors.textSecondary },
  badge: { fontFamily: fonts.body, fontSize: 13, fontWeight: "600", color: colors.textSecondary },
  badgeOngoing: { color: colors.accent },
});
