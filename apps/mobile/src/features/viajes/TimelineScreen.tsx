import { sumByCurrency } from "@app/shared";
import { colors, fonts, radius, spacing, Text } from "@app/ui";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text as NativeText, View } from "react-native";
import type { Trip } from "./api";
import { formatMoney } from "./format";
import { DayTabs, StopRow } from "./ItineraryParts";
import { formatDateRange } from "./tripDates";
import { TripFrame, WithTrip } from "./ui";

/** Timeline de un día: sus paradas con el traslado entre ellas y lo que cuesta, aproximado. */
export function TimelineScreen({ tripId, dayNumber }: { tripId: string; dayNumber: number }) {
  return (
    <WithTrip tripId={tripId}>{(trip) => <Timeline trip={trip} dayNumber={dayNumber} />}</WithTrip>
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
    <TripFrame
      title={trip.name}
      subtitle={`${trip.destination.name} · ${formatDateRange(trip.startDate, trip.endDate)}`}
      exitLabel={t("viajes.timeline.back")}
      onExit={() => {
        router.back();
      }}
    >
      <DayTabs
        dayCount={trip.dayCount}
        selected={day}
        onSelect={(next) => {
          router.replace(`${base}/dia/${String(next)}`);
        }}
      />
      <View style={{ gap: spacing.sm }}>
        {stops.length === 0 ? (
          <Text variant="secondary">{t("viajes.itinerary.emptyDay")}</Text>
        ) : (
          stops.map((stop) => (
            <StopRow
              key={stop.id}
              stop={stop}
              onPress={() => {
                router.push(`${base}/parada/${stop.id}`);
              }}
            />
          ))
        )}
      </View>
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
    </TripFrame>
  );
}

const styles = StyleSheet.create({
  budget: {
    gap: 2,
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.accentLight,
  },
  budgetLabel: { fontFamily: fonts.body, fontSize: 13, color: colors.textSecondary },
  budgetValue: { fontFamily: fonts.body, fontSize: 16, fontWeight: "700", color: colors.text },
});
