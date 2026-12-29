import { addDays } from "@app/shared";
import { Button, CircleIconButton, colors, radius, spacing, typography } from "@app/ui";
import { useRouter } from "expo-router";
import { type RefObject, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, ScrollView, StyleSheet, Text as NativeText, View } from "react-native";
import { useGoBack } from "../../navigation/useGoBack";
import { FieldError } from "../../ui";
import { NeedsNetwork, useIsOnline } from "../sinconexion";
import { shortDate } from "../viajes";
import { addStopToDay, type PlanDetail, type PlanStop, type UseOption } from "./api";
import { useUseOptions } from "./hooks";
import { FilterChip } from "./parts";
import { findPlanStop } from "./planMedia";
import { isGone, TripOption, tripTitle, useSendToTrip, useTripDates } from "./TripChoice";
import { WithPlan } from "./WithPlan";

/**
 * «Añadir a mi día» desde la tarjeta de una parada de un plan: hoja con el viaje y el día al final
 * del cual se copia la parada. No cuenta como usar el plan. Es su propia ruta (`a-mi-dia`), modal
 * transparente sobre la tarjeta. Necesita conexión.
 */
export function AddToMyDaySheet({ planId, stopId }: { planId: string; stopId: string }) {
  return <WithPlan planId={planId}>{(plan) => <Sheet plan={plan} stopId={stopId} />}</WithPlan>;
}

function Sheet({ plan, stopId }: { plan: PlanDetail; stopId: string }) {
  const { t } = useTranslation();
  const goBack = useGoBack(`/planes/${plan.id}/parada/${stopId}`);
  const online = useIsOnline();
  const query = useUseOptions(plan.id);
  // Mientras se envía, tocar fuera de la hoja no la cierra.
  const busy = useRef(false);
  const stop = findPlanStop(plan, stopId)?.stop;

  return (
    <View style={styles.screen}>
      <Pressable
        testID="sheet-backdrop"
        accessible={false}
        style={StyleSheet.absoluteFill}
        onPress={() => {
          if (!busy.current) goBack();
        }}
      />
      <View testID="sheet" accessibilityViewIsModal style={styles.sheet}>
        <View style={styles.header}>
          <View style={styles.headerTexts}>
            <NativeText accessibilityRole="header" style={styles.title}>
              {t("planes.addToDay.title")}
            </NativeText>
            {stop === undefined ? null : <NativeText style={styles.stop}>{stop.name}</NativeText>}
          </View>
          <CircleIconButton
            icon="close"
            accessibilityLabel={t("planes.addToDay.close")}
            onPress={goBack}
          />
        </View>
        {stop === undefined ? (
          <NativeText style={styles.message}>{t("planes.stop.notFoundBody")}</NativeText>
        ) : query.data !== undefined ? (
          <Choose
            plan={plan}
            stop={stop}
            trips={query.data.trips}
            busy={busy}
            refresh={() => void query.refetch()}
          />
        ) : query.isError || !online ? (
          <>
            <NativeText style={styles.message}>{t("planes.addToDay.loadError")}</NativeText>
            <NeedsNetwork />
            <Button
              variant="secondary"
              label={t("state.retry")}
              onPress={() => void query.refetch()}
            />
          </>
        ) : (
          <NativeText style={styles.message}>{t("planes.addToDay.loading")}</NativeText>
        )}
      </View>
    </View>
  );
}

function Choose({
  plan,
  stop,
  trips,
  busy,
  refresh,
}: {
  plan: PlanDetail;
  stop: PlanStop;
  trips: UseOption[];
  busy: RefObject<boolean>;
  refresh: () => void;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const online = useIsOnline();
  const datesOf = useTripDates();
  const [picked, setPicked] = useState<string | null>(null);
  const [pickedDay, setPickedDay] = useState(1);
  const [error, setError] = useState<string | null>(null);

  const suggested = trips.find((one) => !one.destinationMismatch) ?? trips[0];
  const trip = trips.find((one) => one.tripId === picked) ?? suggested;
  const dayNumber = trip === undefined ? 1 : Math.min(pickedDay, trip.days);
  const { sending, run } = useSendToTrip(
    async () => {
      busy.current = true;
      return await addStopToDay(plan.id, stop.id, { tripId: trip?.tripId ?? "", dayNumber });
    },
    ({ status }) => {
      busy.current = false;
      if (isGone(status)) {
        setError(t("planes.use.gone"));
        refresh();
      } else {
        setError(t("planes.addToDay.error"));
      }
    },
  );

  if (trip === undefined) {
    return (
      <>
        {error === null ? null : <FieldError message={error} />}
        <NativeText style={styles.message}>{t("planes.addToDay.noTrips")}</NativeText>
        <Button
          label={t("planes.addToDay.createTrip")}
          onPress={() => {
            router.push("/viajes/nuevo");
          }}
        />
      </>
    );
  }

  const start = datesOf(trip.tripId)?.startDate;
  return (
    <>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
        <View accessibilityRole="radiogroup" style={styles.list}>
          {trips.map((one) => (
            <TripOption
              key={one.tripId}
              title={tripTitle(one.name, datesOf(one.tripId))}
              body={
                one.destinationMismatch ? t("planes.use.otherDestination", { city: plan.city }) : ""
              }
              checked={one.tripId === trip.tripId}
              onPress={() => {
                setError(null);
                setPicked(one.tripId);
              }}
            />
          ))}
        </View>
        <NativeText accessibilityRole="header" style={styles.section}>
          {t("planes.addToDay.day")}
        </NativeText>
        <View accessibilityRole="radiogroup" style={styles.days}>
          {Array.from({ length: trip.days }, (_, index) => index + 1).map((day) => (
            <FilterChip
              key={day}
              radio
              label={
                start === undefined
                  ? t("planes.use.day", { day })
                  : t("planes.use.dayDate", { day, date: shortDate(addDays(start, day - 1)) })
              }
              selected={day === dayNumber}
              onPress={() => {
                setPickedDay(day);
              }}
            />
          ))}
        </View>
      </ScrollView>
      {error === null ? null : <FieldError message={error} />}
      <Button
        label={t("planes.addToDay.submit")}
        disabled={!online || sending}
        {...(online ? {} : { hint: t("sinconexion.needsNetwork") })}
        onPress={() => {
          setError(null);
          void run(() => trip.tripId);
        }}
      />
      <NeedsNetwork />
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(16,35,31,.55)" },
  sheet: {
    maxHeight: "90%",
    backgroundColor: colors.background,
    borderTopLeftRadius: radius.pill,
    borderTopRightRadius: radius.pill,
    padding: spacing.lg3,
    gap: spacing.md,
  },
  header: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  headerTexts: { flex: 1, minWidth: 0 },
  title: { ...typography.title, color: colors.text },
  stop: { ...typography.secondary, color: colors.textSecondary },
  message: { ...typography.bodyText, color: colors.textBody },
  scroll: { flexGrow: 0, flexShrink: 1 },
  content: { gap: spacing.md },
  list: { gap: spacing.sm },
  section: { ...typography.label, color: colors.text },
  days: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
});
