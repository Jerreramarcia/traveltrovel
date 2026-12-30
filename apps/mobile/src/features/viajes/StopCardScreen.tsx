import { formatMoney } from "@app/shared";
import {
  borderWidth,
  Button,
  CircleIconButton,
  colors,
  controlHeight,
  Icon,
  iconSize,
  opacity,
  radius,
  spacing,
  typography,
} from "@app/ui";
import { type ReactNode, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, ScrollView, StyleSheet, Text as NativeText, View } from "react-native";
import { useToast } from "../../lib/toast";
import { FieldError, TextAction } from "../../ui";
import { useGoBack } from "../../navigation/useGoBack";
import { StateScreen } from "../sistema";
import { NeedsNetwork, useIsOnline } from "../sinconexion";
import type { Stop, Trip } from "./api";
import { formatDuration, formatStopTime, formatTravel } from "./format";
import { DayTabs } from "./ItineraryParts";
import { openInMaps } from "./openInMaps";
import { canEditPlan } from "./roles";
import { StopForm } from "./StopForm";
import { useTripRefreshControl, WithTrip } from "./ui";
import { useDeleteStop, useMoveStop, useUpdateStop } from "./useTrips";

/** Lo que recibe la sección de fotos de una parada: `back` y `heading` los coloca ella. */
export type StopMediaSlotProps = {
  dayNumber: number;
  back: ReactNode;
  heading: ReactNode;
};
type MediaSlot = (slot: StopMediaSlotProps) => ReactNode;

/**
 * Tarjeta de una parada: sus datos, abrirla en Mapas, editarla, moverla de día o eliminarla.
 * «Solo ver» solo la consulta y la abre en Mapas. Las fotos llegan de la ruta (`media`): `viajes` no
 * conoce `medios`.
 */
export function StopCardScreen({
  tripId,
  stopId,
  media,
  alsoRefresh = [],
}: {
  tripId: string;
  stopId: string;
  media?: MediaSlot;
  /** Recargas de lo que añade la ruta, que se hacen con la del viaje. */
  alsoRefresh?: (() => Promise<unknown>)[];
}) {
  return (
    <WithTrip tripId={tripId} refreshable alsoRefresh={alsoRefresh}>
      {(trip) => <Card trip={trip} stopId={stopId} media={media} />}
    </WithTrip>
  );
}

function Card({
  trip,
  stopId,
  media,
}: {
  trip: Trip;
  stopId: string;
  media: MediaSlot | undefined;
}) {
  const { t } = useTranslation();
  const goBack = useGoBack(`/viajes/${trip.id}`);
  const day = trip.days.find((d) => d.stops.some((s) => s.id === stopId));
  const stop = day?.stops.find((s) => s.id === stopId);
  if (day === undefined || stop === undefined) {
    return (
      <StateScreen
        kind="error"
        title={t("viajes.stop.notFoundTitle")}
        message={t("viajes.stop.notFoundBody")}
        primary={{
          label: t("viajes.stop.back"),
          onPress: () => {
            goBack();
          },
        }}
      />
    );
  }
  const index = day.stops.indexOf(stop);
  return (
    <StopDetails trip={trip} stop={stop} index={index} total={day.stops.length} media={media} />
  );
}

