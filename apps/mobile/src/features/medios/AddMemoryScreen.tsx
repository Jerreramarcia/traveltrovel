import { nowInZone } from "@app/shared";
import { Button, colors, Icon, iconSize, radius, spacing, TextField, typography } from "@app/ui";
import * as ImagePicker from "expo-image-picker";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text as NativeText, View } from "react-native";
import { useToast } from "../../lib/toast";
import { useGoBack } from "../../navigation/useGoBack";
import { Checkbox, FieldError } from "../../ui";
import { NeedsNetwork, useIsOnline } from "../sinconexion";
import {
  initialDay,
  requestDeviceLocation,
  type Trip,
  TripScreen,
  uuidv7,
  WithTrip,
} from "../viajes";
import { VIDEO_MAX_SECONDS } from "./api";
import { MediaCarousel } from "./MediaCarousel";
import { discardBlurFile } from "./blur";
import { PhotoSlot } from "./parts";
import { clearPickedPhotos, peekPickedPhotos, pickFromGallery } from "./pickedPhotos";
import { type PickedVideo, pickVideo } from "./pickVideo";
import type { NewUpload } from "./queue/uploadQueue";
import { useUploadsProfileId } from "./queue/useUploads";
import { prepareVideoUpload } from "./stopMedia";
import { saveToLibrary } from "./saveToLibrary";
import { StopPicker } from "./StopPicker";
import {
  enqueuePrepared,
  type PickedPhoto,
  pickedPhoto,
  placePicked,
  type PreparedUpload,
  preparePickedPhoto,
} from "./upload";
import { VideoPlayer } from "./VideoPlayer";

const PREVIEW_HEIGHT = 200;
const NOTE_MAX = 500;
/** Lo que se espera la ubicación tras hacer una foto; pasado, se sigue sin ella. */
export const LOCATION_TIMEOUT_MS = 8000;

