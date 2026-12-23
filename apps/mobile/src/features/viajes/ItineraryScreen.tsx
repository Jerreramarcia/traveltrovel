import { Button, spacing } from "@app/ui";
import { useRouter } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { TextAction } from "../../ui";
import type { Trip } from "./api";
import { DayTabs, initialDay, PlanTodayTabs, StopList } from "./ItineraryParts";
import { canEditPlan } from "./roles";
import { formatDateRange, tripPhase } from "./tripDates";
import { TripScreen, WithTrip } from "./ui";

/**
 * Itinerario del viaje en lectura: una pestaña por día y sus paradas en orden. «Solo ver» no
 * tiene «Editar itinerario».
 */
export function ItineraryScreen({ tripId }: { tripId: string }) {
  return (
    <WithTrip tripId={tripId} refreshable tabs>
      {(trip) => <Itinerary trip={trip} />}
    </WithTrip>
  );
}

function Itinerary({ trip }: { trip: Trip }) {
  const { t } = useTranslation();
  const router = useRouter();
  const [day, setDay] = useState(() => initialDay(trip));
  const stops = trip.days.find((d) => d.dayNumber === day)?.stops ?? [];
  const base = `/viajes/${trip.id}`;

  return (
    <TripScreen
      tabs
      label={t("viajes.itinerary.title")}
      title={trip.name}
      titleSize="largeTitle"
      subtitle={`${trip.destination.name} · ${formatDateRange(trip.startDate, trip.endDate)}`}
      gap={spacing.md}
      {...(canEditPlan(trip)
        ? {
            footer: (
              <Button
                label={t("viajes.itinerary.edit")}
                onPress={() => {
                  router.push(`${base}/itinerario`);
                }}
              />
            ),
          }
        : {})}
    >
      {tripPhase(trip, new Date()).status === "ongoing" ? (
        <PlanTodayTabs
          onToday={() => {
            router.push(`${base}/hoy`);
          }}
        />
      ) : null}
      <DayTabs dayCount={trip.dayCount} selected={day} onSelect={setDay} />
      <StopList
        stops={stops}
        emptyText={t("viajes.itinerary.emptyDay")}
        onOpen={(stop) => {
          router.push(`${base}/parada/${stop.id}`);
        }}
      />
      <TextAction
        label={t("viajes.itinerary.viewTimeline")}
        onPress={() => {
          router.push(`${base}/dia/${String(day)}`);
        }}
      />
      <TextAction
        label={t("viajes.itinerary.ficha")}
        onPress={() => {
          router.push(`${base}/ficha`);
        }}
      />
    </TripScreen>
  );
}