function StopDetails({
  trip,
  stop,
  index,
  total,
  media,
}: {
  trip: Trip;
  stop: Stop;
  index: number;
  total: number;
  media: MediaSlot | undefined;
}) {
  const { t } = useTranslation();
  const goBack = useGoBack(`/viajes/${trip.id}`);
  const move = useMoveStop(trip.id);
  const update = useUpdateStop(trip.id);
  const remove = useDeleteStop(trip.id);
  const toast = useToast();
  const [picking, setPicking] = useState(false);
  const moving = useRef(false);
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<"open" | "move" | "delete" | null>(null);
  const refreshControl = useTripRefreshControl();
  const editable = canEditPlan(trip);
  // Editar, eliminar y abrir el mapa necesitan red: sin ella se ven apagados y dicen por qué.
  const online = useIsOnline();

  const time = formatStopTime(stop.startTime, stop.durationMinutes);
  const lines = [
    time,
    stop.durationMinutes === null ? null : formatDuration(stop.durationMinutes),
    stop.estimatedCost === null
      ? null
      : t("viajes.itinerary.approx", { amount: formatMoney(stop.estimatedCost) }),
  ].filter((line) => line !== null);

  const moveToDay = async (dayNumber: number) => {
    setPicking(false);
    if (dayNumber === stop.dayNumber || moving.current) return;
    moving.current = true;
    setError(null);
    const from = { dayNumber: stop.dayNumber, index, startTime: stop.startTime };
    // Al final del día de destino: `index` es el índice final tras sacarla de su día.
    const target = trip.days.find((d) => d.dayNumber === dayNumber)?.stops.length ?? 0;
    const result = await move(stop.id, { dayNumber, index: target });
    moving.current = false;
    if (!result.ok) {
      setError("move");
      return;
    }
    toast.show({
      message: t("viajes.stop.moved", { day: dayNumber }),
      action: {
        label: t("viajes.stop.undo"),
        onPress: () => {
          void undoMove(from);
        },
      },
    });
  };

  // Al aviso se llega aunque ya se haya salido de la parada: el fallo se dice con otro aviso.
  const undoMove = async (from: { dayNumber: number; index: number; startTime: string | null }) => {
    const result = await move(stop.id, { dayNumber: from.dayNumber, index: from.index });
    let ok = result.ok;
    // Al moverla, el servidor le quita la hora si no encaja: se le devuelve.
    if (result.ok && from.startTime !== null) {
      const back = result.data.days.flatMap((d) => d.stops).find((s) => s.id === stop.id);
      if (back?.startTime !== from.startTime) {
        ok = (await update(stop.id, { startTime: from.startTime })).ok;
      }
    }
    if (!ok) toast.show({ message: t("viajes.stop.moveError") });
  };

  const open = () => {
    setError(null);
    openInMaps({ name: stop.place.name, lat: stop.place.lat, lng: stop.place.lng }).catch(() => {
      setError("open");
    });
  };

  const confirmDelete = async () => {
    setError(null);
    const result = await remove(stop.id);
    if (result.ok) goBack();
    else setError("delete");
  };

  const back = (
    <CircleIconButton
      icon="chevron-left"
      variant="onDark"
      accessibilityLabel={t("viajes.stop.back")}
      onPress={() => {
        goBack();
      }}
    />
  );
  const heading = (
    <View style={styles.titles}>
      <NativeText style={styles.position}>
        {t("viajes.stop.position", { day: stop.dayNumber, index: index + 1, total })}
      </NativeText>
      <NativeText accessibilityRole="header" style={styles.title}>
        {stop.place.name}
      </NativeText>
    </View>
  );

  return (
    <View style={styles.screen}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        refreshControl={refreshControl}
        style={styles.flex}
      >
        {media === undefined ? (
          <>
            <View style={styles.topBar}>{back}</View>
            <View style={styles.heading}>{heading}</View>
          </>
        ) : (
          media({ dayNumber: stop.dayNumber, back, heading })
        )}
        <View style={styles.sheet}>
          {editing ? (
            <StopForm
              trip={trip}
              stop={stop}
              onSaved={() => {
                setEditing(false);
              }}
            />
          ) : (
            <>
              <View style={styles.chips}>
                {lines.map((line) => (
                  <View key={line} style={styles.chip}>
                    <NativeText style={styles.chipLabel}>{line}</NativeText>
                  </View>
                ))}
              </View>
              {stop.place.address !== null || stop.travelFromPrevious !== null ? (
                <View style={[styles.card, styles.cardRow]}>
                  <View style={styles.cardIcon}>
                    <Icon name="map-pin" size={iconSize.row} color={colors.accent} />
                  </View>
                  <View style={styles.cardTexts}>
                    <NativeText style={styles.cardTitle}>{t("viajes.stop.howToGet")}</NativeText>
                    {stop.place.address !== null ? (
                      <NativeText style={styles.cardBody}>{stop.place.address}</NativeText>
                    ) : null}
                    {stop.travelFromPrevious !== null ? (
                      <NativeText style={styles.cardBody}>
                        {formatTravel(stop.travelFromPrevious)}
                      </NativeText>
                    ) : null}
                  </View>
                </View>
              ) : null}
              {stop.notes !== null ? (
                <View style={styles.card}>
                  <NativeText style={styles.cardTitle}>{t("viajes.stopForm.notes")}</NativeText>
                  <NativeText style={styles.notes}>{stop.notes}</NativeText>
                </View>
              ) : null}
              {editable && trip.dayCount > 1 ? (
                <View style={styles.card}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`${t("viajes.stop.moveDay")}, ${t("viajes.stop.nowDay", { day: stop.dayNumber })}`}
                    {...(online ? {} : { accessibilityHint: t("sinconexion.needsNetwork") })}
                    accessibilityState={{ disabled: !online, expanded: picking && online }}
                    disabled={!online}
                    onPress={() => {
                      setPicking(!picking);
                    }}
                    style={[styles.cardRow, styles.moveRow, !online && styles.rowDisabled]}
                  >
                    <View style={styles.cardIcon}>
                      <Icon name="folder-move" size={iconSize.row} color={colors.accent} />
                    </View>
                    <View style={styles.cardTexts}>
                      <NativeText style={styles.cardTitle}>{t("viajes.stop.moveDay")}</NativeText>
                      <NativeText style={styles.cardBody}>
                        {t("viajes.stop.nowDay", { day: stop.dayNumber })}
                      </NativeText>
                      {online ? null : (
                        <NativeText style={styles.cardBody}>
                          {t("sinconexion.needsNetwork")}
                        </NativeText>
                      )}
                    </View>
                    <Icon name="chevron-right" size={iconSize.row} color={colors.textSecondary} />
                  </Pressable>
                  {picking && online ? (
                    <DayTabs
                      variant="pills"
                      dayCount={trip.dayCount}
                      selected={stop.dayNumber}
                      onSelect={(dayNumber) => {
                        void moveToDay(dayNumber);
                      }}
                    />
                  ) : null}
                </View>
              ) : null}
              {!editable ? null : confirming ? (
                <View style={styles.section}>
                  <NativeText style={styles.question}>{t("viajes.stop.deleteQuestion")}</NativeText>
                  <Button
                    label={t("viajes.stop.deleteConfirm")}
                    disabled={!online}
                    {...(online ? {} : { hint: t("sinconexion.needsNetwork") })}
                    onPress={() => {
                      void confirmDelete();
                    }}
                  />
                  <TextAction
                    label={t("viajes.stop.deleteCancel")}
                    onPress={() => {
                      setConfirming(false);
                    }}
                  />
                </View>
              ) : (
                <Button
                  label={t("viajes.stop.delete")}
                  variant="secondary"
                  disabled={!online}
                  {...(online ? {} : { hint: t("sinconexion.needsNetwork") })}
                  onPress={() => {
                    setConfirming(true);
                  }}
                />
              )}
              {error !== null ? <FieldError message={t(ERROR_KEYS[error])} /> : null}
            </>
          )}
        </View>
      </ScrollView>
      {editing ? null : (
        <View style={styles.footer}>
          {editable ? (
            <View style={styles.footerSide}>
              <Button
                label={t("viajes.stop.edit")}
                variant="secondary"
                disabled={!online}
                {...(online ? {} : { hint: t("sinconexion.needsNetwork") })}
                onPress={() => {
                  setEditing(true);
                }}
              />
            </View>
          ) : null}
          <View style={styles.footerMain}>
            <Button
              label={t("viajes.stop.openInMaps")}
              disabled={!online}
              {...(online ? {} : { hint: t("sinconexion.needsNetwork") })}
              onPress={open}
            />
            <NeedsNetwork />
          </View>
        </View>
      )}
    </View>
  );
}

