import { Button, colors, Icon, iconSize, radius, spacing, typography } from "@app/ui";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text as NativeText, View } from "react-native";
import { useGoBack } from "../../navigation/useGoBack";
import { AuthScreen, FieldError } from "../../ui";
import { useSession } from "../identidad";
import { NeedsNetwork, OfflineBanner, useIsOnline } from "../sinconexion";
import { StateScreen } from "../sistema";
import { addDays } from "@app/shared";
import { DateField, shortDate, uuidv7 } from "../viajes";
import { postUsePlan, type PlanDetail, type UseOption } from "./api";
import { useUseOptions } from "./hooks";
import { FilterChip, PlanThumb } from "./parts";
import { isGone, TripOption, tripTitle, useSendToTrip, useTripDates } from "./TripChoice";
import { WithPlan } from "./WithPlan";

const NEW = "new";

/**
 * «Añadir a un viaje» (boceto AdaptarPlanGratis): el plan se copia en días seguidos a un viaje mío
 * desde un día en el que quepa entero, o en un viaje nuevo que se crea con él y empieza el día de
 * llegada. Un destino distinto se avisa, pero deja seguir. El «Gratis» del boceto y el enlace a
 * planes de pago son de otra fase y no se pintan. Necesita conexión.
 */
export function UsePlanScreen({ planId }: { planId: string }) {
  return <WithPlan planId={planId}>{(plan) => <Options plan={plan} />}</WithPlan>;
}

function Options({ plan }: { plan: PlanDetail }) {
  const { t } = useTranslation();
  const online = useIsOnline();
  const query = useUseOptions(plan.id);
  if (query.data !== undefined) {
    return <Choose plan={plan} trips={query.data.trips} refresh={() => void query.refetch()} />;
  }
  const retry = { label: t("state.retry"), onPress: () => void query.refetch() };
  if (!online) return <StateScreen kind="offline" primary={retry} />;
  if (query.isError) return <StateScreen kind="error" primary={retry} />;
  return <StateScreen kind="loading" />;
}

