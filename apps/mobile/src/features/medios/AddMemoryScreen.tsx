import { nowInZone } from "@app/shared";
import { Button, colors, Icon, iconSize, radius, spacing, TextField, typography } from "@app/ui";
import { useQueryClient } from "@tanstack/react-query";
import * as ImagePicker from "expo-image-picker";
import i18n from "i18next";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Alert, Pressable, StyleSheet, Text as NativeText, View } from "react-native";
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
import { MediaCarousel } from "./MediaCarousel";
import { createMemory, deleteMemory } from "./memories";
import { PhotoSlot } from "./parts";
import { clearPickedPhotos, peekPickedPhotos, pickFromGallery } from "./pickedPhotos";
import { type PickedVideo, pickVideo } from "./pickVideo";
import { uploadStopVideo } from "./stopMedia";
import { StopPicker } from "./StopPicker";
import { type PickedPhoto, pickedPhoto, placePicked, uploadPickedPhoto } from "./upload";
import { photosKey } from "./usePhotos";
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
 * Borra el recuerdo que se quedó sin nada al salir de la pantalla. Como ya no hay pantalla donde
 * decirlo, un fallo sale en un aviso del sistema.
 */
async function discardEmptyMemory(tripId: string, memoryId: string): Promise<void> {
  const removed = await deleteMemory(tripId, memoryId);
  if (!removed.ok && removed.status !== 404) {
    Alert.alert(i18n.t("medios.memory.discardFailed"), i18n.t("medios.memory.discardFailedBody"));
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

/** Lo que ya se ha mandado al guardar: reintentar sigue con los mismos ids y no duplica nada. */
type Attempt = {
  signature: string;
  memoryId: string;
  photoIds: string[];
  done: Set<number>;
  video: PickedVideo | null;
};

const PICKER: ImagePicker.ImagePickerOptions = { mediaTypes: ["images"], exif: true, quality: 1 };

function errorKey(result: { status: number; code?: string }) {
  if (result.code === "FILE_TOO_LARGE") return "medios.memory.tooLarge" as const;
  if (result.code === "VIDEO_TOO_LONG") return "medios.memory.tooLong" as const;
  if (result.code === "PHOTO_UNREADABLE") return "medios.memory.unreadable" as const;
  if (result.status === 429) return "medios.memory.rateLimited" as const;
  if (result.status === 403) return "medios.memory.forbidden" as const;
  return "medios.memory.failed" as const;
}

/** Qué decir cuando se guardaron algunas fotos y otras no: el recuerdo ya está en el diario. */
function partialKey(result: { status: number; code?: string }) {
  if (result.status === 413 || result.code === "FILE_TOO_LARGE")
    return "medios.memory.partialTooLarge" as const;
  if (result.status === 429) return "medios.memory.partialRateLimited" as const;
  return "medios.memory.partialRetry" as const;
}

function Form({ trip, travelerCount }: { trip: Trip; travelerCount: number | null }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const goBack = useGoBack(`/viajes/${trip.id}/diario`);
  const online = useIsOnline();
  // En la maqueta web no hay galería: la ruta raíz deja una foto elegida.
  const [media, setMedia] = useState<Media>(() => {
    const assets = peekPickedPhotos(trip.id);
    return assets.length === 0 ? null : { kind: "photos", photos: assets.map(pickedPhoto) };
  });
  const [chosen, setChosen] = useState<Placement | null>(null);
  const [changing, setChanging] = useState(false);
  const [note, setNote] = useState("");
  const [shared, setShared] = useState(true);
  const [saveBusy, setBusy] = useState(false);
  // Esperando la ubicación de la foto recién hecha: aún no se puede guardar lo de antes.
  const [locating, setLocating] = useState(false);
  const busy = saveBusy || locating;
  const [error, setError] = useState<string | null>(null);
  const attempt = useRef<Attempt | null>(null);
  const saving = useRef(false);
  // Si se sale mientras se guarda, al acabar no se navega: sacaría a la persona de donde esté.
  const mounted = useRef(true);

  useEffect(() => {
    clearPickedPhotos();
    mounted.current = true;
    return () => {
      mounted.current = false;
      // Se sale con un recuerdo creado y sin nada subido: se borra, no queda vacío en el diario.
      const left = attempt.current;
      // Guardando, decide `save` cuando acabe.
      if (left !== null && left.done.size === 0 && !saving.current) {
        void discardEmptyMemory(trip.id, left.memoryId).then(() =>
          queryClient.invalidateQueries({ queryKey: photosKey(trip.id) }),
        );
      }
    };
  }, [trip.id, queryClient]);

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
    }
  };

  /** Crea el recuerdo y le sube lo suyo. Devuelve el texto del error o `null`. */
  const send = async (content: NonNullable<Media>): Promise<string | null> => {
    const text = note.trim();
    const fields = {
      note: text === "" ? null : text,
      ...placement,
      visibility: shared ? ("group" as const) : ("private" as const),
    };
    const signature = JSON.stringify([
      fields,
      content.kind === "video"
        ? [content.video.uri]
        : content.photos.map((photo) => photo.asset.uri),
    ]);
    // Cambió algo desde el intento fallido: aquel recuerdo se borra y se empieza otro.
    if (attempt.current !== null && attempt.current.signature !== signature) {
      const removed = await deleteMemory(trip.id, attempt.current.memoryId);
      if (!removed.ok && removed.status !== 404) return t(errorKey(removed));
      attempt.current = null;
    }
    const current = (attempt.current ??= {
      signature,
      memoryId: uuidv7(),
      photoIds: content.kind === "photos" ? content.photos.map(() => uuidv7()) : [],
      done: new Set<number>(),
      // Copia: otro intento de este vídeo lleva otro id.
      video: content.kind === "video" ? { ...content.video } : null,
    });
    const created = await createMemory(trip.id, { id: current.memoryId, ...fields });
    if (!created.ok) return t(errorKey(created));
    const target = { memoryId: current.memoryId, ...placement };
    if (current.video !== null) {
      const sent = await uploadStopVideo(trip.id, current.video, target);
      return sent.ok ? null : t(errorKey(sent));
    }
    if (content.kind !== "photos") return null;
    for (const [index, photo] of content.photos.entries()) {
      if (current.done.has(index)) continue;
      const sent = await uploadPickedPhoto(
        trip,
        photo,
        current.photoIds[index] ?? uuidv7(),
        target,
      );
      if (!sent.ok) {
        if (current.done.size === 0) return t(errorKey(sent));
        const saved = t("medios.memory.partial", {
          done: current.done.size,
          count: content.photos.length,
        });
        return `${saved} ${t(partialKey(sent))}`;
      }
      current.done.add(index);
    }
    return null;
  };

  const save = async () => {
    if (media === null || saving.current) return;
    saving.current = true;
    setBusy(true);
    setError(null);
    const failure = await send(media);
    // Se salió mientras se guardaba y no llegó a subir nada: no queda un recuerdo vacío.
    const left = attempt.current;
    if (failure !== null && !mounted.current && left !== null && left.done.size === 0) {
      await discardEmptyMemory(trip.id, left.memoryId);
    }
    await queryClient.invalidateQueries({ queryKey: photosKey(trip.id) });
    saving.current = false;
    if (failure === null) attempt.current = null;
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
          label={t("medios.memory.video")}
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
