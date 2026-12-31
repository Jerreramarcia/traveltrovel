import {
  Button,
  colors,
  Icon,
  iconSize,
  opacity,
  radius,
  spacing,
  TextField,
  typography,
} from "@app/ui";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text as NativeText, View } from "react-native";
import { useToast } from "../../lib/toast";
import { useConfirmDiscard } from "../../navigation/useConfirmDiscard";
import { useGoBack } from "../../navigation/useGoBack";
import { Checkbox, FieldError, QueryErrorCard } from "../../ui";
import { NeedsNetwork, useIsOnline } from "../sinconexion";
import { initialDay, type Trip, TripScreen, uuidv7, WithTrip } from "../viajes";
import { VIDEO_MAX_SECONDS } from "./api";
import { type DiaryEntry, type MemoryPatch, updateMemory, useDiary } from "./memories";
import { discardBlurFile } from "./blur";
import { useTakePhoto } from "./camera";
import { PhotoSlot } from "./parts";
import { clearPickedPhotos, peekPickedPhotos, pickFromGallery } from "./pickedPhotos";
import { type PickedVideo, pickVideo } from "./pickVideo";
import {
  editQueuedMemory,
  memoryOf,
  moveMemoryUploads,
  type NewUpload,
  retryUpload,
  type UploadEntry,
} from "./queue/uploadQueue";
import { useUploads, useUploadsProfileId } from "./queue/useUploads";
import { prepareVideoUpload } from "./stopMedia";
import { StopPicker } from "./StopPicker";
import {
  enqueuePrepared,
  placedByAt,
  type PickedPhoto,
  pickedPhoto,
  placePicked,
  type PreparedUpload,
  preparePickedPhoto,
} from "./upload";
import { useMediaHeaders, photoItem, videoItem } from "./tripMedia";
import { useMoveManyMedia } from "./useTripMedia";
import { photosKey } from "./usePhotos";
import { VideoPlayer } from "./VideoPlayer";

const PREVIEW_HEIGHT = 200;
const NOTE_MAX = 500;
/**
 * «Añadir recuerdo» (boceto RecuerdoMenuB): una nota y, si se quiere, fotos (hechas con la cámara o
 * elegidas de la galería, que se van sumando) y un vídeo; la parada se propone sola por la fecha y
 * la ubicación y se puede cambiar; se comparte con el grupo o se queda solo para quien lo escribe.
 * Todo va a la cola de subidas, así que vale sin red. Con `memoryId` edita ese recuerdo (nota,
 * parada y quién lo ve); eso sí necesita red.
 */
export function AddMemoryScreen({
  tripId,
  travelerCount,
  initialPlace,
  memoryId,
}: {
  tripId: string;
  /** El recuerdo que se edita; sin él, uno nuevo. */
  memoryId?: string | undefined;
  /** La parada desde la que se abre, si se sabe. */
  initialPlace?: Placement | undefined;
  /** Cuántos viajeros lo verán si se comparte; `null` mientras no se sabe. */
  travelerCount: number | null;
}) {
  return (
    <WithTrip tripId={tripId}>
      {(trip) =>
        memoryId === undefined ? (
          <Form trip={trip} travelerCount={travelerCount} initialPlace={initialPlace} />
        ) : (
          <Editing trip={trip} travelerCount={travelerCount} memoryId={memoryId} />
        )
      }
    </WithTrip>
  );
}

/** Busca en el diario el recuerdo propio que se va a editar; no hay lectura de uno suelto. */
function Editing({
  trip,
  travelerCount,
  memoryId,
}: {
  trip: Trip;
  travelerCount: number | null;
  memoryId: string;
}) {
  const { t } = useTranslation();
  const { data, hasNextPage, isError, refetch } = useDiary(trip.id);
  const found = data?.find((entry) => entry.memory?.id === memoryId && entry.memory.mine);
  // Uno que aún no se ha subido no está en el diario: se edita en la cola (vale sin red).
  const queued = useUploads({ tripId: trip.id }).items.find(
    (entry) => entry.id === memoryId && entry.target.kind === "memory" && entry.status !== "done",
  );
  // Se queda con lo leído al entrar: una recarga no pisa lo que se está escribiendo.
  const [entry, setEntry] = useState<DiaryEntry | null>(null);
  if (entry === null && found !== undefined) setEntry(found);
  if (entry !== null) {
    return (
      <Form trip={trip} travelerCount={travelerCount} initialPlace={undefined} editing={entry} />
    );
  }
  if (queued !== undefined) return <QueuedMemory trip={trip} entry={queued} />;
  return (
    <TripScreen label={t("medios.memory.editTitle")} title={t("medios.memory.editTitle")}>
      {isError ? (
        <QueryErrorCard
          message={t("medios.diary.error")}
          onRetry={() => {
            void refetch();
          }}
        />
      ) : data !== undefined && !hasNextPage ? (
        <NativeText style={styles.gone}>{t("medios.memory.gone")}</NativeText>
      ) : null}
    </TripScreen>
  );
}