function Choose({
  plan,
  trips,
  refresh,
}: {
  plan: PlanDetail;
  trips: UseOption[];
  refresh: () => void;
}) {
  const { t } = useTranslation();
  const goBack = useGoBack(`/planes/${plan.id}`);
  const online = useIsOnline();
  const datesOf = useTripDates();
  const { session } = useSession();
  const [picked, setPicked] = useState<string | null>(null);
  const [pickedDay, setPickedDay] = useState<number | null>(null);
  const [arrival, setArrival] = useState("");
  const [error, setError] = useState<string | null>(null);
  // El intento en curso: mientras no haya respuesta, repetir lo mismo lleva la misma clave y el
  // servidor no lo hace dos veces.
  const attempt = useRef<{ signature: string; key: string } | null>(null);

  // Sin elegir, el primer viaje donde cabe y es del mismo destino; si no hay, uno nuevo.
  const suggested = trips.find((trip) => trip.startDays.length > 0 && !trip.destinationMismatch);
  const wanted = picked ?? suggested?.tripId ?? NEW;
  // El elegido puede dejar de caber al volver a pedir las opciones.
  const trip = trips.find((one) => one.tripId === wanted && one.startDays.length > 0);
  const choice = trip?.tripId ?? NEW;
  const startDay =
    trip === undefined
      ? 1
      : pickedDay !== null && trip.startDays.includes(pickedDay)
        ? pickedDay
        : (trip.startDays[0] ?? 1);

  const { sending, run } = useSendToTrip(
    async () => {
      const input = {
        trip: trip === undefined ? { arrivalDate: arrival } : { tripId: trip.tripId },
        startDay,
      };
      const signature = JSON.stringify(input);
      if (attempt.current?.signature !== signature) attempt.current = { signature, key: uuidv7() };
      const result = await postUsePlan(plan.id, input, attempt.current.key);
      // Sin respuesta, con un fallo del servidor o aún en marcha (409) puede haberse hecho.
      const unknown =
        !result.ok && (result.status === 0 || result.status >= 500 || result.status === 409);
      if (!unknown) attempt.current = null;
      return result;
    },
    ({ status, code }) => {
      if (code === "PLAN_DOES_NOT_FIT") {
        setError(t("planes.use.doesNotFit"));
        refresh();
      } else if (isGone(status)) {
        setError(t("planes.use.gone"));
        refresh();
      } else {
        setError(t("planes.use.error"));
      }
    },
    // El plan cuenta un uso más: sus fichas y listas se piden de nuevo (las opciones, no).
    (queryClient) => {
      void queryClient.invalidateQueries({
        queryKey: ["planes", session?.user.id],
        predicate: (query) => query.queryKey[2] !== "usar",
      });
    },
  );
  const ready = online && !sending && (trip !== undefined || arrival !== "");

  const bodyOf = (one: UseOption) => {
    if (one.startDays.length === 0) {
      return t("planes.use.tooShort", { plan: plan.days, trip: one.days });
    }
    if (one.destinationMismatch) return t("planes.use.otherDestination", { city: plan.city });
    return "";
  };
  const dayLabel = (day: number) => {
    const start = trip === undefined ? undefined : datesOf(trip.tripId)?.startDate;
    return start === undefined
      ? t("planes.use.day", { day })
      : t("planes.use.dayDate", { day, date: shortDate(addDays(start, day - 1)) });
  };

  return (
    <AuthScreen
      label={t("planes.use.label")}
      title={t("planes.use.title")}
      titleSize="largeTitle"
      subtitle={t("planes.use.subtitle", { title: plan.title, count: plan.days })}
      onBack={goBack}
      gap={spacing.sm}
      notice={<OfflineBanner />}
      footer={
        <>
          <Button
            label={t("planes.use.submit")}
            disabled={!ready}
            {...(online ? {} : { hint: t("sinconexion.needsNetwork") })}
            onPress={() => {
              setError(null);
              void run((data) => data.tripId);
            }}
          />
          <NeedsNetwork />
        </>
      }
    >
      <View style={styles.plan}>
        <PlanThumb plan={plan} />
        <View style={styles.planTexts}>
          <NativeText style={styles.planTitle}>{plan.title}</NativeText>
          <NativeText style={styles.planBy}>
            {`${plan.author.name} · ${t("planes.plan.stops", { count: plan.stops })}`}
          </NativeText>
        </View>
      </View>
      <NativeText accessibilityRole="header" style={styles.section}>
        {t("planes.use.addTo")}
      </NativeText>
      <View accessibilityRole="radiogroup" style={styles.list}>
        {trips.map((one) => (
          <TripOption
            key={one.tripId}
            title={tripTitle(one.name, datesOf(one.tripId))}
            body={bodyOf(one)}
            checked={choice === one.tripId}
            disabled={one.startDays.length === 0}
            onPress={() => {
              setError(null);
              setPicked(one.tripId);
            }}
          />
        ))}
        <TripOption
          title={t("planes.use.newTrip", { city: plan.city })}
          body={t("planes.use.newTripBody")}
          checked={choice === NEW}
          onPress={() => {
            setError(null);
            setPicked(NEW);
          }}
        />
      </View>
      {trip === undefined ? (
        <DateField label={t("planes.use.arrival")} value={arrival} onChange={setArrival} />
      ) : trip.startDays.length > 1 ? (
        <>
          <NativeText accessibilityRole="header" style={styles.section}>
            {t("planes.use.startOn")}
          </NativeText>
          <View accessibilityRole="radiogroup" style={styles.days}>
            {trip.startDays.map((day) => (
              <FilterChip
                key={day}
                radio
                label={dayLabel(day)}
                selected={day === startDay}
                onPress={() => {
                  setPickedDay(day);
                }}
              />
            ))}
          </View>
        </>
      ) : null}
      <View style={styles.note}>
        <Icon name="lock" size={iconSize.text} color={colors.textSecondary} />
        <NativeText style={styles.noteText}>{t("planes.use.note")}</NativeText>
      </View>
      {error === null ? null : <FieldError message={error} />}
    </AuthScreen>
  );
}

const styles = StyleSheet.create({
  plan: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    backgroundColor: colors.white,
    borderRadius: radius.sm,
    padding: spacing.sm2,
  },
  planTexts: { flex: 1, minWidth: 0 },
  planTitle: { ...typography.rowTitle, color: colors.text },
  planBy: { ...typography.captionSmall, color: colors.textSecondary },
  section: { ...typography.label, color: colors.text, marginTop: spacing.xs },
  list: { gap: spacing.sm },
  days: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  note: {
    flexDirection: "row",
    gap: spacing.sm2,
    backgroundColor: colors.white,
    borderRadius: radius.sm,
    padding: spacing.md,
  },
  noteText: { ...typography.secondary, color: colors.textBody, flex: 1 },
});
