import {
  LargeTitle,
  layout,
  SegmentedTabs,
  spacing,
  Text,
  TripCard,
  useTabBarClearance,
} from "@app/ui";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { ScrollView, StyleSheet, View } from "react-native";
import { useState } from "react";
import { usePullToRefresh, useRefetchOnFocus } from "../../lib/refresh";
import { AppRefreshControl } from "../../ui";
import { StateScreen } from "../sistema";
import type { TripSummary } from "./api";
import { formatDateRange, tripPhase } from "./tripDates";
import { tripBadge } from "./tripBadge";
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
  const clearance = useTabBarClearance();
  const { refetch } = query;
  const refresh = usePullToRefresh([refetch]);
  // Sin cancelar una petición en curso (p. ej. la de tras crear un viaje).
  useRefetchOnFocus(() => refetch({ cancelRefetch: false }));

  if (query.data === undefined) {
    return query.isError ? (
      <QueryFailure
        error={query.error}
        tabs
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
      <LargeTitle
        title={t("viajes.list.title")}
        {...(trips.length > 0
          ? { action: { label: t("viajes.list.newTrip"), icon: "plus" as const, onPress: addTrip } }
          : {})}
      />
      {trips.length === 0 ? (
        <ScrollView
          testID="trips-scroll"
          contentContainerStyle={{ paddingBottom: clearance }}
          refreshControl={<AppRefreshControl {...refresh} />}
        >
          <TripsEmptyState onAdd={addTrip} />
        </ScrollView>
      ) : (
        <>
          {/* Con cuatro pestañas el boceto (tres) no cabe en un móvil estrecho: la fila se desplaza. */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.tabs}
            keyboardShouldPersistTaps="handled"
          >
            <SegmentedTabs
              items={TABS.map((value) => ({ value, label: t(`viajes.list.tabs.${value}`) }))}
              value={tab}
              onChange={setTab}
            />
          </ScrollView>
          <ScrollView
            testID="trips-scroll"
            contentContainerStyle={[styles.list, { paddingBottom: clearance }]}
            refreshControl={<AppRefreshControl {...refresh} />}
          >
            {groups[tab].length === 0 ? <Text variant="secondary">{t(EMPTY_KEY[tab])}</Text> : null}
            {groups[tab].map((trip) => (
              <TripItem
                key={trip.id}
                trip={trip}
                onPress={() => {
                  router.push(`/viajes/${trip.id}`);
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

function TripItem({ trip, onPress }: { trip: TripSummary; onPress: () => void }) {
  const { t } = useTranslation();
  const badge = tripBadge(t, trip);
  const dates = formatDateRange(trip.startDate, trip.endDate);
  return (
    <TripCard
      testID="trip-card"
      id={trip.id}
      title={trip.name}
      dates={dates}
      badge={badge}
      accessibilityLabel={`${trip.name}, ${dates}, ${badge.label}`}
      onPress={onPress}
    />
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  // Sin altura propia: solo lo que ocupan las pestañas.
  tabs: { flexGrow: 0, flexShrink: 0, marginBottom: spacing.md },
  list: { gap: layout.tripCardGap },
});
