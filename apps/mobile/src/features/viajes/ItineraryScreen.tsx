import { Button, spacing, Text } from "@app/ui";
import { useRouter } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { TextAction } from "../identidad";
import type { Trip } from "./api";
import { DayTabs, initialDay, PlanTodayTabs, StopRow } from "./ItineraryParts";
import { formatDateRange, tripPhase } from "./tripDates";
import { TripFrame, WithTrip } from "./ui";

/** Itinerario del viaje en lectura: una pestaña por día y sus paradas en orden. */
export function ItineraryScreen({ tripId }: { tripId: string }) {
  return <WithTrip tripId={tripId}>{(trip) => <Itinerary trip={trip} />}</WithTrip>;
}

function Itinerary({ trip }: { trip: Trip }) {
  const { t } = useTranslation();
  const router = useRouter();
  const [day, setDay] = useState(() => initialDay(trip));
  const stops = trip.days.find((d) => d.dayNumber === day)?.stops ?? [];
  const base = `/viajes/${trip.id}`;

  return (
    <TripFrame
      title={trip.name}
      subtitle={`${trip.destination.name} · ${formatDateRange(trip.startDate, trip.endDate)}`}
      exitLabel={t("viajes.itinerary.back")}
      onExit={() => {
        router.back();
      }}
    >
      {tripPhase(trip, new Date()).status === "ongoing" ? (
        <PlanTodayTabs
          onToday={() => {
            router.push(`${base}/hoy`);
          }}
        />
      ) : null}
      <DayTabs dayCount={trip.dayCount} selected={day} onSelect={setDay} />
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
      <TextAction
        label={t("viajes.itinerary.viewTimeline")}
        onPress={() => {
          router.push(`${base}/dia/${String(day)}`);
        }}
      />
      <Button
        label={t("viajes.itinerary.edit")}
        variant="secondary"
        onPress={() => {
          router.push(`${base}/itinerario`);
        }}
      />
      <TextAction
        label={t("viajes.itinerary.ficha")}
        onPress={() => {
          router.push(`${base}/ficha`);
        }}
      />
    </TripFrame>
  );
}