/**
 * Un recuerdo que sigue en la cola, p. ej. porque falló para siempre: su nota solo está en el
 * móvil. Se cambia ahí, sin red, y vuelve a la cola con lo suyo.
 */
function QueuedMemory({ trip, entry }: { trip: Trip; entry: UploadEntry }) {
  const { t } = useTranslation();
  const profileId = useUploadsProfileId();
  const goBack = useGoBack(`/viajes/${trip.id}/diario`);
  const initial = entry.target.kind === "memory" ? (entry.target.input.note ?? "") : "";
  const [note, setNote] = useState(initial);
  const [busy, setBusy] = useState(false);
  const { dialog, allowLeave } = useConfirmDiscard(note !== initial && !busy, "memoryEdit");
  const save = async () => {
    if (profileId === null) return;
    setBusy(true);
    const text = note.trim() === "" ? null : note.trim();
    await editQueuedMemory(profileId, entry.id, text);
    if (entry.status === "failed") await retryUpload(profileId, entry.id);
    allowLeave();
    goBack();
  };
  return (
    <>
      <TripScreen
        label={t("medios.memory.editTitle")}
        title={t("medios.memory.editTitle")}
        gap={spacing.md}
        footer={
          <View style={styles.footer}>
            <Button
              label={t("medios.memory.saveQueued")}
              loading={busy}
              onPress={() => {
                void save();
              }}
            />
          </View>
        }
      >
        {entry.error === undefined ? null : <FieldError message={entry.error} />}
        <TextField
          label={t("medios.memory.note")}
          placeholder={t("medios.memory.notePlaceholder")}
          value={note}
          onChangeText={setNote}
          multiline
          maxLength={NOTE_MAX}
          editable={!busy}
          flush
        />
      </TripScreen>
      {dialog}
    </>
  );
}

/** Lo elegido para un recuerdo nuevo; la clave identifica cada foto al quitarla. */
type Chosen = { key: string; photo: PickedPhoto };
type Media = { photos: Chosen[]; video: PickedVideo | null };
type Placement = { dayNumber: number; stopId: string | null };
type Target = { id: string; kind: "photo" | "video" };

function errorKey(result: { status: number; code?: string }) {
  if (result.code === "FILE_TOO_LARGE") return "medios.memory.tooLarge" as const;
  if (result.code === "VIDEO_TOO_LONG") return "medios.memory.tooLong" as const;
  if (result.code === "PHOTO_UNREADABLE") return "medios.memory.unreadable" as const;
  if (result.status === 429) return "medios.memory.rateLimited" as const;
  if (result.status === 403) return "medios.memory.forbidden" as const;
  return "medios.memory.failed" as const;
}

const chosenPhoto = (photo: PickedPhoto): Chosen => ({ key: uuidv7(), photo });

/** La identidad de algo de la galería, para no repetirlo; sin ella, cuenta como distinto. */
const galleryKey = ({ asset }: PickedPhoto) =>
  asset.assetId ?? (asset.uri === "" ? null : asset.uri);

