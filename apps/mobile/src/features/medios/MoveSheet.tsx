import { Button, CircleIconButton, colors, radius, spacing, typography } from "@app/ui";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Modal, ScrollView, StyleSheet, Text as NativeText, View } from "react-native";
import { FieldError } from "../../ui";
import { useIsOnline } from "../sinconexion";
import { initialDay, type Trip, useTrip } from "../viajes";
import { StopPicker } from "./StopPicker";
import { type TripMedia, useMoveManyMedia } from "./useTripMedia";

/**
 * La hoja «Mover a…» (boceto VisorAccionesB): un día del viaje y, si se quiere, una de sus paradas,
 * para todos los medios que llegan. `onDone(true)` cuando quedan movidos; `false` si se cierra.
 */
export function MoveSheet({
  tripId,
  media,
  onDone,
}: {
  tripId: string;
  media: readonly TripMedia[];
  onDone: (moved: boolean) => void;
}) {
  const trip = useTrip(tripId).data;
  if (trip === undefined) return null;
  return <Sheet trip={trip} media={media} onDone={onDone} />;
}

function Sheet({
  trip,
  media,
  onDone,
}: {
  trip: Trip;
  media: readonly TripMedia[];
  onDone: (moved: boolean) => void;
}) {
  const { t } = useTranslation();
  const move = useMoveManyMedia(trip.id);
  const online = useIsOnline();
  const only = media.length === 1 ? media[0] : undefined;
  // El día que dice la fecha de la foto, si es del viaje.
  const detected =
    trip.days.find((day) => day.date === only?.takenAt?.slice(0, 10))?.dayNumber ?? null;
  const [initial] = useState(() => {
    const day = only?.dayNumber ?? detected ?? initialDay(trip);
    const stopId = only !== undefined && only.dayNumber === day ? only.stopId : null;
    return { day, stopId };
  });
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  return (
    <PlaceSheet
      trip={trip}
      title={t("medios.place.moveTitle")}
      confirmLabel={t("medios.place.moveHere")}
      initial={initial}
      hint={detected === null ? undefined : t("medios.place.detected", { day: detected })}
      error={failed ? t("medios.place.error") : null}
      busy={busy}
      disabled={!online}
      disabledReason={online ? undefined : t("sinconexion.needsNetwork")}
      onClose={() => {
        if (!busy) onDone(false);
      }}
      onConfirm={(place) => {
        setBusy(true);
        setFailed(false);
        void move(media, place).then((pending) => {
          setBusy(false);
          if (pending.length === 0) onDone(true);
          else setFailed(true);
        });
      }}
    />
  );
}

/** Hoja con un día del viaje y, si se quiere, una de sus paradas. */
export function PlaceSheet({
  trip,
  title,
  confirmLabel,
  initial,
  hint,
  error = null,
  busy = false,
  disabled = false,
  disabledReason,
  onClose,
  onConfirm,
}: {
  trip: Trip;
  title: string;
  confirmLabel: string;
  initial: { day: number; stopId: string | null };
  hint?: string | undefined;
  error?: string | null;
  busy?: boolean;
  disabled?: boolean;
  disabledReason?: string | undefined;
  onClose: () => void;
  onConfirm: (place: { dayNumber: number; stopId: string | null }) => void;
}) {
  const { t } = useTranslation();
  const [place, setPlace] = useState(initial);
  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.screen}>
        <View accessibilityViewIsModal style={styles.sheet}>
          <View style={styles.handle} />
          <View style={styles.header}>
            <NativeText accessibilityRole="header" style={styles.title}>
              {title}
            </NativeText>
            <CircleIconButton
              icon="close"
              accessibilityLabel={t("medios.place.close")}
              onPress={onClose}
            />
          </View>
          <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
            <StopPicker
              sheet
              trip={trip}
              day={place.day}
              stopId={place.stopId}
              focusDay={place.day}
              hint={hint}
              onChange={(day, stopId) => {
                setPlace({ day, stopId });
              }}
            />
          </ScrollView>
          {error === null ? null : <FieldError message={error} />}
          <Button
            label={confirmLabel}
            disabled={disabled}
            {...(disabledReason === undefined ? {} : { disabledReason })}
            loading={busy}
            onPress={() => {
              onConfirm({ dayNumber: place.day, stopId: place.stopId });
            }}
          />
        </View>
      </View>
    </Modal>
  );
}

const HANDLE = { width: 40, height: 4 };

const styles = StyleSheet.create({
  screen: { flex: 1, justifyContent: "flex-end", backgroundColor: colors.overlay },
  sheet: {
    maxHeight: "90%",
    backgroundColor: colors.background,
    borderTopLeftRadius: radius.pill,
    borderTopRightRadius: radius.pill,
    paddingHorizontal: spacing.lg3,
    paddingTop: spacing.sm,
    paddingBottom: spacing.lg,
    gap: spacing.sm,
  },
  handle: {
    alignSelf: "center",
    width: HANDLE.width,
    height: HANDLE.height,
    borderRadius: HANDLE.height / 2,
    backgroundColor: colors.border,
  },
  header: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  title: { ...typography.title, color: colors.text, flex: 1 },
  scroll: { flexGrow: 0, flexShrink: 1 },
  content: { gap: spacing.sm },
});
