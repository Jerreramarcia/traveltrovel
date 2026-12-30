import { colors, radius, spacing, typography } from "@app/ui";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  FlatList,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Pressable,
  type StyleProp,
  StyleSheet,
  Text as NativeText,
  useWindowDimensions,
  View,
  type ViewStyle,
} from "react-native";
import { type MediaItem, VideoChip } from "./MediaTile";
import { PhotoSlot } from "./parts";

const DOT = 5;
const DOT_ACTIVE_WIDTH = 14;
// Puntos de posición que caben a la vez (como en el visor).
const MAX_DOTS = 5;
const DOT_DIM = "rgba(255,255,255,.55)";

export type MediaCarouselProps = {
  media: readonly MediaItem[];
  /** Se pulsó el medio `index`. */
  onOpen?: (item: MediaItem, index: number) => void;
  /** Alto del carrusel; el ancho es el del contenedor. */
  height: number;
  /** Medio que se ve; si se pasa, el carrusel va a él al cambiar (la tira de miniaturas lo mueve). */
  index?: number;
  onIndexChange?: (index: number) => void;
  /** Dónde va el «1 / 6»: arriba a la derecha (tarjeta de parada) o abajo (galería de un lugar). */
  counter?: "top" | "bottom";
  /** Pone los puntos de posición abajo a la derecha. */
  dots?: boolean;
  /** Hueco que tapa algo por abajo (la hoja que sube sobre la portada): el contador sube otro tanto. */
  bottomInset?: number;
  /** Algo sobre la esquina de arriba a la izquierda («08:30»). */
  badge?: React.ReactNode;
  testID?: string;
  style?: StyleProp<ViewStyle>;
};

/**
 * Carrusel de fotos y vídeos que se desliza de lado (boceto TimelineFotos: la parada con sus fotos
 * y «1 / 6»; boceto GaleriaLugar: el medio grande). Pulsar abre el visor. Los vídeos enseñan su
 * portada y su duración; se reproducen al abrirlos.
 */
export function MediaCarousel({
  media,
  onOpen,
  height,
  index,
  onIndexChange,
  counter = "top",
  dots = true,
  bottomInset = 0,
  badge,
  testID,
  style,
}: MediaCarouselProps) {
  const { t } = useTranslation();
  const [width, setWidth] = useState(useWindowDimensions().width);
  const [current, setCurrent] = useState(index ?? 0);
  const list = useRef<FlatList<MediaItem>>(null);
  const shown = index ?? current;

  // Si quien lo usa cambia el medio (la tira de miniaturas), el carrusel va a él.
  useEffect(() => {
    if (index !== undefined && index !== current && index < media.length) {
      setCurrent(index);
      list.current?.scrollToIndex({ index, animated: true });
    }
  }, [index, current, media.length]);

  const onLayout = (event: LayoutChangeEvent) => {
    setWidth(event.nativeEvent.layout.width);
  };
  const onScrollEnd = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const next = Math.max(
      0,
      Math.min(media.length - 1, Math.round(event.nativeEvent.contentOffset.x / width)),
    );
    setCurrent(next);
    onIndexChange?.(next);
  };

  const firstDot = Math.max(0, Math.min(shown - Math.floor(MAX_DOTS / 2), media.length - MAX_DOTS));
  const visibleDots = Array.from(
    { length: Math.min(MAX_DOTS, media.length) },
    (_, i) => firstDot + i,
  );
  const positionLabel = t("medios.carousel.position", { index: shown + 1, total: media.length });

  return (
    <View onLayout={onLayout} style={[{ height }, styles.box, style]}>
      <FlatList
        testID={testID}
        data={media}
        keyExtractor={(item) => item.id}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        ref={list}
        getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
        onMomentumScrollEnd={onScrollEnd}
        renderItem={({ item, index: position }) => {
          const label = item.kind === "video" ? t("medios.media.video") : t("medios.media.photo");
          const content = (
            <>
              <PhotoSlot id={item.id} source={item.source} style={StyleSheet.absoluteFill} />
              {item.kind === "video" ? (
                <VideoChip seconds={item.durationSeconds} inset={spacing.sm2} />
              ) : null}
            </>
          );
          // Sin nada que abrir es una imagen, no un botón apagado.
          return onOpen === undefined ? (
            <View
              accessible
              accessibilityRole="image"
              accessibilityLabel={label}
              style={{ width, height }}
            >
              {content}
            </View>
          ) : (
            <Pressable
              accessibilityRole="imagebutton"
              accessibilityLabel={label}
              onPress={() => {
                onOpen(item, position);
              }}
              style={{ width, height }}
            >
              {content}
            </Pressable>
          );
        }}
      />
      {badge === undefined ? null : (
        <View pointerEvents="none" style={styles.badge}>
          {badge}
        </View>
      )}
      {media.length > 1 ? (
        <>
          <View
            pointerEvents="none"
            style={[
              styles.counter,
              counter === "top"
                ? styles.counterTop
                : [styles.counterBottom, { bottom: spacing.md + bottomInset }],
            ]}
          >
            <NativeText style={styles.counterText}>{positionLabel}</NativeText>
          </View>
          {dots ? (
            <View pointerEvents="none" style={[styles.dots, { bottom: spacing.md + bottomInset }]}>
              {visibleDots.map((dot) => (
                <View key={dot} style={[styles.dot, dot === shown && styles.dotActive]} />
              ))}
            </View>
          ) : null}
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { overflow: "hidden", backgroundColor: colors.text },
  counter: {
    position: "absolute",
    backgroundColor: colors.overlay,
    borderRadius: radius.sm - 2,
    paddingHorizontal: spacing.sm2,
    paddingVertical: spacing.xxs,
  },
  badge: { position: "absolute", top: spacing.sm2, left: spacing.sm2 },
  counterTop: { top: spacing.sm2, right: spacing.sm2 },
  counterBottom: { bottom: spacing.md, right: spacing.md },
  counterText: { ...typography.captionTinyStrong, color: colors.white },
  dots: {
    position: "absolute",
    right: spacing.md,
    bottom: spacing.md,
    flexDirection: "row",
    gap: spacing.xs,
  },
  dot: { width: DOT, height: DOT, borderRadius: DOT / 2, backgroundColor: DOT_DIM },
  dotActive: { width: DOT_ACTIVE_WIDTH, backgroundColor: colors.white },
});
