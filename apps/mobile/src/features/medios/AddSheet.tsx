import {
  borderWidth,
  CircleIconButton,
  colors,
  Icon,
  type IconName,
  iconSize,
  radius,
  spacing,
  typography,
} from "@app/ui";
import { useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text as NativeText, View } from "react-native";
import { useToast } from "../../lib/toast";
import { useGoBack } from "../../navigation/useGoBack";
import { FieldError } from "../../ui";
import { type Trip, uuidv7, WithTrip } from "../viajes";
import { useTakePhoto } from "./camera";
import { pickMediaFromGallery, setPickedPhotos } from "./pickedPhotos";
import { useUploadsProfileId } from "./queue/useUploads";
import {
  addMedia,
  enqueuePrepared,
  type MediaPlacement,
  placePicked,
  preparePickedPhoto,
} from "./upload";
import { mediaError } from "./mediaError";

type Props = {
  tripId: string;
  dayNumber?: number | undefined;
  /** Con parada, lo que se suba ya lleva día y parada y no pasa por «Elegir fotos». */
  stopId?: string | undefined;
  /** Cuántos viajeros lo verán; `null` mientras no se sabe. */
  travelerCount: number | null;
};

/**
 * La hoja «Añadir» (boceto HojaAnadir): hacer una foto, elegir fotos y vídeos o escribir un
 * recuerdo. Sin red también: lo elegido se queda en la cola de subidas.
 */
export function AddSheet({ tripId, ...props }: Props) {
  return <WithTrip tripId={tripId}>{(trip) => <Sheet trip={trip} {...props} />}</WithTrip>;
}

