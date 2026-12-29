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
  const [place, setPlace] = useState(() => {
    const day = only?.dayNumber ?? detected ?? initialDay(trip);
    const stopId = only !== undefined && only.dayNumber === day ? only.stopId : null;
    return { day, stopId };
  });
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const close = () => {
    if (!busy) onDone(false);
  };
  const save = async () => {
    setBusy(true);
    setFailed(false);
    const pending = await move(media, { dayNumber: place.day, stopId: place.stopId });
    setBusy(false);
    if (pending.length === 0) onDone(true);
    else setFailed(true);
  };
  return (
    <Modal visible transparent animationType="slide" onRequestClose={close}>
      <View style={styles.screen}>
        <View accessibilityViewIsModal style={styles.sheet}>
          <View style={styles.handle} />
          <View style={styles.header}>
            <NativeText accessibilityRole="header" style={styles.title}>
              {t("medios.place.moveTitle")}
            </NativeText>
            <CircleIconButton
              icon="close"
              accessibilityLabel={t("medios.place.close")}
              onPress={close}
            />
          </View>
          <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
            <StopPicker
              sheet
              trip={trip}
              day={place.day}
              stopId={place.stopId}
              focusDay={place.day}
              hint={detected === null ? undefined : t("medios.place.detected", { day: detected })}
              onChange={(day, stopId) => {
                setPlace({ day, stopId });
              }}
            />
          </ScrollView>
          {failed ? <FieldError message={t("medios.place.error")} /> : null}
          <Button
            label={t("medios.place.moveHere")}
            disabled={!online}
            loading={busy}
            onPress={() => {
              void save();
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
