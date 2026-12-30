import { formatMoney, sumByCurrency } from "@app/shared";
import {
  Button,
  colors,
  controlHeight,
  coverGradientFor,
  coverGradientPoints,
  Icon,
  type IconName,
  iconSize,
  opacity,
  radius,
  spacing,
  typography,
  useTabBarClearance,
} from "@app/ui";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, ScrollView, StyleSheet, Text as NativeText, View } from "react-native";
import { useGoBack } from "../../navigation/useGoBack";
import { kvStore, NeedsNetwork, OfflineBanner, useIsOnline } from "../sinconexion";
import type { Stop, Trip } from "./api";
import { initialDay as dayToOpen, useStopMeta } from "./ItineraryParts";
import { LegRow } from "./LegRow";
import { type MediaByStop, PhotoStopCard } from "./PhotoStops";
import { todayIso } from "./calendar";
import { canEditPlan, isOrganizer } from "./roles";
import { type CoverSource, dayCover, TimelineHeader } from "./TimelineHeader";
import { useTripBanner, useTripRefreshControl, WithTrip } from "./ui";

export type TimelineView = "compact" | "photos";

/** Dónde recuerda el móvil la vista elegida del Plan de cada viaje. */
export const timelineViewKey = (tripId: string) => `timelineView.${tripId}`;

type TimelineProps = {
  /** Día con el que abre (`?dia=`); si no, el de hoy en un viaje en curso o el 1. */
  initialDay?: number;
  /** Vista con la que abre (`?vista=fotos`); si no, la que se recuerda en el móvil. */
  initialView?: TimelineView;
  /** Primera foto de cada parada, por id: de ahí salen la portada del día y las miniaturas. */
  covers?: Readonly<Record<string, CoverSource | undefined>>;
  /** Miniatura de la primera foto de cada parada, por id: la de las filas. */
  thumbs?: Readonly<Record<string, CoverSource | undefined>>;
  /** Cuántas fotos y vídeos tiene el viaje (`null` mientras no se sabe). */
  mediaCount?: { photos: number; videos: number } | null;
  travelerCount?: number | null;
  /** Carrusel de cada parada «Con fotos»; sin él no hay conmutador de vista. */
  mediaByStop?: MediaByStop;
  /** Las fotos del día sin parada («Más fotos de este día»), o `null` si no hay. */
  moreForDay?: (dayNumber: number) => ReactNode;
  /** Abre la hoja «Añadir»; sin él no hay «Añadir» (quien solo mira). */
  onAdd?: () => void;
  /** Abre «Publicar» con este viaje: se ofrece a quien organiza cuando ya ha terminado. */
  onPublish?: () => void;
};

/**
 * Plan del viaje con cabecera de foto (boceto TimelineFoto): la portada del día, los días en una
 * tarjeta, el resumen del día con el conmutador de vista, las paradas con su tramo y «Editar
 * itinerario». Lo que es de `medios` (portadas, carruseles, fotos sueltas, «Añadir») llega de la
 * ruta: `viajes` no lo conoce.
 */
export function TimelineScreen({
  tripId,
  onRefreshMedia,
  ...props
}: TimelineProps & {
  tripId: string;
  /** Vuelve a pedir las fotos al deslizar para recargar, junto al viaje. */
  onRefreshMedia?: () => Promise<unknown>;
}) {
  return (
    <WithTrip
      tripId={tripId}
      refreshable
      tabs
      {...(onRefreshMedia === undefined ? {} : { alsoRefresh: [onRefreshMedia] })}
    >
      {(trip) => <Timeline trip={trip} {...props} />}
    </WithTrip>
  );
}

/** La vista elegida: la que pide la ruta o, si no pide ninguna, la que se recuerda en el móvil. */
function useTimelineView(tripId: string, requested: TimelineView | undefined) {
  const [view, setView] = useState<TimelineView>(requested ?? "compact");
  const chosen = useRef(false);
  useEffect(() => {
    if (requested !== undefined) return;
    let live = true;
    void kvStore.getItem(timelineViewKey(tripId)).then((stored) => {
      // Si ya se eligió una mientras se leía, gana esa.
      if (live && !chosen.current && (stored === "compact" || stored === "photos")) setView(stored);
    });
    return () => {
      live = false;
    };
  }, [tripId, requested]);
  const choose = (next: TimelineView) => {
    chosen.current = true;
    setView(next);
    void kvStore.setItem(timelineViewKey(tripId), next);
  };
  return [view, choose] as const;
}

