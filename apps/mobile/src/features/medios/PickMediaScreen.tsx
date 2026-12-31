import { borderWidth, Button, colors, Icon, iconSize, radius, spacing, typography } from "@app/ui";
import type { TFunction } from "i18next";
import type { ImagePickerAsset } from "expo-image-picker";
import { usePreventRemove } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text as NativeText, View } from "react-native";
import { useConfirmDiscard } from "../../navigation/useConfirmDiscard";
import { useGoBack } from "../../navigation/useGoBack";
import { FieldError } from "../../ui";
import { useIsOnline } from "../sinconexion";
import { formatDateRange, initialDay, type Trip, TripScreen, uuidv7, WithTrip } from "../viajes";
import { discardBlurFile } from "./blur";
import { mediaError } from "./mediaError";
import { VideoChip } from "./MediaTile";
import { PlaceSheet } from "./MoveSheet";
import { PhotoSlot, weekdayDate } from "./parts";
import { clearPickedPhotos, peekPickedPhotos, pickMediaFromGallery } from "./pickedPhotos";
import { useUploadsProfileId } from "./queue/useUploads";
import { videoPoster } from "./stopMedia";
import { addMedia, type ChosenMedia, pickedPhoto, placePicked } from "./upload";

/**
 * «Elegir fotos» (boceto ElegirFotos2): las fotos y vídeos elegidos en la galería, todos marcados,
 * por día del viaje; lo que no tiene fecha del viaje se añade sin día. Al añadir quedan en la cola
 * de subidas, cada uno con su id (reintentar no duplica nada), y se vuelve.
 */
export function PickMediaScreen({
  tripId,
  travelerCount,
}: {
  tripId: string;
  /** Cuántos viajeros los verán; `null` mientras no se sabe. */
  travelerCount: number | null;
}) {
  return (
    <WithTrip tripId={tripId}>
      {(trip) => <Pick trip={trip} travelerCount={travelerCount} />}
    </WithTrip>
  );
}

type Group = {
  dayNumber: number | null;
  title: string;
  items: ChosenMedia[];
};

/**
 * Lo que sirve para no repetir lo ya elegido. El selector de fotos de Android no da `assetId` y
 * copia cada vez a un fichero nuevo: se compara lo que dice del original.
 */
const keyOf = (asset: ImagePickerAsset) =>
  asset.assetId ??
  (asset.fileSize === undefined
    ? asset.uri
    : [asset.type, asset.fileName, asset.fileSize, asset.width, asset.height, asset.duration].join(
        "|",
      ));

const toItems = (trip: Trip, assets: ImagePickerAsset[]): ChosenMedia[] =>
  assets.map((asset) => ({
    id: uuidv7(),
    asset,
    place: placePicked(trip, pickedPhoto(asset)),
  }));

