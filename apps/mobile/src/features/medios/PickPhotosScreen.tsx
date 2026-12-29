import { Button, colors, Icon, iconSize, radius, spacing, typography } from "@app/ui";
import { useEffect, useRef, useState } from "react";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text as NativeText, View } from "react-native";
import { FieldError } from "../../ui";
import { useGoBack } from "../../navigation/useGoBack";
import { useIsOnline } from "../sinconexion";
import { type Trip, TripScreen, uuidv7, WithTrip } from "../viajes";
import { PhotoSlot, rangeText, weekdayDate } from "./parts";
import { clearPickedPhotos, peekPickedPhotos, pickFromGallery } from "./pickedPhotos";
import { tripDayOf } from "./placePhoto";
import { useUploadsProfileId } from "./queue/useUploads";
import {
  enqueuePrepared,
  type PickedPhoto,
  pickedPhoto,
  type PreparedUpload,
  preparePickedPhoto,
} from "./upload";

/**
 * «Elegir fotos» (boceto ElegirFotos): las fotos elegidas en la galería por día del viaje, con las
 * de las fechas del viaje ya marcadas, y «Añadir N fotos». Las deja en la cola de subidas,
 * colocadas y sin metadatos, cada una con su id (reintentar no duplica nada), y vuelve al álbum. Las
 * pestañas «Google Fotos» e «iCloud» del boceto son de otra fase y no se pintan.
 */
export function PickPhotosScreen({ tripId }: { tripId: string }) {
  return <WithTrip tripId={tripId}>{(trip) => <Pick trip={trip} />}</WithTrip>;
}

/** Por qué no se pudo preparar una foto para subirla. */
type Reason = "tooLarge" | "unreadable";

type Item = {
  /** Id de la foto, generado una vez en el móvil: reintentar no la duplica. */
  id: string;
  photo: PickedPhoto;
  dayNumber: number | null;
};

type Group = { key: string; title: string; items: Item[] };

const toItems = (trip: Trip, assets: ReturnType<typeof peekPickedPhotos>): Item[] =>
  assets.map((asset) => {
    const photo = pickedPhoto(asset);
    return {
      id: uuidv7(),
      photo,
      dayNumber: photo.takenAt === null ? null : tripDayOf(photo.takenAt.slice(0, 10), trip),
    };
  });

function Pick({ trip }: { trip: Trip }) {
  const { t } = useTranslation();
  const profileId = useUploadsProfileId();
  // Sin red se puede elegir y dejar en la cola: el botón lo dice.
  const online = useIsOnline();
  const goBack = useGoBack(`/viajes/${trip.id}/fotos`);
  const [items, setItems] = useState<Item[]>(() => toItems(trip, peekPickedPhotos(trip.id)));
  // Ids elegidos, en el orden en que se eligieron. Se proponen las de las fechas del viaje.
  const [selected, setSelected] = useState<string[]>(() =>
    groupsOf(trip, items, t)
      .flatMap((group) => group.items)
      .filter((item) => item.dayNumber !== null)
      .map((item) => item.id),
  );
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Si se sale mientras se preparan, lo preparado se encola igual, pero la pantalla ya no navega
  // ni cambia su estado: volver otra vez sacaría a la persona de la pantalla a la que ha ido.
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

  const toggle = (item: Item) => {
    setSelected((current) =>
      current.includes(item.id) ? current.filter((id) => id !== item.id) : [...current, item.id],
    );
  };

  const openGallery = async () => {
    const assets = await pickFromGallery();
    if (assets === null) return;
    const next = toItems(trip, assets);
    setItems(next);
    setSelected(next.filter((item) => item.dayNumber !== null).map((item) => item.id));
    setError(null);
  };

  /**
   * Prepara las elegidas (colocadas y sin metadatos) y las deja en la cola de subidas, que las
   * sube sola aunque se salga de la pantalla o se corte la red. Con todas en la cola, vuelve al
   * álbum. Las que no se pudieron preparar se quedan, con su motivo.
   */
  const upload = async () => {
    const queue = selected
      .map((id) => items.find((item) => item.id === id))
      .filter((item): item is Item => item !== undefined);
    if (queue.length === 0 || profileId === null) return;
    setError(null);
    const prepared: PreparedUpload[] = [];
    const queued = new Set<string>();
    const reasons: Reason[] = [];
    for (const [index, item] of queue.entries()) {
      if (mounted.current) setProgress({ done: index + 1, total: queue.length });
      const result = await preparePickedPhoto(trip, item.photo, item.id);
      if (result.ok) {
        prepared.push(result.prepared);
        queued.add(item.id);
      } else {
        reasons.push(result.code === "FILE_TOO_LARGE" ? "tooLarge" : "unreadable");
      }
    }
    let enqueued = true;
    try {
      await enqueuePrepared(profileId, prepared);
    } catch {
      enqueued = false;
    }
    if (!mounted.current) return;
    setProgress(null);
    if (!enqueued) {
      setError(t("medios.pick.failed", { count: queue.length }));
      return;
    }
    if (queued.size === queue.length) {
      clearPickedPhotos();
      goBack();
      return;
    }
    // Las encoladas salen de la lista; las que no se pudieron preparar dejan de estar elegidas.
    setItems((current) => current.filter((item) => !queued.has(item.id)));
    setSelected([]);
    const first = reasons[0];
    setError(
      first === "tooLarge"
        ? t("medios.pick.tooLarge")
        : t("medios.pick.unreadable", { count: reasons.length }),
    );
  };

  const busy = progress !== null;
  return (
    <TripScreen
      label={t("medios.pick.title")}
      gap={spacing.md}
      {...(grid.length === 0
        ? {}
        : {
            footer: (
              <>
                {error === null ? null : <FieldError message={error} />}
                <Button
                  label={
                    progress !== null
                      ? t("medios.pick.uploading", progress)
                      : error !== null && selected.length > 0
                        ? t("medios.pick.retry")
                        : !online && selected.length > 0
                          ? t("medios.pick.addOffline")
                          : t("medios.pick.add", { count: selected.length })
                  }
                  variant="accent"
                  disabled={selected.length === 0 || busy}
                  onPress={() => {
                    void upload();
                  }}
                />
              </>
            ),
          })}
    >
      <View style={styles.hint}>
        <Icon name="calendar" size={iconSize.text} color={colors.accentDark} />
        <NativeText style={styles.hintText}>
          {t("medios.pick.hint", { range: rangeText(trip.startDate, trip.endDate) })}
        </NativeText>
      </View>
      {grid.length === 0 ? (
        <View style={styles.empty}>
          <NativeText style={styles.emptyText}>{t("medios.pick.empty")}</NativeText>
          <Button
            label={t("medios.pick.openGallery")}
            icon="image"
            variant="dark"
            onPress={() => {
              void openGallery();
            }}
          />
        </View>
      ) : (
        groups.map((group) => (
          <View key={group.key} style={styles.group}>
            <NativeText accessibilityRole="header" style={styles.groupTitle}>
              {group.title}
            </NativeText>
            <View style={styles.grid}>
              {group.items.map((item) => (
                <Tile
                  key={item.id}
                  item={item}
                  number={grid.indexOf(item) + 1}
                  order={selected.indexOf(item.id) + 1}
                  disabled={busy}
                  onPress={() => {
                    toggle(item);
                  }}
                />
              ))}
              {/* Huecos: la última fila mantiene las tres columnas. */}
              {Array.from({ length: (3 - (group.items.length % 3)) % 3 }, (_, index) => (
                <View key={`hueco-${String(index)}`} style={styles.cell} />
              ))}
            </View>
          </View>
        ))
      )}
    </TripScreen>
  );
}

