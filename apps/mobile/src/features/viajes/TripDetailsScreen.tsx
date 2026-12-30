import {
  colors,
  controlHeight,
  Icon,
  type IconName,
  iconSize,
  radius,
  spacing,
  TripCard,
  typography,
  opacity,
} from "@app/ui";
import { useRouter } from "expo-router";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text as NativeText, View } from "react-native";
import { FieldError } from "../../ui";
import { useIsOnline } from "../sinconexion";
import type { Trip } from "./api";
import { canEditPlan, isOrganizer } from "./roles";
import { tripBadge } from "./tripBadge";
import { formatDateRange } from "./tripDates";
import { TripScreen, WithTrip } from "./ui";
import { useReopenTrip } from "./useTrips";

/**
 * Ficha del viaje: portada, fechas y destino, los viajeros y las acciones de editar, archivar y
 * eliminar. La sección de viajeros y «Salir del viaje» llegan de la ruta (`viajes` no conoce
 * `grupo`). El diario se abre desde la cabecera del Plan. Lo que tu rol no permite no se enseña.
 */
export function TripDetailsScreen({
  tripId,
  travelersSection,
  leaveRow,
  publishEntry,
  publishInReview = false,
}: {
  tripId: string;
  travelersSection?: ReactNode;
  /** Abre «Publicar» con este viaje; la pone la ruta. Solo la ve quien organiza. */
  publishEntry?: () => void;
  /** El plan de este viaje está en revisión: la fila lo dice. */
  publishInReview?: boolean;
  /** Va entre Archivar y Eliminar, como en el boceto 44; sola si no organizas. */
  leaveRow?: ReactNode;
}) {
  return (
    <WithTrip tripId={tripId} refreshable>
      {(trip) => (
        <Details
          trip={trip}
          travelersSection={travelersSection}
          leaveRow={leaveRow}
          publishEntry={publishEntry}
          publishInReview={publishInReview}
        />
      )}
    </WithTrip>
  );
}