function Pick({ trip, travelerCount }: { trip: Trip; travelerCount: number | null }) {
  const { t } = useTranslation();
  const profileId = useUploadsProfileId();
  // Sin red se puede elegir y dejar en la cola: el botón lo dice.
  const online = useIsOnline();
  const goBack = useGoBack(`/viajes/${trip.id}/fotos`);
  const [items, setItems] = useState(() => toItems(trip, peekPickedPhotos(trip.id)));
  // Ids elegidos, en el orden en que se eligieron.
  const [selected, setSelected] = useState(() =>
    groupsOf(trip, items, t).flatMap((group) => group.items.map((item) => item.id)),
  );
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  // El grupo al que se le está cambiando el día o la parada.
  const [moving, setMoving] = useState<Group | null>(null);
  // Con la galería abierta (o recodificando) y mientras se añade no se puede tocar nada más.
  const [picking, setPicking] = useState(false);
  const [pickError, setPickError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const busy = picking || adding;
  const { dialog, allowLeave } = useConfirmDiscard(!adding && selected.length > 0, "pick");
  // Empezado el añadir ya no se descarta: volver no hace nada hasta que acaba.
  const unblock = usePreventRemove(adding, () => undefined);

  // Si se sale mientras se preparan, lo preparado se encola igual, pero la pantalla ya no navega.
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      // Lo elegido solo vive mientras dura la pantalla (lleva el EXIF con la ubicación).
      clearPickedPhotos();
    };
  }, []);

  const groups = groupsOf(trip, items, t);
  const grid = groups.flatMap((group) => group.items);

  const toggle = (id: string) => {
    setSelected((current) =>
      current.includes(id) ? current.filter((other) => other !== id) : [...current, id],
    );
  };

  /** Abre la galería y suma lo nuevo, ya elegido, sin perder lo que había. */
  const addMore = async () => {
    setPicking(true);
    setPickError(null);
    let assets;
    try {
      assets = await pickMediaFromGallery();
    } catch {
      if (mounted.current) setPickError(t("medios.pick.galleryError"));
      return;
    } finally {
      if (mounted.current) setPicking(false);
    }
    if (assets === null || !mounted.current) return;
    const known = new Set(items.map((item) => keyOf(item.asset)));
    const next = toItems(
      trip,
      assets.filter((asset) => !known.has(keyOf(asset))),
    );
    setItems((current) => [...current, ...next]);
    setSelected((current) => [...current, ...next.map((item) => item.id)]);
    setError(null);
  };

  /**
   * Deja lo elegido en la cola de subidas, que lo sube solo aunque se salga o se corte la red, y
   * vuelve. Lo que no se pudo preparar se queda, sin elegir y con su motivo.
   */
  const upload = async () => {
    const queue = grid.filter((item) => selected.includes(item.id));
    if (queue.length === 0 || profileId === null) return;
    setError(null);
    setPickError(null);
    setAdding(true);
    let failed;
    try {
      failed = await addMedia(trip, profileId, queue, {
        onProgress: (done) => {
          if (mounted.current) setProgress({ done, total: queue.length });
        },
        // Si la pantalla se va a medias, no se encola nada.
        cancelled: () => !mounted.current,
      });
    } catch {
      if (!mounted.current) return;
      setAdding(false);
      setProgress(null);
      setError(t("medios.pick.failed", { count: queue.length }));
      return;
    }
    if (!mounted.current) return;
    setProgress(null);
    setAdding(false);
    if (failed.size === 0) {
      clearPickedPhotos();
      unblock();
      allowLeave();
      goBack();
      return;
    }
    // Lo encolado sale de la lista; lo que falló deja de estar elegido.
    const queued = new Set(queue.filter((item) => !failed.has(item.id)).map((item) => item.id));
    setItems((current) => current.filter((item) => !queued.has(item.id)));
    setSelected([]);
    setError(mediaError(t, [...failed.values()]));
  };

  const chosen = grid.filter((item) => selected.includes(item.id));
  const videos = chosen.filter((item) => item.asset.type === "video").length;
  const label =
    progress !== null
      ? t("medios.pick.uploading", progress)
      : chosen.length === 0
        ? t("medios.pick.addAny")
        : !online
          ? t("medios.pick.addOffline", { count: chosen.length })
          : error !== null
            ? t("medios.pick.retry")
            : addLabel(t, chosen.length - videos, videos);

  return (
    <>
      <TripScreen
        label={`${trip.name} · ${formatDateRange(trip.startDate, trip.endDate).replace(/ \d{4}/g, "")}`}
        title={t("medios.pick.title")}
        gap={spacing.sm}
        {...(grid.length === 0
          ? {}
          : {
              footer: (
                <View style={styles.footer}>
                  {error === null ? null : <FieldError message={error} />}
                  {pickError === null ? null : <FieldError message={pickError} />}
                  {travelerCount === null || travelerCount < 2 ? null : (
                    <NativeText style={styles.seenBy}>
                      {t("medios.album.seenBy", { count: travelerCount })}
                    </NativeText>
                  )}
                  <Button
                    label={label}
                    disabled={chosen.length === 0 || busy}
                    disabledReason={chosen.length === 0 ? t("medios.pick.chooseOne") : undefined}
                    onPress={() => {
                      void upload();
                    }}
                  />
                </View>
              ),
            })}
      >
        {grid.length === 0 ? (
          <View style={styles.empty}>
            <NativeText style={styles.emptyText}>{t("medios.pick.empty")}</NativeText>
            {pickError === null ? null : <FieldError message={pickError} />}
            <Button
              label={t("medios.pick.openGallery")}
              icon="image"
              variant="dark"
              disabled={busy}
              onPress={() => {
                void addMore();
              }}
            />
          </View>
        ) : (
          groups.map((group, groupIndex) => (
            <View key={group.dayNumber ?? "otras"}>
              <View style={styles.groupHead}>
                <NativeText accessibilityRole="header" style={styles.groupTitle}>
                  {group.title}
                </NativeText>
                <Pressable
                  accessibilityRole="button"
                  disabled={busy}
                  onPress={() => {
                    setMoving(group);
                  }}
                  style={styles.change}
                >
                  <NativeText style={styles.changeText}>{t("medios.pick.change")}</NativeText>
                </Pressable>
              </View>
              {group.dayNumber === null ? (
                <NativeText style={styles.noDay}>{t("medios.pick.noDay")}</NativeText>
              ) : null}
              <View style={styles.grid}>
                {group.items.map((item) => (
                  <Tile
                    key={item.id}
                    item={item}
                    number={grid.indexOf(item) + 1}
                    order={selected.indexOf(item.id) + 1}
                    disabled={busy}
                    onPress={() => {
                      toggle(item.id);
                    }}
                  />
                ))}
                {groupIndex === groups.length - 1 ? (
                  <View style={styles.cell}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={t("medios.pick.more")}
                      disabled={busy}
                      onPress={() => {
                        void addMore();
                      }}
                      style={[styles.square, styles.more]}
                    >
                      <Icon name="plus" size={iconSize.back} color={colors.accent} />
                    </Pressable>
                  </View>
                ) : null}
              </View>
            </View>
          ))
        )}
      </TripScreen>
      {moving === null ? null : (
        <PlaceSheet
          trip={trip}
          title={t("medios.pick.change")}
          confirmLabel={t("medios.pick.apply")}
          initial={{ day: moving.dayNumber ?? initialDay(trip), stopId: null }}
          onClose={() => {
            setMoving(null);
          }}
          onConfirm={(place) => {
            const ids = new Set(moving.items.map((item) => item.id));
            setItems((current) =>
              current.map((item) =>
                // Si no cambia nada, la propuesta (y cómo salió) sigue; si cambia, es a mano.
                !ids.has(item.id) ||
                (item.place.dayNumber === place.dayNumber && item.place.stopId === place.stopId)
                  ? item
                  : { ...item, place },
              ),
            );
            setMoving(null);
          }}
        />
      )}
      {dialog}
    </>
  );
}