function Sheet({ trip, dayNumber, stopId, travelerCount }: Omit<Props, "tripId"> & { trip: Trip }) {
  const { t } = useTranslation();
  const router = useRouter();
  const goBack = useGoBack(`/viajes/${trip.id}`);
  const profileId = useUploadsProfileId();
  const takePhoto = useTakePhoto();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Si la hoja se cierra mientras se prepara, se encola igual pero ya no se navega.
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // El día de la parada, si no llega.
  const stopDay = trip.days.find((day) => day.stops.some((stop) => stop.id === stopId))?.dayNumber;
  const day = stopDay ?? trip.days.find((d) => d.dayNumber === dayNumber)?.dayNumber;
  const place: MediaPlacement | null =
    stopDay === undefined ? null : { dayNumber: stopDay, stopId: stopId ?? null };

  /**
   * Una sola acción a la vez. `null`: ha ido bien y la hoja se cierra; `undefined`: se queda como
   * estaba; un texto: se queda con ese aviso.
   */
  const run = async (action: () => Promise<string | null | undefined>) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    let failure: string | null | undefined;
    try {
      failure = await action();
    } catch {
      failure = t("medios.memory.failed");
    }
    if (!mounted.current) return;
    setBusy(false);
    setPreparing(false);
    if (failure === null) goBack();
    else if (failure !== undefined) setError(failure);
  };

  const camera = async () => {
    // Con parada o día no hace falta la ubicación para colocarla.
    const result = await takePhoto(trip, { locate: day === undefined });
    if (result === null || profileId === null) return undefined;
    if ("error" in result) return t(`medios.memory.${result.error}`);
    const detected = placePicked(trip, result.photo);
    const target = place ?? (day === undefined ? detected : { dayNumber: day, stopId: null });
    const prepared = await preparePickedPhoto(trip, result.photo, uuidv7(), target);
    if (!prepared.ok) return mediaError(t, ["unreadable"]);
    await enqueuePrepared(profileId, [prepared.prepared]);
    return null;
  };

  const gallery = async () => {
    const assets = await pickMediaFromGallery();
    if (assets === null) return undefined;
    if (place === null) {
      setPickedPhotos(trip.id, assets);
      router.replace(`/viajes/${trip.id}/fotos/elegir`);
      return undefined;
    }
    if (profileId === null) return undefined;
    if (assets.some((asset) => asset.type === "video")) setPreparing(true);
    const failed = await addMedia(
      trip,
      profileId,
      assets.map((asset) => ({ id: uuidv7(), asset, place })),
    );
    if (failed.size === 0) return null;
    if (failed.size === assets.length) return mediaError(t, [...failed.values()]);
    // Lo demás ya está en la cola: dejar la hoja abierta invitaría a elegirlo (y subirlo) otra vez.
    toast.show({
      message: t("medios.addSheet.partial", {
        added: assets.length - failed.size,
        failed: failed.size,
      }),
    });
    return null;
  };

  const memory = () => {
    const query = [
      day === undefined ? null : `dayNumber=${String(day)}`,
      place === null ? null : `stopId=${String(place.stopId)}`,
    ]
      .filter((part) => part !== null)
      .join("&");
    router.replace(`/viajes/${trip.id}/diario/nuevo${query === "" ? "" : `?${query}`}`);
  };

  return (
    <View style={styles.sheet}>
      <View style={styles.handle} />
      <View style={styles.header}>
        <NativeText accessibilityRole="header" style={styles.title}>
          {t("medios.addSheet.title")}
        </NativeText>
        <CircleIconButton
          icon="close"
          accessibilityLabel={t("medios.addSheet.close")}
          onPress={goBack}
        />
      </View>
      <Option
        icon="camera"
        title={t("medios.addSheet.camera")}
        body={t("medios.addSheet.cameraBody")}
        disabled={busy}
        onPress={() => {
          void run(camera);
        }}
      />
      <Option
        icon="image"
        title={t("medios.addSheet.gallery")}
        body={preparing ? t("medios.memory.preparingVideo") : t("medios.addSheet.galleryBody")}
        disabled={busy}
        onPress={() => {
          void run(gallery);
        }}
      />
      <Option
        icon="pencil"
        title={t("medios.addSheet.memory")}
        body={t("medios.addSheet.memoryBody")}
        disabled={busy}
        onPress={memory}
      />
      {error === null ? null : <FieldError message={error} />}
      {travelerCount === null || travelerCount < 2 ? null : (
        <NativeText style={styles.seenBy}>
          {t("medios.album.seenBy", { count: travelerCount })}
        </NativeText>
      )}
    </View>
  );
}

function Option({
  icon,
  title,
  body,
  disabled,
  onPress,
}: {
  icon: IconName;
  title: string;
  body: string;
  disabled: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}, ${body}`}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={styles.option}
    >
      <View style={styles.optionIcon}>
        <Icon name={icon} size={iconSize.back} color={colors.accent} />
      </View>
      <View style={styles.optionTexts}>
        <NativeText style={styles.optionTitle}>{title}</NativeText>
        <NativeText style={styles.optionBody}>{body}</NativeText>
      </View>
    </Pressable>
  );
}

// Medidas del boceto HojaAnadir.
const HANDLE = { width: 40, height: 4 };
const ICON_CIRCLE = 52;
const OPTION_HEIGHT = 76;

const styles = StyleSheet.create({
  sheet: {
    backgroundColor: colors.background,
    paddingHorizontal: spacing.lg3,
    paddingTop: spacing.sm2,
    paddingBottom: spacing.lg,
    gap: spacing.sm2,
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
  option: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md2,
    minHeight: OPTION_HEIGHT,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: borderWidth.thin,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  optionIcon: {
    width: ICON_CIRCLE,
    height: ICON_CIRCLE,
    borderRadius: ICON_CIRCLE / 2,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.accentLight,
  },
  optionTexts: { flex: 1, gap: spacing.xxs },
  optionTitle: { ...typography.bodyStrong, color: colors.text },
  optionBody: { ...typography.caption, color: colors.textSecondary },
  seenBy: { ...typography.captionSmall, color: colors.textSecondary, textAlign: "center" },
});
