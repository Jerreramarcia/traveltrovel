import { addDays } from "@app/shared";
import { borderWidth, Button, colors, Icon, iconSize, radius, spacing, typography } from "@app/ui";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text as NativeText, View } from "react-native";
import { useGoBack } from "../../navigation/useGoBack";
import { AuthScreen, FieldError, TextAction } from "../../ui";
import { useSession } from "../identidad";
import { NeedsNetwork, OfflineBanner, useIsOnline } from "../sinconexion";
import { StateScreen } from "../sistema";
import {
  DateField,
  dayMonth,
  formatDateRange,
  shortDate,
  todayIso,
  tripsQueryKey,
  uuidv7,
} from "../viajes";
import { postUsePlan, type PlanDetail, type UseOption } from "./api";
import { useUseOptions } from "./hooks";
import { FilterChip, PlanThumb } from "./parts";
import {
  clearPendingUse,
  readLatestPendingUse,
  readPendingUse,
  savePendingUse,
} from "./pendingUse";
import { isGone, TripOption, useSendToTrip, useTripDates } from "./TripChoice";
import { WithPlan } from "./WithPlan";

const NEW = "new";
// Círculo del calendario en la fila «Llegada» del boceto.
const BADGE = 40;

/** La elección de un envío: es también lo que viaja a la API. */
type Choice = { trip: { arrivalDate: string } | { tripId: string }; startDay: number };

const isDate = (value: unknown) =>
  typeof value === "string" &&
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  !Number.isNaN(Date.parse(value));

/** Lo guardado en el móvil, o `null` si no tiene la forma de una elección. */
function parseChoice(stored: string): Choice | null {
  try {
    const value = JSON.parse(stored) as { trip?: unknown; startDay?: unknown } | null;
    const trip = value?.trip as { arrivalDate?: unknown; tripId?: unknown } | null | undefined;
    const valid =
      Number.isInteger(value?.startDay) &&
      (isDate(trip?.arrivalDate) || typeof trip?.tripId === "string");
    return valid ? (value as Choice) : null;
  } catch {
    return null;
  }
}

/** La elección del envío pendiente de este plan; `undefined` mientras se lee del móvil. */
function usePendingChoice(planId: string) {
  const profileId = useSession().session?.user.id;
  const [pending, setPending] = useState<Choice | null>();
  useEffect(() => {
    if (profileId === undefined) return;
    const load = async () => {
      let stored = await readLatestPendingUse(profileId, planId);
      // Lo que no se entiende se descarta, y se mira lo anterior.
      while (stored !== null && parseChoice(stored) === null) {
        await clearPendingUse(profileId, planId, stored);
        const next = await readLatestPendingUse(profileId, planId);
        stored = next === stored ? null : next;
      }
      setPending(stored === null ? null : parseChoice(stored));
    };
    void load();
  }, [profileId, planId]);
  return pending;
}

/** Lo que se ha usado bien: a qué viaje fue y con qué elección. */
type Used = { tripId: string; choice: string };

/**
 * «Usar este plan» (boceto UsarPlan): primero la fecha. Por defecto crea un viaje nuevo con los días
 * del plan, que empieza mañana; debajo se puede añadir a un viaje que ya se tiene, desde un día en
 * el que quepa entero. Un destino distinto se avisa, pero deja seguir. El «Gratis» del boceto es de
 * otra fase y no se pinta. Necesita conexión.
 */
export function UsePlanScreen({ planId }: { planId: string }) {
  return <WithPlan planId={planId}>{(plan) => <Options plan={plan} />}</WithPlan>;
}