function Details({
  trip,
  travelersSection,
  leaveRow,
  publishEntry,
  publishInReview,
}: {
  trip: Trip;
  travelersSection: ReactNode;
  leaveRow: ReactNode;
  publishEntry: (() => void) | undefined;
  publishInReview: boolean;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const reopen = useReopenTrip(trip.id);
  const [error, setError] = useState<string | null>(null);
  const dates = formatDateRange(trip.startDate, trip.endDate);
  const base = `/viajes/${trip.id}`;
  const edit = () => {
    router.push(`${base}/editar`);
  };
  const editable = canEditPlan(trip);
  // Editar el viaje necesita red: sin ella, «Editar» se ve apagado y dice por qué.
  const online = useIsOnline();

  return (
    <TripScreen
      label={t("viajes.details.title")}
      {...(editable
        ? {
            action: {
              icon: "pencil",
              label: t("viajes.details.edit"),
              onPress: edit,
              disabled: !online,
              ...(online ? {} : { hint: t("sinconexion.needsNetwork") }),
            },
          }
        : {})}
      gap={spacing.md}
    >
      <TripCard
        compact
        id={trip.id}
        title={trip.name}
        dates={`${dates} · ${t("viajes.details.nights", { count: trip.dayCount - 1 })}`}
        subtitle={`${trip.destination.name} · ${t("viajes.details.stops", { count: trip.stopCount })}`}
        badge={tripBadge(t, trip)}
      />
      <Group>
        {/* Un viaje guardado en el móvil antes de la fase 6a no trae `plan`: cuenta como sin plan. */}
        {!trip.plan ? null : (
          <>
            <PlanRow trip={trip} plan={trip.plan} />
            <View style={styles.divider} />
          </>
        )}
        <DetailRow
          icon="calendar"
          title={t("viajes.details.datesAndDestination")}
          body={`${trip.destination.name} · ${dates}`}
          {...(editable && online ? { chevron: true, onPress: edit } : {})}
        />
      </Group>
      {publishEntry === undefined || !isOrganizer(trip) || trip.stopCount === 0 ? null : (
        <Group>
          <DetailRow
            chevron
            icon="list"
            title={t("viajes.details.publish")}
            body={t(
              publishInReview ? "viajes.details.publishInReview" : "viajes.details.publishBody",
            )}
            disabled={!online}
            onPress={publishEntry}
          />
        </Group>
      )}
      {travelersSection}
      {isOrganizer(trip) ? (
        <Group>
          {trip.archived ? (
            <DetailRow
              icon="download"
              title={t("viajes.details.reopen")}
              body={t("viajes.details.reopenBody")}
              disabled={!online}
              onPress={() => {
                setError(null);
                void reopen().then((result) => {
                  if (!result.ok) setError(t("viajes.details.reopenError"));
                });
              }}
            />
          ) : (
            <DetailRow
              icon="download"
              title={t("viajes.details.archive")}
              body={t("viajes.details.archiveBody")}
              disabled={!online}
              onPress={() => {
                router.push(`${base}/archivar`);
              }}
            />
          )}
          <View style={styles.divider} />
          {leaveRow !== undefined && leaveRow !== null ? (
            <>
              {leaveRow}
              <View style={styles.divider} />
            </>
          ) : null}
          <DetailRow
            danger
            icon="trash"
            title={t("viajes.details.delete")}
            body={t("viajes.details.deleteBody")}
            disabled={!online}
            onPress={() => {
              router.push(`${base}/eliminar`);
            }}
          />
        </Group>
      ) : leaveRow !== undefined && leaveRow !== null ? (
        <Group>{leaveRow}</Group>
      ) : null}
      {error !== null ? <FieldError message={error} /> : null}
    </TripScreen>
  );
}

/** «<plan> · Plan de <autor>»: el plan usado en el viaje, con cuántas paradas quedan de él. */
function PlanRow({ trip, plan }: { trip: Trip; plan: NonNullable<Trip["plan"]> }) {
  const { t } = useTranslation();
  const router = useRouter();
  const stops = trip.days
    .flatMap((day) => day.stops)
    .filter((stop) => stop.sourcePlan?.planId === plan.planId).length;
  const by = t("viajes.details.planBy", { name: plan.authorName });
  return (
    <DetailRow
      icon="list"
      chevron
      title={plan.title}
      body={stops === 0 ? by : `${by} · ${t("viajes.details.stops", { count: stops })}`}
      onPress={() => {
        router.push(`/planes/${plan.planId}`);
      }}
    />
  );
}

/** Tarjeta blanca de filas de la ficha (la usa también la sección de viajeros). */
export function Group({ children }: { children: React.ReactNode }) {
  return <View style={styles.group}>{children}</View>;
}

/** Fila de la ficha: icono, título, explicación y, si hace falta, la flecha. */
export function DetailRow({
  icon,
  title,
  body,
  danger = false,
  chevron = false,
  disabled = false,
  onPress,
}: {
  icon: IconName;
  title: string;
  body: string;
  danger?: boolean;
  chevron?: boolean;
  /** Sin red la fila se ve apagada y dice por qué («Necesita conexión»). */
  disabled?: boolean;
  /** Sin `onPress` la fila solo informa («Solo ver» no edita las fechas). */
  onPress?: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Pressable
      {...(onPress === undefined
        ? { accessible: true, accessibilityLabel: `${title}, ${body}` }
        : {
            accessibilityRole: "button",
            accessibilityLabel: `${title}, ${body}`,
            accessibilityState: { disabled },
            ...(disabled ? { accessibilityHint: t("sinconexion.needsNetwork") } : {}),
            onPress,
          })}
      disabled={onPress === undefined || disabled}
      style={[
        styles.row,
        (chevron || onPress === undefined) && styles.rowCompact,
        disabled && styles.rowDisabled,
      ]}
    >
      <Icon
        name={icon}
        size={iconSize.back}
        color={
          danger
            ? colors.danger
            : chevron || onPress === undefined
              ? colors.accent
              : colors.textSecondary
        }
      />
      <View style={styles.texts}>
        <NativeText style={[styles.title, danger && styles.titleDanger]}>{title}</NativeText>
        <NativeText style={styles.body}>{body}</NativeText>
        {disabled ? (
          <NativeText style={styles.reason}>{t("sinconexion.needsNetwork")}</NativeText>
        ) : null}
      </View>
      {chevron ? (
        <Icon name="chevron-right" size={iconSize.text} color={colors.textSecondary} />
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  group: { backgroundColor: colors.white, borderRadius: radius.sm, padding: spacing.sm },
  divider: { height: 1, backgroundColor: colors.border, marginVertical: spacing.xxs },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    minHeight: controlHeight.row,
  },
  rowCompact: { minHeight: controlHeight.min },
  rowDisabled: { opacity: opacity.disabled },
  texts: { flex: 1, minWidth: 0 },
  title: { ...typography.rowTitle, color: colors.text },
  titleDanger: { color: colors.danger },
  body: { ...typography.captionSmall, color: colors.textSecondary },
  reason: { ...typography.captionSmall, color: colors.warning },
});
