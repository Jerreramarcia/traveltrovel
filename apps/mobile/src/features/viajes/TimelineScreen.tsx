import { sumByCurrency } from "@app/shared";
import { colors, spacing, typography } from "@app/ui";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text as NativeText, View } from "react-native";
import type { Trip } from "./api";
import { formatMoney } from "./format";
import { DayTabs, StopList } from "./ItineraryParts";
import { formatDateRange } from "./tripDates";
import { TripScreen, WithTrip } from "./ui";

/** Timeline de un día: sus paradas con el traslado entre ellas y lo que cuesta, aproximado. */
export function TimelineScreen({ tripId, dayNumber }: { tripId: string; dayNumber: number }) {
  return (
    <WithTrip tripId={tripId} refreshable>
      {(trip) => <Timeline trip={trip} dayNumber={dayNumber} />}
    </WithTrip>
  );
}

function Timeline({ trip, dayNumber }: { trip: Trip; dayNumber: number }) {
  const { t } = useTranslation();
  const router = useRouter();
  const base = `/viajes/${trip.id}`;
  const day = Math.min(Math.max(dayNumber, 1), trip.dayCount);
  const stops = trip.days.find((d) => d.dayNumber === day)?.stops ?? [];
  const budget = sumByCurrency(stops.map((stop) => stop.estimatedCost));

  return (
    <TripScreen
      label={t("viajes.itinerary.title")}
      title={trip.name}
      titleSize="largeTitle"
      subtitle={`${trip.destination.name} · ${formatDateRange(trip.startDate, trip.endDate)}`}
      gap={spacing.md}
    >
      <DayTabs
        dayCount={trip.dayCount}
        selected={day}
        onSelect={(next) => {
          router.replace(`${base}/dia/${String(next)}`);
        }}
      />
      <StopList
        stops={stops}
        emptyText={t("viajes.itinerary.emptyDay")}
        onOpen={(stop) => {
          router.push(`${base}/parada/${stop.id}`);
        }}
      />
      {budget.length > 0 ? (
        <View style={styles.budget}>
          <NativeText style={styles.budgetLabel}>{t("viajes.timeline.budget")}</NativeText>
          <NativeText style={styles.budgetValue}>
            {budget
              .map((money) => t("viajes.itinerary.approx", { amount: formatMoney(money) }))
              .join(" + ")}
          </NativeText>
        </View>
      ) : null}
    </TripScreen>
  );
}

const styles = StyleSheet.create({
  budget: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md,
  },
  budgetLabel: { ...typography.caption, color: colors.textBody },
  budgetValue: { ...typography.labelSmall, flexShrink: 1, color: colors.textBody },
});
