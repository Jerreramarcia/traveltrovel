import { nowInZone } from "@app/shared";
import {
  Button,
  colors,
  coverGradientFor,
  coverGradientPoints,
  radius,
  spacing,
  Text,
  typography,
} from "@app/ui";
import { LinearGradient } from "expo-linear-gradient";
import { type ReactNode, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text as NativeText, View } from "react-native";
import type { Stop, Trip } from "./api";
import { formatStopTime, formatTravel } from "./format";
import { LocationPanel } from "./LocationPanel";
import { openInMaps } from "./openInMaps";
import { leaveInMinutes, pickNowAndNext } from "./today";
import { tripPhase } from "./tripDates";
import { useDeviceLocation } from "./useDeviceLocation";
import { NeedsNetwork, useIsOnline } from "../sinconexion";
import { TripScreen, WithTrip } from "./ui";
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

/**
 * «Hoy» sin red (boceto SinConexion): las piezas las pone la ruta, que las compone con lo que
 * guarda el móvil. Sin red, «Hoy» enseña las paradas del día como guardadas, qué necesita red y
 * «Reintentar», en vez de «Ahora» y «Después» (que piden la ubicación y el traslado).
 */
export type TodayOffline = {
  /** Fila de una parada guardada en el móvil. */
  savedRow: (stop: { id: string; time: string; name: string }) => ReactNode;
  /** Lo que necesita red («Con conexión»). */
  onlineOnly: ReactNode;
  /** «Reintentar»: vuelve a mirar la red. */
  onRetry: () => void;
};

/**
 * «Hoy»: qué toca ahora y qué viene después, con la hora del destino (nunca la del teléfono).
 * `extra` (lo que la ruta quiera añadir, p. ej. las reservas) sale debajo de las paradas, solo
 * mientras el viaje está en curso. Con `offline`, sin red se ve la vista sin conexión.
 */
export function TodayScreen({
  tripId,
  extra,
  offline,
  addButton,
}: {
  tripId: string;
  extra?: ReactNode;
  offline?: TodayOffline;
  /** La cámara de «Añadir», junto al título (la pone la ruta). */
  addButton?: ReactNode;
}) {
  return (
    <WithTrip tripId={tripId} refreshable tabs>
      {(trip) => <Today trip={trip} extra={extra} offline={offline} addButton={addButton} />}
    </WithTrip>
  );
}

function Today({
  trip,
  extra,
  offline,
  addButton,
}: {
  trip: Trip;
  extra?: ReactNode;
  offline?: TodayOffline | undefined;
  addButton: ReactNode;
}) {
  const { t } = useTranslation();
  const now = useNow();
  const online = useIsOnline();
  const { day } = tripPhase(trip, now);
  if (day === null) {
    return (
      <TripScreen
        titleAccessory={addButton}
        tabs
        label={trip.name}
        title={t("viajes.today.title")}
        titleSize="largeTitle"
      >
        <Text>{t("viajes.today.notOngoingTitle")}</Text>
        <Text variant="secondary">
          {t("viajes.today.notOngoingBody", { place: trip.destination.name })}
        </Text>
      </TripScreen>
    );
  }
  const stops = trip.days.find((d) => d.dayNumber === day)?.stops ?? [];
  if (!online && offline !== undefined) {
    return (
      <TripScreen
        titleAccessory={addButton}
        tabs
        label={t("viajes.today.title")}
        title={t("viajes.today.offlineTitle", { place: trip.destination.name })}
        titleSize="headline"
        gap={spacing.sm}
        footer={<Button label={t("sinconexion.retry")} onPress={offline.onRetry} />}
      >
        {stops.map((stop) =>
          offline.savedRow({ id: stop.id, time: stop.startTime ?? "", name: stop.place.name }),
        )}
        {extra}
        {offline.onlineOnly}
      </TripScreen>
    );
  }
  return (
    <TripScreen
      titleAccessory={addButton}
      tabs
      label={t("viajes.today.subtitle", { trip: trip.name, day })}
      title={t("viajes.today.title")}
      titleSize="largeTitle"
    >
      <TodayDay stops={stops} time={nowInZone(trip.timeZone, now).time} />
      {extra}
    </TripScreen>
  );
}

