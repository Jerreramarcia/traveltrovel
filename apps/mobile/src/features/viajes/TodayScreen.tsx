import { nowAndNext, nowInZone } from "@app/shared";
import { Button, colors, fonts, radius, spacing, Text } from "@app/ui";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text as NativeText, View } from "react-native";
import type { Stop, Trip } from "./api";
import { formatStopTime, formatTravel } from "./format";
import { LocationPanel } from "./LocationPanel";
import { openInMaps } from "./openInMaps";
import { leaveInMinutes } from "./today";
import { tripPhase } from "./tripDates";
import { useDeviceLocation } from "./useDeviceLocation";
import { TripFrame, WithTrip } from "./ui";
import { useTravel } from "./useTrips";

const CLOCK_TICK_MS = 30_000;

/** Hora actual, refrescada cada 30 s: «Hoy» avanza sola al pasar la hora de una parada. */
function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => {
      setNow(new Date());
    }, CLOCK_TICK_MS);
    return () => {
      clearInterval(timer);
    };
  }, []);
  return now;
}

/** «Hoy»: qué toca ahora y qué viene después, con la hora del destino (nunca la del teléfono). */
export function TodayScreen({ tripId }: { tripId: string }) {
  return <WithTrip tripId={tripId}>{(trip) => <Today trip={trip} />}</WithTrip>;
}

function Today({ trip }: { trip: Trip }) {
  const { t } = useTranslation();
  const router = useRouter();
  const now = useNow();
  const { day } = tripPhase(trip, now);
  const exit = {
    exitLabel: t("viajes.today.back"),
    onExit: () => {
      router.back();
    },
  };
  if (day === null) {
    return (
      <TripFrame title={t("viajes.today.title")} {...exit}>
        <Text>{t("viajes.today.notOngoingTitle")}</Text>
        <Text variant="secondary">
          {t("viajes.today.notOngoingBody", { place: trip.destination.name })}
        </Text>
      </TripFrame>
    );
  }
  const stops = trip.days.find((d) => d.dayNumber === day)?.stops ?? [];
  return (
    <TripFrame
      title={t("viajes.today.title")}
      subtitle={t("viajes.today.subtitle", { trip: trip.name, day })}
      {...exit}
    >
      <TodayDay stops={stops} time={nowInZone(trip.timeZone, now).time} />
    </TripFrame>
  );
}

function TodayDay({ stops, time }: { stops: Stop[]; time: string }) {
  const { t } = useTranslation();
  const location = useDeviceLocation();
  const [panelDismissed, setPanelDismissed] = useState(false);
  // «Saltar» solo vive en este estado: el itinerario no cambia.
  const [skipped, setSkipped] = useState<ReadonlySet<string>>(new Set());

  const remaining = stops.filter((stop) => !skipped.has(stop.id));
  const { nowId, nextId } = nowAndNext(remaining, time);
  const current = remaining.find((stop) => stop.id === nowId) ?? null;
  const next = remaining.find((stop) => stop.id === nextId) ?? null;

  // Con ubicación, el traslado sale de donde está la persona; si no, de la parada anterior.
  const fromPhone = location.status === "granted" && location.coords !== null;
  const phoneTravel = useTravel(
    fromPhone ? location.coords : null,
    fromPhone ? (next?.place ?? null) : null,
  );
  const travel = fromPhone ? (phoneTravel.data ?? null) : (next?.travelFromPrevious ?? null);

  const leaveText = (minutes: number, at: string) => {
    if (minutes < 0) return t("viajes.today.late");
    if (minutes === 0) return t("viajes.today.leaveNow", { time: at });
    return t("viajes.today.leaveIn", { minutes, time: at });
  };

  const showPanel = !panelDismissed && location.status !== "granted";

  return (
    <>
      {showPanel ? (
        <LocationPanel
          kind={location.status === "denied" ? "denied" : "explain"}
          purpose="today"
          onAllow={() => {
            void location.request();
          }}
          onDismiss={() => {
            setPanelDismissed(true);
          }}
        />
      ) : null}
      <View style={styles.card}>
        <NativeText style={styles.label}>{t("viajes.today.now", { time })}</NativeText>
        {current === null ? (
          <Text variant="secondary">{t("viajes.today.nothingNow")}</Text>
        ) : (
          <>
            <NativeText style={styles.name}>{current.place.name}</NativeText>
            <NativeText style={styles.meta}>
              {formatStopTime(current.startTime, current.durationMinutes)}
            </NativeText>
            <Button
              label={t("viajes.today.skip")}
              variant="secondary"
              onPress={() => {
                setSkipped((previous) => new Set(previous).add(current.id));
              }}
            />
          </>
        )}
      </View>
      <View style={styles.card}>
        <NativeText style={styles.label}>{t("viajes.today.next")}</NativeText>
        {next === null ? (
          <Text variant="secondary">{t("viajes.today.nothingNext")}</Text>
        ) : (
          <>
            <NativeText style={styles.name}>{next.place.name}</NativeText>
            <NativeText style={styles.meta}>
              {formatStopTime(next.startTime, next.durationMinutes)}
            </NativeText>
            {travel !== null ? (
              <>
                <NativeText style={styles.meta}>{formatTravel(travel)}</NativeText>
                {next.startTime !== null ? (
                  <NativeText style={styles.leave}>
                    {leaveText(
                      leaveInMinutes(time, next.startTime, travel.minutes),
                      next.startTime,
                    )}
                  </NativeText>
                ) : null}
              </>
            ) : null}
            <Button
              label={t("viajes.today.openMaps")}
              variant="secondary"
              onPress={() => {
                void openInMaps(next.place);
              }}
            />
          </>
        )}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: spacing.sm,
    padding: spacing.lg,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: "#FFFFFF",
  },
  label: {
    fontFamily: fonts.body,
    fontSize: 12.5,
    fontWeight: "700",
    letterSpacing: 0.5,
    textTransform: "uppercase",
    color: colors.accent,
  },
  name: { fontFamily: fonts.body, fontSize: 17, fontWeight: "700", color: colors.text },
  meta: { fontFamily: fonts.body, fontSize: 14, color: colors.textSecondary },
  leave: { fontFamily: fonts.body, fontSize: 14, fontWeight: "600", color: colors.text },
});