function Options({ plan }: { plan: PlanDetail }) {
  const { t } = useTranslation();
  const online = useIsOnline();
  const query = useUseOptions(plan.id);
  const pending = usePendingChoice(plan.id);
  if (query.data !== undefined && pending !== undefined) {
    return (
      <Choose
        plan={plan}
        trips={query.data.trips}
        pending={pending}
        refresh={() => void query.refetch()}
      />
    );
  }
  const retry = { label: t("state.retry"), onPress: () => void query.refetch() };
  if (!online) return <StateScreen kind="offline" primary={retry} />;
  if (query.isError) return <StateScreen kind="error" primary={retry} />;
  return <StateScreen kind="loading" />;
}

function Choose({
  plan,
  trips,
  pending,
  refresh,
}: {
  plan: PlanDetail;
  trips: UseOption[];
  /** Con lo que se empieza si quedó un envío sin respuesta: repetirlo lleva su misma clave. */
  pending: Choice | null;
  refresh: () => void;
}) {
  const { t } = useTranslation();
  const goBack = useGoBack(`/planes/${plan.id}`);
  const router = useRouter();
  const queryClient = useQueryClient();
  const online = useIsOnline();
  const datesOf = useTripDates();
  const { session } = useSession();
  const profileId = session?.user.id ?? "";
  const [picked, setPicked] = useState(
    pending !== null && "tripId" in pending.trip ? pending.trip.tripId : NEW,
  );
  const [pickedDay, setPickedDay] = useState<number | null>(pending?.startDay ?? null);
  const [arrival, setArrival] = useState(() =>
    pending !== null && "arrivalDate" in pending.trip
      ? pending.trip.arrivalDate
      : addDays(todayIso(), 1),
  );
  const [picking, setPicking] = useState(false);
  const [failure, setFailure] = useState<{ message: string; maybeDone?: boolean } | null>(null);
  // Salió bien con otra pantalla encima: ya no se usa otra vez desde aquí, se va al viaje.
  const [used, setUsed] = useState<Used | null>(null);
  // La clave de lo último enviado; la copia guardada en el móvil sobrevive a salir de la pantalla.
  const attempt = useRef<{ choice: string; key: string } | null>(null);
  // Lo recuperado de un envío sin respuesta, hasta que se descarta.
  const [restored, setRestored] = useState(() =>
    pending === null ? null : JSON.stringify(pending),
  );

  // El elegido puede dejar de caber al volver a pedir las opciones.
  const trip = trips.find((one) => one.tripId === picked && one.startDays.length > 0);
  const startDay =
    trip === undefined
      ? 1
      : pickedDay !== null && trip.startDays.includes(pickedDay)
        ? pickedDay
        : (trip.startDays[0] ?? 1);

  const input: Choice = {
    trip: trip === undefined ? { arrivalDate: arrival } : { tripId: trip.tripId },
    startDay,
  };
  // El aviso solo vale mientras repetir sea exactamente lo mismo.
  const repeating = restored === JSON.stringify(input);
  const startOver = () => {
    if (restored !== null) void clearPendingUse(profileId, plan.id, restored);
    attempt.current = null;
    setRestored(null);
    setFailure(null);
    setPicked(NEW);
    setPickedDay(null);
    setArrival(addDays(todayIso(), 1));
    setPicking(false);
  };

  const arrive = ({ tripId, choice }: Used) => {
    // Visto el resultado, repetir lo mismo ya es querer otro.
    void clearPendingUse(profileId, plan.id, choice);
    router.dismissTo(`/viajes/${tripId}`);
  };

  const { sending, run } = useSendToTrip<Used>(
    async () => {
      const choice = JSON.stringify(input);
      if (attempt.current?.choice !== choice) {
        const pending = await readPendingUse(profileId, plan.id, choice);
        attempt.current = { choice, key: pending ?? uuidv7() };
      }
      const { key } = attempt.current;
      await savePendingUse(profileId, plan.id, choice, key);
      const result = await postUsePlan(plan.id, input, key);
      if (result.ok) return { ok: true, data: { tripId: result.data.tripId, choice } };
      // Sin respuesta, con un fallo del servidor o aún en marcha (409) puede haberse hecho.
      const unknown = result.status === 0 || result.status >= 500 || result.status === 409;
      if (!unknown) {
        attempt.current = null;
        await clearPendingUse(profileId, plan.id, choice);
      }
      return result;
    },
    ({ status, code }) => {
      if (status === 409) {
        setFailure({ message: t("planes.use.maybeDone"), maybeDone: true });
        void queryClient.invalidateQueries({ queryKey: tripsQueryKey });
      } else if (code === "PLAN_DOES_NOT_FIT") {
        setFailure({ message: t("planes.use.doesNotFit") });
        refresh();
      } else if (isGone(status)) {
        setFailure({ message: t("planes.use.gone") });
        refresh();
      } else {
        setFailure({ message: t("planes.use.error") });
      }
    },
    // El plan cuenta un uso más: sus fichas y listas se piden de nuevo (las opciones, no).
    (client) => {
      void client.invalidateQueries({
        queryKey: ["planes", session?.user.id],
        predicate: (query) => query.queryKey[2] !== "usar",
      });
    },
    arrive,
    setUsed,
  );
  const choose = (tripId: string) => {
    setFailure(null);
    setPicked(tripId);
  };

  const lastDay = addDays(arrival, plan.days - 1);
  const range = formatDateRange(arrival, lastDay);
  const bodyOf = (one: UseOption) => {
    const first = one.startDays[0];
    if (first === undefined) {
      return t("planes.use.tooShort", { count: one.days, plan: plan.days });
    }
    const start = datesOf(one.tripId)?.startDate;
    const fits =
      start === undefined
        ? t("planes.use.fitsFrom", { day: first })
        : t("planes.use.fitsFromDate", { day: first, date: dayMonth(addDays(start, first - 1)) });
    return one.destinationMismatch
      ? `${fits}. ${t("planes.use.otherDestination", { city: plan.city })}`
      : fits;
  };
  const titleOf = (one: UseOption) => {
    const dates = datesOf(one.tripId);
    return dates === null ? one.name : `${one.name} · ${dates.range}`;
  };
  const dayLabel = (day: number) => {
    const start = trip === undefined ? undefined : datesOf(trip.tripId)?.startDate;
    return start === undefined
      ? t("planes.use.day", { day })
      : t("planes.use.dayDate", { day, date: shortDate(addDays(start, day - 1)) });
  };
  const arrivalText = `${shortDate(arrival)} ${arrival.slice(0, 4)}`;

  return (
    <AuthScreen
      label={t("planes.use.label")}
      plainLabel
      onBack={goBack}
      gap={spacing.sm}
      notice={<OfflineBanner />}
      footer={
        used === null ? (
          <>
            {repeating ? (
              <View style={styles.restored}>
                <NativeText accessibilityLiveRegion="polite" style={styles.done}>
                  {t("planes.use.restored")}
                </NativeText>
                <TextAction
                  block
                  size="label"
                  label={t("planes.use.startOver")}
                  disabled={sending}
                  onPress={startOver}
                />
              </View>
            ) : null}
            <Button
              label={t(trip === undefined ? "planes.use.create" : "planes.use.submit")}
              disabled={!online}
              loading={sending}
              {...(online ? {} : { hint: t("sinconexion.needsNetwork") })}
              onPress={() => {
                setFailure(null);
                void run();
              }}
            />
            <NeedsNetwork />
          </>
        ) : (
          <>
            <NativeText accessibilityLiveRegion="polite" style={styles.done}>
              {t("planes.use.done")}
            </NativeText>
            <Button
              label={t("planes.use.seeTrip")}
              onPress={() => {
                arrive(used);
              }}
            />
          </>
        )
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
      <View style={styles.heading}>
        <NativeText accessibilityRole="header" style={styles.title}>
          {t("planes.use.title")}
        </NativeText>
        <NativeText style={styles.subtitle}>
          {t("planes.use.subtitle", { count: plan.days })}
        </NativeText>
      </View>
      <View accessibilityRole="radiogroup">
        <TripOption
          outlined
          title={t("planes.use.newTrip", { city: plan.city })}
          body={t(plan.days === 1 ? "planes.use.newTripDay" : "planes.use.newTripDates", { range })}
          checked={trip === undefined}
          onPress={() => {
            choose(NEW);
          }}
        />
      </View>
      {picking ? (
        <DateField
          label={t("planes.use.arrival")}
          value={arrival}
          min={todayIso()}
          onChange={(value) => {
            // Con el calendario abierto se pudo elegir un viaje: la fecha es del viaje nuevo.
            choose(NEW);
            setArrival(value);
            setPicking(false);
          }}
        />
      ) : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${t("planes.use.arrival")}, ${arrivalText}. ${t("planes.use.change")}`}
          onPress={() => {
            choose(NEW);
            setPicking(true);
          }}
          style={styles.arrival}
        >
          <View style={styles.badge}>
            <Icon name="calendar" size={iconSize.action} color={colors.accent} />
          </View>
          <View style={styles.planTexts}>
            <NativeText style={styles.arrivalLabel}>{t("planes.use.arrival")}</NativeText>
            <NativeText style={styles.planTitle}>{arrivalText}</NativeText>
          </View>
          <NativeText style={styles.change}>{t("planes.use.change")}</NativeText>
        </Pressable>
      )}
      {trips.length === 0 ? null : (
        <>
          <NativeText accessibilityRole="header" style={styles.section}>
            {t("planes.use.existing")}
          </NativeText>
          <View accessibilityRole="radiogroup" style={styles.list}>
            {trips.map((one) => (
              <TripOption
                key={one.tripId}
                outlined
                title={titleOf(one)}
                body={bodyOf(one)}
                checked={trip?.tripId === one.tripId}
                disabled={one.startDays.length === 0}
                onPress={() => {
                  choose(one.tripId);
                }}
              />
            ))}
          </View>
        </>
      )}
      {trip === undefined || trip.startDays.length < 2 ? null : (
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
                  setFailure(null);
                  setPickedDay(day);
                }}
              />
            ))}
          </View>
        </>
      )}
      <View style={styles.note}>
        <Icon name="info" size={iconSize.text} color={colors.textSecondary} />
        <NativeText style={styles.noteText}>{t("planes.use.note")}</NativeText>
      </View>
      {failure === null ? null : <FieldError message={failure.message} />}
      {failure?.maybeDone ? (
        <TextAction
          block
          label={t("planes.use.openTrips")}
          onPress={() => {
            router.dismissTo("/mis-viajes");
          }}
        />
      ) : null}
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
  heading: { gap: spacing.xs2, marginTop: spacing.sm, marginBottom: spacing.xs },
  title: { ...typography.largeTitle, color: colors.text },
  subtitle: { ...typography.secondary, color: colors.textBody },
  arrival: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    minHeight: 56,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md2,
    borderRadius: radius.sm,
    borderWidth: borderWidth.thin,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  badge: {
    width: BADGE,
    height: BADGE,
    borderRadius: BADGE / 2,
    backgroundColor: colors.accentLight,
    alignItems: "center",
    justifyContent: "center",
  },
  arrivalLabel: { ...typography.captionSmall, color: colors.textSecondary },
  change: { ...typography.labelSmall, color: colors.accent },
  section: { ...typography.label, color: colors.textSecondary, marginTop: spacing.sm },
  list: { gap: spacing.sm },
  days: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  note: {
    flexDirection: "row",
    gap: spacing.sm2,
    backgroundColor: colors.white,
    borderRadius: radius.sm,
    padding: spacing.md,
    marginTop: spacing.xs2,
  },
  noteText: { ...typography.secondary, color: colors.textBody, flex: 1 },
  restored: { gap: spacing.xs },
  done: { ...typography.secondary, color: colors.textBody, textAlign: "center" },
});
