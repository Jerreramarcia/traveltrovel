import { Button, DiscardDialog, spacing, typography, colors } from "@app/ui";
import { useRouter } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text as NativeText, View } from "react-native";
import { FieldError, QueryErrorCard } from "../../ui";
import { useIsOnline } from "../sinconexion";
import { type Trip, TripScreen, WithTrip } from "../viajes";
import { buildAlbum } from "./album";
import { MediaGrid } from "./MediaGrid";
import { MoveSheet } from "./MoveSheet";
import { shortDate } from "./parts";
import { canEditPhoto } from "./roles";
import { type TripMedia, useDeleteMedia, useTripMedia } from "./useTripMedia";

/**
 * Las fotos y vídeos de un día (boceto FotosDia). «Seleccionar» marca varios para moverlos o
 * borrarlos; solo los propios, o todos si organizas.
 */
export function DayGridScreen({
  tripId,
  dayNumber,
  selecting = false,
}: {
  tripId: string;
  dayNumber: number;
  /** Abre ya seleccionando (maqueta: boceto FotosDia). */
  selecting?: boolean;
}) {
  return (
    <WithTrip tripId={tripId} refreshable>
      {(trip) => <Grid trip={trip} dayNumber={dayNumber} initiallySelecting={selecting} />}
    </WithTrip>
  );
}

function Grid({
  trip,
  dayNumber,
  initiallySelecting,
}: {
  trip: Trip;
  dayNumber: number;
  initiallySelecting: boolean;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const online = useIsOnline();
  const { media, loaded, error, refetch } = useTripMedia(trip.id);
  const remove = useDeleteMedia(trip.id);
  const [selection, setSelection] = useState<ReadonlySet<string> | null>(
    initiallySelecting ? new Set() : null,
  );
  const [moving, setMoving] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const order = buildAlbum(media, trip).order;
  const day = trip.days.find((one) => one.dayNumber === dayNumber);
  const items = media.filter((one) => one.dayNumber === dayNumber);
  const chosen = items.filter((one) => selection?.has(one.id) === true);
  const canSelect = items.some((one) => canEditPhoto(trip, one));
  // Por qué están apagados «Mover» y «Borrar».
  // Se dice una sola vez, bajo los dos.
  const whyOff = !online
    ? t("sinconexion.needsNetwork")
    : chosen.length === 0
      ? t("medios.pick.chooseOne")
      : undefined;
  const offHint = whyOff === undefined ? {} : { hint: whyOff };

  const press = (one: TripMedia) => {
    if (selection === null) {
      router.push(`/viajes/${trip.id}/fotos/${one.id}`);
      return;
    }
    const next = new Set(selection);
    if (!next.delete(one.id)) next.add(one.id);
    setSelection(next);
  };

  const deleteChosen = async () => {
    setConfirming(false);
    setBusy(true);
    setFailed(false);
    const pending = new Set<string>();
    for (const one of chosen) {
      if (!(await remove(one))) pending.add(one.id);
    }
    setBusy(false);
    // Lo que no se borró se queda marcado para reintentar.
    setSelection(pending.size === 0 ? null : pending);
    setFailed(pending.size > 0);
  };

  return (
    <>
      <TripScreen
        label={t("medios.album.backLabel")}
        {...(day === undefined
          ? {}
          : {
              title: t("medios.album.day", { day: day.dayNumber, date: shortDate(day.date) }),
              titleSize: "largeTitle" as const,
            })}
        gap={spacing.md}
        {...(!canSelect
          ? {}
          : {
              action: {
                label: t(selection === null ? "medios.album.select" : "medios.album.cancelSelect"),
                onPress: () => {
                  setSelection(selection === null ? new Set() : null);
                  setFailed(false);
                },
              },
            })}
        {...(selection === null
          ? {}
          : {
              footer: (
                <View style={styles.footerWithReason}>
                  <View style={styles.footer}>
                    <View style={styles.half}>
                      <Button
                        label={t("medios.grid.move", { count: chosen.length })}
                        icon="folder-move"
                        disabled={!online || busy || chosen.length === 0}
                        {...offHint}
                        onPress={() => {
                          setMoving(true);
                        }}
                      />
                    </View>
                    <View style={styles.half}>
                      <Button
                        label={t("medios.grid.delete", { count: chosen.length })}
                        icon="trash"
                        variant="secondary"
                        loading={busy}
                        disabled={!online || chosen.length === 0}
                        {...offHint}
                        onPress={() => {
                          setConfirming(true);
                        }}
                      />
                    </View>
                  </View>
                  {whyOff === undefined ? null : (
                    <NativeText style={styles.reason}>{whyOff}</NativeText>
                  )}
                </View>
              ),
            })}
      >
        {error === null ? null : (
          <QueryErrorCard
            message={t("medios.album.error")}
            onRetry={() => {
              void refetch();
            }}
          />
        )}
        {failed ? <FieldError message={t("medios.grid.deleteError")} /> : null}
        {items.length === 0 ? (
          !loaded || error !== null ? null : (
            <NativeText style={styles.count}>{t("medios.grid.empty")}</NativeText>
          )
        ) : (
          <>
            <NativeText style={styles.count}>
              {selection === null
                ? t("medios.grid.count", { count: items.length })
                : t("medios.grid.selected", { count: chosen.length, total: items.length })}
            </NativeText>
            <MediaGrid
              trip={trip}
              media={items}
              numberOf={(one) => order.indexOf(one) + 1}
              onPress={press}
              selected={selection ?? undefined}
              selectable={(one) => canEditPhoto(trip, one)}
            />
          </>
        )}
      </TripScreen>
      {moving ? (
        <MoveSheet
          tripId={trip.id}
          media={chosen}
          onDone={(moved) => {
            setMoving(false);
            if (moved) setSelection(null);
          }}
        />
      ) : null}
      <DiscardDialog
        visible={confirming}
        title={t("medios.grid.deleteTitle", { count: chosen.length })}
        message={t("medios.grid.deleteBody")}
        keepLabel={t("medios.grid.cancel")}
        discardLabel={t("medios.grid.deleteConfirm")}
        onKeep={() => {
          setConfirming(false);
        }}
        onDiscard={() => {
          void deleteChosen();
        }}
      />
    </>
  );
}

const styles = StyleSheet.create({
  count: { ...typography.secondary, color: colors.textBody },
  footerWithReason: { gap: spacing.xs2 },
  footer: { flexDirection: "row", gap: spacing.sm2 },
  reason: { ...typography.caption, color: colors.textSecondary, textAlign: "center" },
  half: { flex: 1 },
});