function TodayDay({ stops, time }: { stops: Stop[]; time: string }) {
  // Abrir el mapa necesita red: sin ella el botón se ve apagado y dice por qué.
  const online = useIsOnline();
  const { t } = useTranslation();
  const location = useDeviceLocation();
  const [panelDismissed, setPanelDismissed] = useState(false);
  // «Saltar» solo vive en este estado: el itinerario no cambia.
  const [skipped, setSkipped] = useState<ReadonlySet<string>>(new Set());

  const { current, next } = pickNowAndNext(stops, time, skipped);

  // Con ubicación, el traslado sale de donde está la persona; si no, o si esa llamada falla, de la
  // parada anterior.
  const fromPhone = location.status === "granted" && location.coords !== null;
  const phoneTravel = useTravel(
    fromPhone ? location.coords : null,
    fromPhone ? (next?.place ?? null) : null,
  );
  const travel =
    fromPhone && !phoneTravel.isError
      ? (phoneTravel.data ?? null)
      : (next?.travelFromPrevious ?? null);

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
      <View style={styles.nowCard}>
        <NativeText style={styles.eyebrow}>{t("viajes.today.now", { time })}</NativeText>
        {current === null ? (
          <NativeText style={styles.nowMeta}>{t("viajes.today.nothingNow")}</NativeText>
        ) : (
          <>
            <View style={styles.nowText}>
              <NativeText style={styles.nowName}>{current.place.name}</NativeText>
              <NativeText style={styles.nowMeta}>
                {formatStopTime(current.startTime, current.durationMinutes)}
              </NativeText>
            </View>
            <Button
              label={t("viajes.today.skip")}
              variant="onDark"
              onPress={() => {
                setSkipped((previous) => new Set(previous).add(current.id));
              }}
            />
          </>
        )}
      </View>
      <NativeText style={styles.sectionLabel}>{t("viajes.today.next")}</NativeText>
      {next === null ? (
        <Text variant="secondary">{t("viajes.today.nothingNext")}</Text>
      ) : (
        <View style={styles.nextCard}>
          <View style={styles.nextRow}>
            <LinearGradient
              colors={coverGradientFor(next.id)}
              start={coverGradientPoints.start}
              end={coverGradientPoints.end}
              style={styles.thumb}
            />
            <View style={styles.nextText}>
              <NativeText style={styles.time}>
                {formatStopTime(next.startTime, next.durationMinutes)}
              </NativeText>
              <NativeText style={styles.name}>{next.place.name}</NativeText>
            </View>
          </View>
          {travel !== null ? (
            <View style={styles.travel}>
              <NativeText style={styles.meta}>
                {formatTravel(travel, { alwaysMinutes: true })}
              </NativeText>
              {next.startTime !== null ? (
                <NativeText style={styles.leave}>
                  {leaveText(leaveInMinutes(time, next.startTime, travel.minutes), next.startTime)}
                </NativeText>
              ) : null}
            </View>
          ) : null}
          <Button
            label={t("viajes.today.openMaps")}
            disabled={!online}
            {...(online ? {} : { hint: t("sinconexion.needsNetwork") })}
            onPress={() => {
              void openInMaps(next.place);
            }}
          />
          <NeedsNetwork />
        </View>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  nowCard: {
    gap: spacing.md,
    padding: spacing.lg,
    borderRadius: radius.chip,
    backgroundColor: colors.text,
  },
  eyebrow: {
    ...typography.eyebrow,
    textTransform: "uppercase",
    color: colors.onDarkAccent,
  },
  nowText: { gap: spacing.xxs },
  nowName: { ...typography.heading, color: colors.white },
  nowMeta: { ...typography.bodySmall, color: colors.onDarkMuted },
  sectionLabel: {
    ...typography.labelSmall,
    textTransform: "uppercase",
    color: colors.textSecondary,
    marginTop: spacing.xs,
  },
  nextCard: {
    gap: spacing.md,
    padding: spacing.sm2,
    borderRadius: radius.sm,
    backgroundColor: colors.white,
  },
  nextRow: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  thumb: { width: spacing.xl * 2, height: spacing.xl * 2, borderRadius: spacing.sm2 },
  nextText: { flex: 1 },
  time: { ...typography.captionTinyStrong, color: colors.accent },
  name: { ...typography.bodyStrong, color: colors.text },
  travel: { gap: spacing.xxs },
  meta: { ...typography.secondary, color: colors.textSecondary },
  leave: { ...typography.label, color: colors.text },
});