/** La nota del autor vale solo si las dos paradas salen de la misma versión del mismo plan. */
const legNote = (stop: Stop, next: Stop): string | null =>
  stop.sourcePlan &&
  next.sourcePlan &&
  stop.sourcePlan.planId === next.sourcePlan.planId &&
  stop.sourcePlan.version === next.sourcePlan.version
    ? (stop.travelNote ?? null)
    : null;

function Timeline({
  trip,
  initialDay,
  initialView,
  covers = {},
  thumbs = {},
  mediaCount = null,
  travelerCount = null,
  mediaByStop,
  moreForDay,
  onAdd,
  onPublish,
}: TimelineProps & { trip: Trip }) {
  const { t } = useTranslation();
  const router = useRouter();
  const goBack = useGoBack("/mis-viajes");
  const refreshControl = useTripRefreshControl();
  const clearance = useTabBarClearance();
  const banner = useTripBanner();
  const online = useIsOnline();
  const [day, setDay] = useState(() =>
    Math.min(Math.max(initialDay ?? dayToOpen(trip), 1), trip.dayCount),
  );
  const [view, setView] = useTimelineView(trip.id, initialView);
  const base = `/viajes/${trip.id}`;
  const stops = trip.days.find((d) => d.dayNumber === day)?.stops ?? [];
  const photos = mediaByStop !== undefined && view === "photos";
  const budget = sumByCurrency(stops.map((stop) => stop.estimatedCost))
    .map((money) => t("viajes.itinerary.approx", { amount: formatMoney(money) }))
    .join(" + ");
  const summary = [t("viajes.photosView.stops", { count: stops.length }), budget]
    .filter((part) => part !== "")
    .join(" · ");
  const more = photos ? (moreForDay?.(day) ?? null) : null;
  const open = (stop: Stop) => {
    router.push(`${base}/parada/${stop.id}`);
  };

  return (
    <View style={styles.screen}>
      {banner}
      <ScrollView
        keyboardShouldPersistTaps="handled"
        {...(refreshControl === undefined ? {} : { refreshControl })}
        style={styles.flex}
      >
        <TimelineHeader
          trip={trip}
          day={day}
          cover={dayCover(stops, covers)}
          mediaCount={mediaCount}
          travelerCount={travelerCount}
          onBack={goBack}
          onAdd={onAdd}
          onOpenAlbum={() => {
            router.push(`${base}/fotos`);
          }}
          onOpenDiary={() => {
            router.push(`${base}/diario`);
          }}
          onOpenDetails={() => {
            router.push(`${base}/ficha`);
          }}
          onSelectDay={setDay}
        />
        <View style={[styles.content, { paddingBottom: clearance }]}>
          <OfflineBanner />
          {onPublish !== undefined &&
          isOrganizer(trip) &&
          trip.stopCount > 0 &&
          trip.endDate < todayIso() ? (
            <View style={styles.invite}>
              <NativeText style={styles.inviteText}>
                {t("viajes.timeline.publishInvite")}
              </NativeText>
              <Button
                variant="secondary"
                label={t("viajes.timeline.publish")}
                disabled={!online}
                {...(online ? {} : { disabledReason: t("sinconexion.needsNetwork") })}
                onPress={onPublish}
              />
            </View>
          ) : null}
          <View style={styles.summary}>
            <NativeText style={styles.summaryText}>{summary}</NativeText>
            {mediaByStop === undefined ? null : (
              <View style={styles.toggle}>
                <ViewButton
                  icon="list"
                  label={t("viajes.timeline.compactView")}
                  selected={view === "compact"}
                  onPress={() => {
                    setView("compact");
                  }}
                />
                <ViewButton
                  icon="image"
                  label={t("viajes.timeline.photosView")}
                  selected={view === "photos"}
                  onPress={() => {
                    setView("photos");
                  }}
                />
              </View>
            )}
          </View>
          {stops.length === 0 ? (
            <NativeText style={styles.empty}>{t("viajes.itinerary.emptyDay")}</NativeText>
          ) : null}
          {stops.map((stop, index) => {
            const next = stops[index + 1];
            return (
              <View key={stop.id}>
                {photos ? (
                  <PhotoStopCard
                    stop={stop}
                    slot={mediaByStop[stop.id]}
                    onPress={() => {
                      open(stop);
                    }}
                  />
                ) : (
                  <TimelineRow
                    stop={stop}
                    cover={thumbs[stop.id] ?? null}
                    onPress={() => {
                      open(stop);
                    }}
                  />
                )}
                {/* El último tramo del día no se pinta. */}
                {next === undefined ? null : (
                  <LegRow
                    travel={next.travelFromPrevious}
                    travelNote={legNote(stop, next)}
                    from={stop.place}
                    to={next.place}
                  />
                )}
              </View>
            );
          })}
          {more === null ? null : (
            <View style={styles.more}>
              <NativeText accessibilityRole="text" style={styles.moreTitle}>
                {t("viajes.timeline.moreOfDay")}
              </NativeText>
              {more}
            </View>
          )}
          {canEditPlan(trip) ? (
            <>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("viajes.itinerary.edit")}
                accessibilityState={{ disabled: !online }}
                {...(online ? {} : { accessibilityHint: t("sinconexion.needsNetwork") })}
                disabled={!online}
                onPress={() => {
                  router.push(`${base}/itinerario`);
                }}
                style={[styles.edit, !online && styles.disabled]}
              >
                <Icon name="pencil" size={iconSize.text} color={colors.accent} />
                <NativeText style={styles.editText}>{t("viajes.itinerary.edit")}</NativeText>
              </Pressable>
              <NeedsNetwork />
            </>
          ) : null}
        </View>
      </ScrollView>
    </View>
  );
}