/** Por día del viaje, en orden; las de otras fechas o sin fecha, al final. */
function groupsOf(trip: Trip, items: Item[], t: TFunction): Group[] {
  const groups: Group[] = [];
  for (const day of trip.days) {
    const dayItems = items.filter((item) => item.dayNumber === day.dayNumber);
    if (dayItems.length === 0) continue;
    groups.push({
      key: `dia-${String(day.dayNumber)}`,
      title: t("medios.pick.day", { day: day.dayNumber, date: weekdayDate(day.date) }),
      items: dayItems,
    });
  }
  const placed = new Set(groups.flatMap((group) => group.items));
  const others = items.filter((item) => !placed.has(item));
  if (others.length > 0)
    groups.push({ key: "otras", title: t("medios.pick.other"), items: others });
  return groups;
}

function Tile({
  item,
  number,
  order,
  disabled,
  onPress,
}: {
  item: Item;
  /** Posición en la cuadrícula. */
  number: number;
  /** Orden de elección (0 si no está elegida). */
  order: number;
  disabled: boolean;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  const chosen = order > 0;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={
        chosen
          ? t("medios.pick.photoSelected", { n: number })
          : t("medios.pick.photo", { n: number })
      }
      accessibilityState={{ selected: chosen, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={styles.cell}
    >
      <PhotoSlot id={item.id} source={{ uri: item.photo.asset.uri }} style={styles.square}>
        {chosen ? <View style={styles.chosenRing} /> : null}
        <View style={[styles.mark, chosen ? styles.markChosen : styles.markEmpty]}>
          {chosen ? <NativeText style={styles.markText}>{String(order)}</NativeText> : null}
        </View>
      </PhotoSlot>
    </Pressable>
  );
}

const MARK = 24;

/** Cubre su contenedor (como `StyleSheet.absoluteFill`). */
const FILL = { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 } as const;

const styles = StyleSheet.create({
  hint: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm2,
    paddingVertical: spacing.sm2,
    paddingHorizontal: spacing.md2,
    borderRadius: radius.sm,
    backgroundColor: colors.accentLight,
  },
  hintText: { ...typography.caption, color: colors.accentDark, flex: 1 },
  group: { gap: spacing.sm },
  groupTitle: { ...typography.labelSmall, color: colors.text },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.xs2 },
  // Tres columnas con dos huecos de 6 entre ellas.
  cell: { flexBasis: "30%", flexGrow: 1 },
  square: { aspectRatio: 1, borderRadius: spacing.sm2 },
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
