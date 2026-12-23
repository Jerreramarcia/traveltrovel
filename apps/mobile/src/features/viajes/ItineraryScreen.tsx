import { Button, spacing } from "@app/ui";
import { useRouter } from "expo-router";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import { TextAction } from "../../ui";
import { NeedsNetwork, useIsOnline } from "../sinconexion";
import type { Trip } from "./api";
import { DayTabs, initialDay, PlanTodayTabs, StopList } from "./ItineraryParts";
import { canEditPlan } from "./roles";
import { formatDateRange, tripPhase } from "./tripDates";
import { TripScreen, WithTrip } from "./ui";

/**
 * Itinerario del viaje en lectura: una pestaña por día y sus paradas en orden. «Solo ver» no
 * tiene «Editar itinerario». `photosEntry` (la entrada a las fotos, que compone la ruta) sale al
 * final: `viajes` no conoce el álbum.
 */
export function ItineraryScreen({
  tripId,
  photosEntry,
}: {
  tripId: string;
  photosEntry?: ReactNode;
}) {
  return (
    <WithTrip tripId={tripId} refreshable tabs>
      {(trip) => <Itinerary trip={trip} photosEntry={photosEntry} />}
    </WithTrip>
  );
}

function Itinerary({ trip, photosEntry }: { trip: Trip; photosEntry?: ReactNode }) {
  const { t } = useTranslation();
  const router = useRouter();
  const [day, setDay] = useState(() => initialDay(trip));
  const stops = trip.days.find((d) => d.dayNumber === day)?.stops ?? [];
  const base = `/viajes/${trip.id}`;
  // Cambiar el plan necesita red.
  const online = useIsOnline();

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
              <View style={styles.footer}>
                <Button
                  label={t("viajes.itinerary.edit")}
                  disabled={!online}
                  {...(online ? {} : { hint: t("sinconexion.needsNetwork") })}
                  onPress={() => {
                    router.push(`${base}/itinerario`);
                  }}
                />
                <NeedsNetwork />
              </View>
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
      {photosEntry}
    </TripScreen>
  );
}

const styles = StyleSheet.create({ footer: { gap: spacing.xs2 } });