/** «Añadir 11 fotos y 1 vídeo» (boceto ElegirFotos2). */
function addLabel(t: TFunction, photos: number, videos: number): string {
  if (videos === 0) return t("medios.pick.add", { count: photos });
  if (photos === 0) return t("medios.pick.addVideos", { count: videos });
  return t("medios.pick.addBoth", {
    photos: t("medios.pick.photos", { count: photos }),
    videos: t("medios.pick.videos", { count: videos }),
  });
}

/** Por día del viaje, en orden; lo de otras fechas o sin fecha, al final. */
function groupsOf(trip: Trip, items: ChosenMedia[], t: TFunction): Group[] {
  const groups: Group[] = trip.days.map((day) => ({
    dayNumber: day.dayNumber,
    title: t("medios.pick.day", { day: day.dayNumber, date: weekdayDate(day.date) }),
    items: items.filter((item) => item.place.dayNumber === day.dayNumber),
  }));
  groups.push({
    dayNumber: null,
    title: t("medios.pick.other"),
    items: items.filter((item) => item.place.dayNumber === null),
  });
  return groups.filter((group) => group.items.length > 0);
}

/** La portada de un vídeo para verlo en la cuadrícula; se borra al salir. */
function usePoster(asset: ImagePickerAsset): string | null {
  const video = asset.type === "video";
  const [poster, setPoster] = useState<string | null>(null);
  useEffect(() => {
    if (!video || asset.uri === "") return;
    let made: string | null = null;
    let gone = false;
    videoPoster(asset.uri).then(
      (uri) => {
        made = uri;
        if (gone) discardBlurFile(uri);
        else setPoster(uri);
      },
      () => undefined,
    );
    return () => {
      gone = true;
      if (made !== null) discardBlurFile(made);
    };
  }, [video, asset.uri]);
  return poster;
}