/** Uno de los dos iconos del conmutador de vista; el elegido, en oscuro. */
function ViewButton({
  icon,
  label,
  selected,
  onPress,
}: {
  icon: IconName;
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      hitSlop={spacing.xxs}
      onPress={onPress}
      style={[styles.viewButton, selected && styles.viewButtonSelected]}
    >
      <Icon name={icon} size={iconSize.text} color={selected ? colors.white : colors.text} />
    </Pressable>
  );
}

/** Una parada sin tarjeta: miniatura (su primera foto o su degradado), hora, nombre y datos. */
function TimelineRow({
  stop,
  cover,
  onPress,
}: {
  stop: Stop;
  cover: CoverSource | null;
  onPress: () => void;
}) {
  const meta = useStopMeta()(stop);
  const label = [stop.startTime, stop.place.name, meta]
    .filter((part) => part !== null && part !== "")
    .join(", ");
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={styles.row}
    >
      <LinearGradient
        colors={coverGradientFor(stop.id)}
        start={coverGradientPoints.start}
        end={coverGradientPoints.end}
        style={styles.thumb}
      >
        {cover === null ? null : (
          <Image
            testID={`timeline-thumb-${stop.id}`}
            accessibilityIgnoresInvertColors
            source={cover}
            contentFit="cover"
            style={StyleSheet.absoluteFill}
          />
        )}
      </LinearGradient>
      <View style={styles.rowText}>
        {stop.startTime === null ? null : (
          <NativeText style={styles.time}>{stop.startTime}</NativeText>
        )}
        <NativeText numberOfLines={2} style={styles.name}>
          {stop.place.name}
        </NativeText>
        {meta === "" ? null : <NativeText style={styles.meta}>{meta}</NativeText>}
      </View>
    </Pressable>
  );
}

// Medidas del boceto TimelineFoto: miniatura de 60 y botones del conmutador de 40.
const THUMB = 60;
const VIEW_BUTTON = controlHeight.compact;

const styles = StyleSheet.create({
  invite: {
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.sm,
    backgroundColor: colors.accentLight,
  },
  inviteText: { ...typography.bodyStrong, color: colors.text },
  screen: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  content: { paddingHorizontal: spacing.lg3, paddingTop: spacing.md2 },
  summary: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md,
    marginBottom: spacing.xs,
  },
  summaryText: { ...typography.secondary, flexShrink: 1, color: colors.textSecondary },
  toggle: {
    flexDirection: "row",
    gap: spacing.xxs,
    padding: spacing.xxs,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.pill - spacing.xxs,
    backgroundColor: colors.white,
  },
  viewButton: {
    width: VIEW_BUTTON,
    minHeight: VIEW_BUTTON,
    borderRadius: VIEW_BUTTON / 2,
    alignItems: "center",
    justifyContent: "center",
  },
  viewButtonSelected: { backgroundColor: colors.text },
  empty: { ...typography.secondary, color: colors.textBody, marginTop: spacing.md },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md2,
    paddingVertical: spacing.xs2,
  },
  thumb: { width: THUMB, minHeight: THUMB, borderRadius: radius.sm, overflow: "hidden" },
  rowText: { flex: 1, minWidth: 0 },
  time: { ...typography.captionStrong, color: colors.accent },
  name: { ...typography.optionTitle, color: colors.text },
  meta: { ...typography.caption, color: colors.textSecondary },
  more: { gap: spacing.sm2, marginTop: spacing.lg },
  moreTitle: { ...typography.label, color: colors.text },
  edit: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    minHeight: controlHeight.min,
    marginTop: spacing.xxs,
  },
  editText: { ...typography.label, color: colors.accent },
  disabled: { opacity: opacity.disabled },
});
