import { colors, Icon, radius, spacing, typography } from "@app/ui";
import {
  Pressable,
  type StyleProp,
  StyleSheet,
  Text as NativeText,
  View,
  type ViewStyle,
} from "react-native";
import { useTranslation } from "react-i18next";
import { formatClock } from "./clock";
import { PhotoSlot } from "./parts";

/** Origen de una imagen: su dirección y, si no es pública, las cabeceras de la petición. */
export type ImageSource = { uri: string; headers?: Record<string, string> };

/** Lo que el carrusel, la tira y el visor saben de un medio: su imagen (o portada) y si es vídeo. */
export type MediaItem = {
  id: string;
  kind: "photo" | "video";
  /** La foto, su miniatura o la portada del vídeo. `null`: solo el degradado. */
  source: ImageSource | null;
  durationSeconds?: number | null;
};

const CHIP_ICON = 11;
const CHIP_INSET = spacing.xs2;

/** Etiqueta de duración de un vídeo («▶ 0:24»), sobre la esquina de abajo a la izquierda. */
export function VideoChip({
  seconds,
  inset = CHIP_INSET,
}: {
  seconds: number | null | undefined;
  inset?: number;
}) {
  return (
    <View style={[styles.chip, { left: inset, bottom: inset }]}>
      <Icon name="play" size={CHIP_ICON} color={colors.white} fill={colors.white} strokeWidth={2} />
      {seconds === null || seconds === undefined ? null : (
        <NativeText style={styles.chipText}>{formatClock(seconds)}</NativeText>
      )}
    </View>
  );
}

/**
 * Cuadro de una foto o un vídeo (boceto GaleriaPlan): la imagen con su degradado detrás y, si es
 * vídeo, su duración. Pulsable; `style` da el tamaño (cuadrado en la cuadrícula, 82 en la ficha).
 */
export function MediaTile({
  item,
  onPress,
  style,
  testID,
  children,
}: {
  item: MediaItem;
  /** Sin él el cuadro solo enseña: no es un botón. */
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  children?: React.ReactNode;
}) {
  const { t } = useTranslation();
  const label = item.kind === "video" ? t("medios.media.video") : t("medios.media.photo");
  const content = (
    <>
      <PhotoSlot id={item.id} source={item.source} style={StyleSheet.absoluteFill} />
      {item.kind === "video" ? <VideoChip seconds={item.durationSeconds} /> : null}
      {children}
    </>
  );
  // Sin acción no es un botón apagado, que el lector de pantalla anunciaría: es una imagen.
  if (onPress === undefined) {
    return (
      <View
        accessible
        accessibilityRole="image"
        accessibilityLabel={label}
        {...(testID === undefined ? {} : { testID })}
        style={[styles.tile, style]}
      >
        {content}
      </View>
    );
  }
  return (
    <Pressable
      accessibilityRole="imagebutton"
      accessibilityLabel={label}
      {...(testID === undefined ? {} : { testID })}
      onPress={onPress}
      style={[styles.tile, style]}
    >
      {content}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  tile: { overflow: "hidden", borderRadius: radius.input - 2 },
  chip: {
    position: "absolute",
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xxs2,
    backgroundColor: colors.overlay,
    borderRadius: radius.chip / 2,
    paddingHorizontal: spacing.sm2 - 3,
    paddingVertical: spacing.xxs,
  },
  chipText: { ...typography.captionTinyStrong, color: colors.white },
});