function Form({
  trip,
  travelerCount,
  initialPlace,
  editing,
}: {
  trip: Trip;
  travelerCount: number | null;
  initialPlace: Placement | undefined;
  editing?: DiaryEntry;
}) {
  const { t } = useTranslation();
  const profileId = useUploadsProfileId();
  const goBack = useGoBack(`/viajes/${trip.id}/diario`);
  const online = useIsOnline();
  const toast = useToast();
  const queryClient = useQueryClient();
  const moveMedia = useMoveManyMedia(trip.id);
  const headers = useMediaHeaders();
  // Lo que el servidor tiene del recuerdo: cambia al guardarse, aunque luego falle algo más.
  const [original, setOriginal] = useState(editing?.memory ?? null);
  // Fotos y vídeos que no se pudieron llevar a la parada nueva.
  const [unmoved, setUnmoved] = useState<Target[]>([]);
  const uploads = useUploads({ tripId: trip.id }).items;
  // Lo del recuerdo que aún está en la cola (o recién subido): el diario puede no traerlo.
  const queuedCount = uploads.filter((entry) => memoryOf(entry.target) === original?.id).length;
  // En la maqueta web no hay galería: la ruta raíz deja las fotos elegidas.
  const [media, setMedia] = useState<Media>(() => ({
    photos:
      editing === undefined
        ? peekPickedPhotos(trip.id).map((asset) => chosenPhoto(pickedPhoto(asset)))
        : [],
    video: null,
  }));
  const takePhoto = useTakePhoto();
  const [chosen, setChosen] = useState<Placement | null>(initialPlace ?? null);
  const [changing, setChanging] = useState(false);
  const [note, setNote] = useState(original?.note ?? "");
  const [shared, setShared] = useState(original === null || original.visibility === "group");
  const [saveBusy, setBusy] = useState(false);
  // Esperando la ubicación de la foto recién hecha: aún no se puede guardar lo de antes.
  const [locating, setLocating] = useState(false);
  // El móvil recodifica el vídeo elegido: el selector tarda unos segundos en devolverlo.
  const [preparing, setPreparing] = useState(false);
  const busy = saveBusy || locating || preparing;
  const [error, setError] = useState<string | null>(null);
  const saving = useRef(false);
  // Si se sale mientras se guarda, al acabar no se navega: sacaría a la persona de donde esté.
  const mounted = useRef(true);

  useEffect(() => {
    clearPickedPhotos();
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const first = media.photos[0]?.photo ?? null;
  const auto = first === null ? null : placePicked(trip, first);
  const detected = auto?.stopId != null && chosen === null;
  const placement: Placement =
    chosen ??
    (original === null
      ? { dayNumber: auto?.dayNumber ?? initialDay(trip), stopId: auto?.stopId ?? null }
      : { dayNumber: original.dayNumber, stopId: original.stopId });
  const stop = trip.days
    .flatMap((day) => day.stops)
    .find((candidate) => candidate.id === placement.stopId);
  const where = [
    stop?.place.name ?? t("medios.memory.dayWithoutStop", { day: placement.dayNumber }),
    first?.takenAt?.slice(11, 16),
  ]
    .filter((part) => part !== undefined)
    .join(" · ");

  const text = note.trim() === "" ? null : note.trim();
  const visibility = shared ? "group" : "private";
  const moved =
    original !== null &&
    (placement.dayNumber !== original.dayNumber || placement.stopId !== original.stopId);
  /** Solo lo que cambia de un recuerdo que se edita. */
  const changes: MemoryPatch =
    original === null
      ? {}
      : {
          ...(text === original.note ? {} : { note: text }),
          ...(visibility === original.visibility ? {} : { visibility }),
          ...(moved ? placement : {}),
        };
  const hasPhotos = media.photos.length > 0;
  const hasVideo = media.video !== null;
  // Un recuerdo lleva fotos o un vídeo (regla de la API).
  const oneKind = hasPhotos || hasVideo ? t("medios.memory.oneKind") : undefined;
  const mediaCount =
    editing === undefined
      ? media.photos.length + (hasVideo ? 1 : 0)
      : editing.media.length + queuedCount;
  const empty = text === null && mediaCount === 0;
  const dirty = original === null ? !empty : Object.keys(changes).length > 0;
  // Guardando ya se puede salir: lo que falta se hace igual.
  const { dialog, allowLeave } = useConfirmDiscard(
    dirty && !saveBusy,
    original === null ? "memory" : "memoryEdit",
  );

  const fromGallery = async () => {
    const assets = await pickFromGallery();
    if (assets === null) return;
    setError(null);
    setMedia((current) => {
      const known = new Set(current.photos.map(({ photo }) => galleryKey(photo)));
      const added = assets.map(pickedPhoto).filter((photo) => {
        const key = galleryKey(photo);
        return key === null || !known.has(key);
      });
      return { ...current, photos: [...current.photos, ...added.map(chosenPhoto)] };
    });
  };

  const fromCamera = async () => {
    setError(null);
    const result = await takePhoto(trip, {
      locate: true,
      onLocating: () => {
        setLocating(true);
      },
    });
    if (!mounted.current) return;
    setLocating(false);
    if (result === null) return;
    if ("error" in result) {
      setError(t(`medios.memory.${result.error}`));
      return;
    }
    const added = chosenPhoto(result.photo);
    setMedia((current) => ({ ...current, photos: [...current.photos, added] }));
  };

  const videoFromGallery = async () => {
    setError(null);
    setPreparing(true);
    try {
      const picked = await pickVideo();
      if (picked === null) return;
      if ("error" in picked) {
        setError(t(`medios.memory.${picked.error}`));
        return;
      }
      setMedia((current) => ({ ...current, video: picked }));
    } catch {
      setError(t("medios.memory.unreadableVideo"));
    } finally {
      if (mounted.current) setPreparing(false);
    }
  };

  /**
   * Deja el recuerdo y lo suyo en la cola de subidas, el recuerdo delante: la cola lo sube aunque
   * se salga de la pantalla o se corte la red, sin duplicar nada (todo lleva su id del móvil).
   * Devuelve el texto del error o `null`.
   */
  const send = async (owner: string): Promise<string | null> => {
    const memoryId = uuidv7();
    const memory: NewUpload = {
      target: {
        kind: "memory",
        tripId: trip.id,
        memoryId,
        input: { note: text, ...placement, visibility },
      },
      file: null,
      thumb: null,
    };
    const target = { memoryId, ...placement };
    const prepared: PreparedUpload[] = [];
    const video = media.video;
    const items = [
      ...media.photos.map(({ photo }) => () => {
        // Abierto desde un día o una parada, el sitio venía puesto: es a mano.
        const placedBy = initialPlace === undefined ? placedByAt(trip, photo, placement) : "manual";
        return preparePickedPhoto(trip, photo, uuidv7(), { ...target, placedBy });
      }),
      ...(video === null ? [] : [() => prepareVideoUpload(trip.id, video, uuidv7(), target)]),
    ];
    for (const prepare of items) {
      const result = await prepare();
      if (!result.ok) {
        // No se encola nada: lo preparado hasta aquí se borra.
        for (const uri of prepared.flatMap((item) => item.temporary)) discardBlurFile(uri);
        return t(errorKey(result));
      }
      prepared.push(result.prepared);
    }
    try {
      await enqueuePrepared(owner, prepared, [memory]);
    } catch {
      return t("medios.memory.failed");
    }
    return null;
  };

  /** Guarda los cambios de un recuerdo y, si cambia de sitio, lleva allí sus fotos y vídeos. */
  const update = async (
    entry: DiaryEntry,
    memory: NonNullable<DiaryEntry["memory"]>,
  ): Promise<string | null> => {
    let targets = unmoved;
    if (Object.keys(changes).length > 0) {
      const result = await updateMemory(trip.id, memory.id, changes);
      if (!result.ok) {
        return t(result.status === 404 ? "medios.memory.gone" : "medios.memory.saveError");
      }
      setOriginal({ ...memory, ...changes });
      if (moved) {
        // Lo que sigue en la cola cambia allí; lo ya subido, en el servidor.
        const uploaded =
          profileId === null ? [] : await moveMemoryUploads(profileId, memory.id, placement);
        const known = entry.media.map((item): Target => ({
          kind: item.kind,
          id: item.kind === "photo" ? item.photo.id : item.video.id,
        }));
        targets = [...known, ...uploaded.filter((item) => !known.some(({ id }) => id === item.id))];
      }
      await queryClient.invalidateQueries({ queryKey: photosKey(trip.id) });
    }
    const failed = targets.length === 0 ? [] : await moveMedia(targets, placement);
    setUnmoved(failed);
    return failed.length === 0 ? null : t("medios.memory.moveError");
  };

  const save = async () => {
    if (saving.current) return;
    if (original !== null && !dirty && unmoved.length === 0) {
      goBack();
      return;
    }
    if (profileId === null) return;
    saving.current = true;
    setBusy(true);
    setError(null);
    const failure =
      editing === undefined || original === null
        ? await send(profileId)
        : await update(editing, original);
    saving.current = false;
    if (failure === null && !online) toast.show({ message: t("medios.memory.saveOffline") });
    if (!mounted.current) {
      // Ya no hay pantalla donde decirlo.
      if (failure !== null) toast.show({ message: failure });
      return;
    }
    if (failure !== null) {
      setBusy(false);
      setError(failure);
      return;
    }
    allowLeave();
    goBack();
  };

  const saveLabel =
    original !== null
      ? t("medios.memory.saveChanges")
      : online
        ? t("medios.memory.save")
        : t("medios.memory.saveOffline");
  const title = t(original === null ? "medios.memory.title" : "medios.memory.editTitle");

  return (
    <>
      <TripScreen
        label={original === null ? t("medios.memory.label") : title}
        title={title}
        gap={spacing.md}
        footer={
          <View style={styles.footer}>
            {error === null ? null : <FieldError message={error} />}
            <Button
              label={saveLabel}
              disabled={(empty && !busy) || (original !== null && !online)}
              loading={busy}
              disabledReason={empty ? t("medios.memory.addSomething") : undefined}
              onPress={() => {
                void save();
              }}
            />
            {original === null ? null : <NeedsNetwork />}
          </View>
        }
      >
        {editing !== undefined ? (
          <Thumbs
            items={editing.media.map((item) => {
              const shown =
                item.kind === "photo"
                  ? photoItem(item.photo, headers)
                  : videoItem(item.video, headers);
              return {
                key: shown.id,
                source: item.kind === "photo" ? shown.source : (shown.video?.poster ?? null),
              };
            })}
          />
        ) : (
          <>
            {media.photos.length === 0 ? null : (
              <Thumbs
                items={media.photos.map(({ key, photo }) => ({
                  key,
                  source: photo.asset.uri === "" ? null : { uri: photo.asset.uri },
                }))}
                disabled={busy}
                onRemove={(key) => {
                  setMedia((current) => ({
                    ...current,
                    photos: current.photos.filter((item) => item.key !== key),
                  }));
                }}
                onAdd={() => {
                  void fromGallery();
                }}
              />
            )}
            {media.video === null ? null : (
              <View>
                <VideoPlayer
                  id="recuerdo"
                  uri={media.video.uri}
                  poster={null}
                  style={styles.video}
                />
                <Remove
                  label={t("medios.memory.removeVideo")}
                  disabled={busy}
                  onPress={() => {
                    setMedia((current) => ({ ...current, video: null }));
                  }}
                />
              </View>
            )}
            <View style={styles.sources}>
              <Source
                label={t("medios.memory.camera")}
                disabled={busy || hasVideo}
                hint={hasVideo ? oneKind : undefined}
                onPress={() => {
                  void fromCamera();
                }}
              />
              <Source
                label={t("medios.memory.gallery")}
                disabled={busy || hasVideo}
                hint={hasVideo ? oneKind : undefined}
                onPress={() => {
                  void fromGallery();
                }}
              />
              <Source
                label={
                  preparing
                    ? t("medios.memory.preparingVideo")
                    : t("medios.memory.video", { seconds: VIDEO_MAX_SECONDS })
                }
                disabled={busy || hasPhotos}
                hint={hasPhotos ? oneKind : undefined}
                onPress={() => {
                  void videoFromGallery();
                }}
              />
            </View>
            {oneKind === undefined ? null : (
              <NativeText style={styles.oneKind}>{oneKind}</NativeText>
            )}
          </>
        )}
        <View style={styles.card}>
          <View style={styles.place}>
            <Icon name="map-pin" size={iconSize.back} color={colors.accent} />
            <View style={styles.placeTexts}>
              <NativeText style={styles.placeLabel}>
                {detected ? t("medios.memory.detected") : t("medios.memory.stop")}
              </NativeText>
              <NativeText style={styles.placeName}>{where}</NativeText>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("medios.memory.change")}
              accessibilityState={{ expanded: changing }}
              disabled={busy}
              onPress={() => {
                setChanging((open) => !open);
              }}
              style={styles.change}
            >
              <NativeText style={styles.changeText}>{t("medios.memory.change")}</NativeText>
            </Pressable>
          </View>
          {changing ? (
            <StopPicker
              trip={trip}
              day={placement.dayNumber}
              stopId={placement.stopId}
              onChange={(dayNumber, stopId) => {
                setChosen({ dayNumber, stopId });
              }}
            />
          ) : null}
        </View>
        <TextField
          label={t("medios.memory.note")}
          placeholder={t("medios.memory.notePlaceholder")}
          value={note}
          onChangeText={setNote}
          multiline
          maxLength={NOTE_MAX}
          editable={!busy}
          flush
        />
        <Checkbox
          label={
            travelerCount === null || travelerCount < 2
              ? t("medios.memory.shareGroup")
              : t("medios.memory.share", { count: travelerCount })
          }
          checked={shared}
          disabled={busy}
          onChange={setShared}
        />
      </TripScreen>
      {dialog}
    </>
  );
}

/**
 * Las miniaturas de lo del recuerdo, de cuatro en fila (boceto RecuerdoMenuB). Con `onRemove` cada
 * una tiene su «x», y con `onAdd` la última casilla añade más.
 */
function Thumbs({
  items,
  disabled = false,
  onRemove,
  onAdd,
}: {
  items: { key: string; source: { uri: string; headers?: Record<string, string> } | null }[];
  disabled?: boolean;
  onRemove?: (key: string) => void;
  onAdd?: () => void;
}) {
  const { t } = useTranslation();
  return (
    <View style={styles.thumbs}>
      {items.map((item, index) => (
        <View key={item.key} style={styles.cell}>
          <PhotoSlot id={item.key} source={item.source} style={styles.thumb} />
          {onRemove === undefined ? null : (
            <Remove
              label={t("medios.memory.removePhoto", { index: index + 1 })}
              disabled={disabled}
              onPress={() => {
                onRemove(item.key);
              }}
            />
          )}
        </View>
      ))}
      {onAdd === undefined ? null : (
        <View style={styles.cell}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("medios.memory.add")}
            accessibilityState={{ disabled }}
            disabled={disabled}
            onPress={onAdd}
            style={[styles.thumb, styles.addTile]}
          >
            <Icon name="plus" size={iconSize.back} color={colors.accent} />
            <NativeText style={styles.addText}>{t("medios.memory.add")}</NativeText>
          </Pressable>
        </View>
      )}
    </View>
  );
}