const ERROR_KEYS = {
  open: "viajes.stop.openError",
  move: "viajes.stop.moveError",
  delete: "viajes.stop.deleteError",
} as const;

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  topBar: { flexDirection: "row", paddingTop: spacing.lg, paddingHorizontal: spacing.lg },
  heading: { paddingTop: spacing.md, paddingHorizontal: spacing.lg3 },
  titles: { gap: spacing.md },
  sheet: {
    gap: spacing.md,
    paddingTop: spacing.md,
    paddingHorizontal: spacing.lg3,
    paddingBottom: spacing.xl,
  },
  moveRow: { minHeight: controlHeight.compact },
  rowDisabled: { opacity: opacity.disabled },
  position: { ...typography.labelSmall, color: colors.accent },
  title: { ...typography.largeTitle, color: colors.text },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm, marginBottom: spacing.xs },
  chip: {
    paddingVertical: spacing.xs2,
    paddingHorizontal: spacing.md,
    borderRadius: radius.lg,
    borderWidth: borderWidth.thin,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  chipLabel: { ...typography.chipLabel, color: colors.text },
  card: {
    gap: spacing.xs,
    padding: spacing.md2,
    borderRadius: radius.md,
    backgroundColor: colors.white,
  },
  cardRow: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  cardIcon: {
    width: controlHeight.compact,
    height: controlHeight.compact,
    borderRadius: controlHeight.compact / 2,
    backgroundColor: colors.accentLight,
    alignItems: "center",
    justifyContent: "center",
  },
  cardTexts: { flex: 1, minWidth: 0 },
  cardTitle: { ...typography.label, color: colors.text },
  cardBody: { ...typography.caption, color: colors.textSecondary },
  notes: { ...typography.secondary, color: colors.textBody },
  question: { ...typography.bodyStrong, color: colors.text },
  section: { gap: spacing.sm },
  footer: {
    flexDirection: "row",
    gap: spacing.sm2,
    paddingTop: spacing.md,
    paddingHorizontal: spacing.lg3,
    paddingBottom: spacing.lg,
    backgroundColor: colors.white,
    borderTopWidth: borderWidth.thin,
    borderTopColor: colors.border,
  },
  footerSide: { flexShrink: 0 },
  footerMain: { flex: 1 },
});