/** La posición del móvil, o `null` si no llega a tiempo, no hay permiso o falla. */
async function locationOrNone() {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<null>((resolve) => {
    timer = setTimeout(() => {
      resolve(null);
    }, LOCATION_TIMEOUT_MS);
  });
  try {
    return await Promise.race([requestDeviceLocation().catch(() => null), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * «Añadir recuerdo» (boceto AnadirRecuerdo): una o varias fotos, hechas con la cámara o elegidas
 * de la galería, o un vídeo, con una nota; la parada se propone sola por la fecha y la ubicación y
 * se puede cambiar; se comparte con el grupo o se queda solo para quien lo escribe. Necesita red.
 */
export function AddMemoryScreen({
  tripId,
  travelerCount,
}: {
  tripId: string;
  /** Cuántos viajeros lo verán si se comparte; `null` mientras no se sabe. */
  travelerCount: number | null;
}) {
  return (
    <WithTrip tripId={tripId}>
      {(trip) => <Form trip={trip} travelerCount={travelerCount} />}
    </WithTrip>
  );
}

type Media =
  { kind: "photos"; photos: PickedPhoto[] } | { kind: "video"; video: PickedVideo } | null;
type Placement = { dayNumber: number; stopId: string | null };

const PICKER: ImagePicker.ImagePickerOptions = { mediaTypes: ["images"], exif: true, quality: 1 };

function errorKey(result: { status: number; code?: string }) {
  if (result.code === "FILE_TOO_LARGE") return "medios.memory.tooLarge" as const;
  if (result.code === "VIDEO_TOO_LONG") return "medios.memory.tooLong" as const;
  if (result.code === "PHOTO_UNREADABLE") return "medios.memory.unreadable" as const;
  if (result.status === 429) return "medios.memory.rateLimited" as const;
  if (result.status === 403) return "medios.memory.forbidden" as const;
  return "medios.memory.failed" as const;
}

function Form({ trip, travelerCount }: { trip: Trip; travelerCount: number | null }) {
  const { t } = useTranslation();
  const profileId = useUploadsProfileId();
  const goBack = useGoBack(`/viajes/${trip.id}/diario`);
  const online = useIsOnline();
  // En la maqueta web no hay galería: la ruta raíz deja una foto elegida.
  const [media, setMedia] = useState<Media>(() => {
    const assets = peekPickedPhotos(trip.id);
    return assets.length === 0 ? null : { kind: "photos", photos: assets.map(pickedPhoto) };
  });
  const toast = useToast();
  const [chosen, setChosen] = useState<Placement | null>(null);
  const [changing, setChanging] = useState(false);
  const [note, setNote] = useState("");
  const [shared, setShared] = useState(true);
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

  const first = media?.kind === "photos" ? (media.photos[0] ?? null) : null;
  const auto = first === null ? null : placePicked(trip, first);
  const detected = auto?.stopId != null && chosen === null;
  const placement: Placement = chosen ?? {
    dayNumber: auto?.dayNumber ?? initialDay(trip),
    stopId: auto?.stopId ?? null,
  };
  const stop = trip.days
    .flatMap((day) => day.stops)
    .find((candidate) => candidate.id === placement.stopId);
  const where = [
    stop?.place.name ?? t("medios.memory.dayWithoutStop", { day: placement.dayNumber }),
    first?.takenAt?.slice(11, 16),
  ]
    .filter((part) => part !== undefined)
    .join(" · ");

  /** Cambia las fotos o el vídeo: la parada se vuelve a proponer. */
  const choose = (next: Media) => {
    setMedia(next);
    setChosen(null);
    setError(null);
  };

  const fromGallery = async () => {
    const assets = await pickFromGallery();
    if (assets !== null) choose({ kind: "photos", photos: assets.map(pickedPhoto) });
  };

  // La foto hecha aquí se queda también en el carrete; si no se puede, el recuerdo sigue.
  const keepInLibrary = async (uri: string) => {
    try {
      if ((await saveToLibrary(uri)) === "denied") {
        toast.show({ message: t("medios.viewer.saveDenied") });
      }
    } catch {
      toast.show({ message: t("medios.viewer.saveError") });
    }
  };

  const fromCamera = async () => {
    setError(null);
    let asset: ImagePicker.ImagePickerAsset | undefined;
    try {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) {
        setError(t("medios.memory.cameraDenied"));
        return;
      }
      const result = await ImagePicker.launchCameraAsync(PICKER);
      asset = result.canceled ? undefined : result.assets[0];
    } catch {
      setError(t("medios.memory.cameraError"));
      return;
    }
    if (asset === undefined) return;
    void keepInLibrary(asset.uri);
    const photo = pickedPhoto(asset);
    // Recién hecha: si la cámara no dice cuándo ni dónde, es ahora y aquí.
    if (photo.takenAt === null) {
      const now = nowInZone(trip.timeZone, new Date());
      photo.takenAt = `${now.date}T${now.time}`;
    }
    if (photo.coords === null) {
      setLocating(true);
      photo.coords = await locationOrNone();
      if (!mounted.current) return;
      setLocating(false);
    }
    choose({ kind: "photos", photos: [photo] });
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
      choose({ kind: "video", video: picked });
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
  const send = async (content: NonNullable<Media>, owner: string): Promise<string | null> => {
    const text = note.trim();
    const memoryId = uuidv7();
    const memory: NewUpload = {
      target: {
        kind: "memory",
        tripId: trip.id,
        memoryId,
        input: {
          note: text === "" ? null : text,
          ...placement,
          visibility: shared ? "group" : "private",
        },
      },
      file: null,
      thumb: null,
    };
    const target = { memoryId, ...placement };
    const prepared: PreparedUpload[] = [];
    const items =
      content.kind === "video"
        ? [() => prepareVideoUpload(trip.id, content.video, uuidv7(), target)]
        : content.photos.map((photo) => () => preparePickedPhoto(trip, photo, uuidv7(), target));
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

  const save = async () => {
    if (media === null || saving.current || profileId === null) return;
    saving.current = true;
    setBusy(true);
    setError(null);
    const failure = await send(media, profileId);
    saving.current = false;
    if (!mounted.current) return;
    setBusy(false);
    if (failure !== null) {
      setError(failure);
      return;
    }
    goBack();
  };

  return (
    <TripScreen
      label={t("medios.memory.label")}
      title={t("medios.memory.title")}
      gap={spacing.md}
      footer={
        <View style={styles.footer}>
          {error === null ? null : <FieldError message={error} />}
          <Button
            label={t("medios.memory.save")}
            disabled={media === null || busy || !online}
            loading={saveBusy}
            {...(online ? {} : { hint: t("sinconexion.needsNetwork") })}
            onPress={() => {
              void save();
            }}
          />
          <NeedsNetwork />
        </View>
      }
    >
      <Preview media={media} />
      <View style={styles.sources}>
        <Source
          label={t("medios.memory.camera")}
          disabled={busy}
          onPress={() => {
            void fromCamera();
          }}
        />
        <Source
          label={t("medios.memory.gallery")}
          disabled={busy}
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
          disabled={busy}
          onPress={() => {
            void videoFromGallery();
          }}
        />
      </View>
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
  );
}

function Preview({ media }: { media: Media }) {
  if (media === null) {
    return <PhotoSlot id="recuerdo" source={null} style={styles.preview} />;
  }
  if (media.kind === "video") {
    return (
      <VideoPlayer
        id="recuerdo"
        uri={media.video.uri}
        poster={null}
        style={[styles.preview, styles.previewVideo]}
      />
    );
  }
  return (
    <MediaCarousel
      media={media.photos.map((photo, index) => ({
        id: `${String(index)}-${photo.asset.uri}`,
        kind: "photo" as const,
        source: photo.asset.uri === "" ? null : { uri: photo.asset.uri },
      }))}
      height={PREVIEW_HEIGHT}
      style={styles.preview}
      onOpen={() => undefined}
    />
  );
}

function Source({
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
      style={styles.source}
    >
      <NativeText style={styles.sourceText}>{label}</NativeText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  footer: { gap: spacing.xs2 },
  preview: { minHeight: PREVIEW_HEIGHT, borderRadius: radius.md },
  previewVideo: { height: PREVIEW_HEIGHT },
  sources: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  source: {
    minHeight: 44,
    justifyContent: "center",
    paddingHorizontal: spacing.md2,
    borderRadius: radius.chip + spacing.xxs,
    borderWidth: 1.5,
    borderColor: colors.text,
  },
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