/** La «x» sobre la esquina de una foto o del vídeo. */
function Remove({
  label,
  disabled,
  onPress,
}: {
  label: string;
  disabled: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={styles.remove}
    >
      <View style={styles.removeDot}>
        <Icon name="close" size={iconSize.action} color={colors.white} strokeWidth={2.4} />
      </View>
    </Pressable>
  );
}

function Source({
  label,
  disabled,
  hint,
  onPress,
}: {
  label: string;
  disabled: boolean;
  /** Por qué está apagado. */
  hint?: string | undefined;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      {...(hint === undefined ? {} : { accessibilityHint: hint })}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[styles.source, disabled && styles.sourceOff]}
    >
      <NativeText style={styles.sourceText}>{label}</NativeText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  footer: { gap: spacing.xs2 },
  thumbs: { flexDirection: "row", flexWrap: "wrap", margin: -spacing.xs },
  cell: { width: "25%", padding: spacing.xs },
  thumb: { width: "100%", aspectRatio: 1, borderRadius: radius.sm },
  addTile: {
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.xxs,
    borderWidth: 1.5,
    borderStyle: "dashed",
    borderColor: colors.borderInput,
    backgroundColor: colors.white,
  },
  addText: { ...typography.captionStrong, color: colors.accent },
  remove: {
    position: "absolute",
    top: 0,
    right: 0,
    width: 44,
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  removeDot: {
    width: 26,
    minHeight: 26,
    borderRadius: 13,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.overlay,
  },
  video: { height: PREVIEW_HEIGHT, borderRadius: radius.md },
  gone: { ...typography.secondary, color: colors.textBody },
  sources: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  source: {
    flexGrow: 1,
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.sm2,
    borderRadius: radius.chip + spacing.xxs,
    borderWidth: 1.5,
    borderColor: colors.text,
  },
  sourceOff: { opacity: opacity.disabled },
  oneKind: { ...typography.caption, color: colors.textSecondary },
  sourceText: { ...typography.labelSmall, color: colors.text },
  card: {
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.white,
  },
  place: { flexDirection: "row", alignItems: "center", gap: spacing.sm2 },
  placeTexts: { flex: 1, minWidth: 0 },
  placeLabel: { ...typography.captionSmall, color: colors.textSecondary },
  placeName: { ...typography.rowTitle, color: colors.text },
  change: { minHeight: 44, minWidth: 44, justifyContent: "center", alignItems: "flex-end" },
  changeText: { ...typography.labelSmall, color: colors.accent },
});