function Tile({
  item,
  number,
  order,
  disabled,
  onPress,
}: {
  item: ChosenMedia;
  /** Posición en la cuadrícula. */
  number: number;
  /** Orden de elección (0 si no está elegida). */
  order: number;
  disabled: boolean;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  const chosen = order > 0;
  const video = item.asset.type === "video";
  const poster = usePoster(item.asset);
  const uri = video ? poster : item.asset.uri;
  return (
    <View style={styles.cell}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={
          video
            ? t(chosen ? "medios.pick.videoSelected" : "medios.pick.video", { n: number })
            : t(chosen ? "medios.pick.photoSelected" : "medios.pick.photo", { n: number })
        }
        accessibilityState={{ selected: chosen, disabled }}
        disabled={disabled}
        onPress={onPress}
      >
        <PhotoSlot
          id={item.id}
          source={uri === null || uri === "" ? null : { uri }}
          style={styles.square}
        >
          {chosen ? <View style={styles.chosenRing} /> : null}
          <View style={[styles.mark, chosen ? styles.markChosen : styles.markEmpty]}>
            {chosen ? <NativeText style={styles.markText}>{String(order)}</NativeText> : null}
          </View>
          {video ? (
            <VideoChip seconds={item.asset.duration == null ? null : item.asset.duration / 1000} />
          ) : null}
        </PhotoSlot>
      </Pressable>
    </View>
  );
}

const MARK = 24;
const CELL_GAP = spacing.xs2;

/** Cubre su contenedor (como `StyleSheet.absoluteFill`). */
const FILL = { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 } as const;

const styles = StyleSheet.create({
  footer: { gap: spacing.sm },
  seenBy: { ...typography.captionSmall, color: colors.textSecondary, textAlign: "center" },
  groupHead: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  groupTitle: { ...typography.labelSmall, color: colors.text, flex: 1 },
  change: { minHeight: 44, justifyContent: "center" },
  changeText: { ...typography.labelSmall, color: colors.accent },
  noDay: {
    ...typography.captionSmall,
    color: colors.warning,
    backgroundColor: colors.warningLight,
    borderRadius: radius.sm,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    marginBottom: spacing.sm,
  },
  // Cuatro columnas: cada celda reserva medio hueco a cada lado.
  grid: { flexDirection: "row", flexWrap: "wrap", margin: -CELL_GAP / 2 },
  cell: { width: "25%", padding: CELL_GAP / 2 },
  square: { aspectRatio: 1, borderRadius: spacing.sm2 },
  more: {
    alignItems: "center",
    justifyContent: "center",
    borderWidth: borderWidth.strong,
    borderStyle: "dashed",
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  chosenRing: {
    ...FILL,
    borderRadius: spacing.sm2,
    borderWidth: 3,
    borderColor: colors.accent,
  },
  mark: {
    position: "absolute",
    top: spacing.xs2,
    right: spacing.xs2,
    width: MARK,
    minHeight: MARK,
    borderRadius: MARK / 2,
    alignItems: "center",
    justifyContent: "center",
  },
  markChosen: { backgroundColor: colors.accent },
  markEmpty: { borderWidth: 2, borderColor: colors.white, backgroundColor: colors.overlayLight },
  markText: { ...typography.captionStrong, color: colors.white },
  empty: { gap: spacing.md, paddingVertical: spacing.lg },
  emptyText: { ...typography.secondary, color: colors.textBody },
});
