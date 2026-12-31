import { colors, controlHeight, Icon, iconSize, spacing, typography } from "@app/ui";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  FlatList,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Pressable,
  StyleSheet,
  Text as NativeText,
  useWindowDimensions,
  View,
} from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import type { ImageSource, MediaItem } from "./MediaTile";
import { PhotoSlot } from "./parts";
import { PrivateTag } from "./PrivateTag";
import { VideoPlayer } from "./VideoPlayer";
import { Zoomable } from "./Zoomable";

/** Fondo del visor (boceto VisorFoto). */
const VIEWER_BACKGROUND = "#0B1714";
const ON_DARK_SOFT = "rgba(255,255,255,.14)";
const DOT_DIM = "rgba(255,255,255,.4)";
const DOT_SIZE = spacing.xs2;
const DOT_ACTIVE_WIDTH = 18;
const DOTS = 5;

/** Un medio del visor: la foto o el vídeo con lo que hace falta para pintarlo. */
export type ViewerMedia = MediaItem & {
  /** Foto a pantalla completa. */
  image: ImageSource | null;
  /** Solo los vídeos: de dónde se reproducen y su portada. */
  video?: { uri: string; headers?: Record<string, string>; poster: ImageSource | null };
};

export type MediaViewerProps = {
  media: readonly ViewerMedia[];
  /** Medio con el que se abre. */
  start: number;
  onClose: () => void;
  /** «3 / 14 · Día 1». */
  position: (index: number) => string;
  /** La parada («Ceremonia del té en Gion»). */
  title: (index: number) => string | undefined;
  /** «Foto de Marta R. · octubre». */
  byline: (index: number) => string;
  /** Si el medio es de un recuerdo «Solo tú»: lleva su candado junto al autor. */
  isPrivate?: (index: number) => boolean;
  /** «Ver el lugar»: si falta, no se pinta. */
  onViewPlace?: (index: number) => void;
  /** «Denunciar foto», abajo a la izquierda (boceto VisorFoto): si falta, no se pinta. */
  report?: { label: string; onPress: (index: number) => void };
  /** Otro botón redondo arriba a la derecha (borrar). */
  topAction?: ReactNode;
  /** Cambia el medio visible. */
  onIndexChange?: (index: number) => void;
  /** Sustituye la fila de abajo («Ver el lugar»), por ejemplo por la confirmación de borrar. */
  footer?: ReactNode;
  /** El medio visible, si lo lleva quien lo pinta: se le sigue aunque cambie de sitio. */
  currentId?: string;
  /**
   * Las acciones del medio (boceto VisorAcciones): ocupan la fila de abajo, sin puntos, y
   * «Ver el lugar» pasa a ser el nombre de la parada.
   */
  actions?: ReactNode;
  /** Identificadores de las pruebas del visor y de cada foto (`${photoTestID}-${id}`). */
  pagerTestID?: string;
  photoTestID?: string;
};

/**
 * Visor a pantalla completa de fotos y vídeos (bocetos VisorFoto y VisorAcciones): se desliza de uno
 * a otro, con la posición, la parada, el autor y «Ver el lugar». Sirve al álbum y a los medios de un
 * plan; los vídeos se reproducen en su sitio y las fotos se amplían (pellizco, doble toque o
 * «Ampliar»). «Denunciar foto» lo pone quien lo usa (`report`); «Compartir» del boceto es de otra fase.
 */
export function MediaViewer({
  media,
  start,
  onClose,
  position,
  title,
  byline,
  isPrivate,
  onViewPlace,
  report,
  topAction,
  onIndexChange,
  footer,
  currentId,
  actions,
  pagerTestID = "media-pager",
  photoTestID = "viewer-photo",
}: MediaViewerProps) {
  const { t } = useTranslation();
  const [width, setWidth] = useState(useWindowDimensions().width);
  const [internal, setInternal] = useState(start);
  const found = currentId === undefined ? -1 : media.findIndex((item) => item.id === currentId);
  const index = found === -1 ? internal : found;
  // El medio ampliado; al pasar a otro, deja de estarlo.
  const [zoomedId, setZoomedId] = useState<string | null>(null);
  // Alto del visor: cada medio ocupa todo el alto (en web la celda no lo hereda sola).
  const [height, setHeight] = useState(0);
  const list = useRef<FlatList<ViewerMedia>>(null);
  const last = Math.max(0, media.length - 1);
  const shown = Math.min(index, last);
  const heading = title(shown);
  const current = media[shown];
  const photo = current?.kind === "photo";
  const zoomed = photo && zoomedId === current.id;

  // El ancho real llega con `onLayout` y puede no ser el de la ventana: se vuelve al medio que se
  // abrió (o al que se ve) con el ancho medido, sin animación.
  useEffect(() => {
    list.current?.scrollToOffset({ offset: width * shown, animated: false });
    // Al cambiar el ancho, o si el medio visible cambia de sitio (se movió o se borró otro); al
    // deslizar, el propio scroll ya está en su sitio.
  }, [width, shown]);

  const onScrollEnd = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const next = Math.max(0, Math.min(last, Math.round(event.nativeEvent.contentOffset.x / width)));
    setInternal(next);
    if (next !== shown) setZoomedId(null);
    onIndexChange?.(next);
  };

  const firstDot = Math.max(0, Math.min(shown - Math.floor(DOTS / 2), media.length - DOTS));
  const dots = Array.from({ length: Math.min(DOTS, media.length) }, (_, i) => firstDot + i);

  return (
    // En un `Modal` de Android los gestos necesitan su propia raíz.
    <GestureHandlerRootView style={styles.screen}>
      <View style={styles.top}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("medios.viewer.close")}
          onPress={onClose}
          style={styles.round}
        >
          <Icon name="close" size={iconSize.back} color={colors.white} />
        </Pressable>
        <NativeText style={styles.position}>{position(shown)}</NativeText>
        {photo ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t(zoomed ? "medios.viewer.zoomOut" : "medios.viewer.zoomIn")}
            onPress={() => {
              setZoomedId(zoomed ? null : current.id);
            }}
            style={styles.round}
          >
            <Icon name="zoom-in" size={iconSize.back} color={colors.white} />
          </Pressable>
        ) : null}
        {topAction}
      </View>
      <FlatList
        ref={list}
        testID={pagerTestID}
        data={media}
        keyExtractor={(item) => item.id}
        horizontal
        pagingEnabled
        scrollEnabled={!zoomed}
        showsHorizontalScrollIndicator={false}
        initialScrollIndex={start}
        getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
        onMomentumScrollEnd={onScrollEnd}
        style={styles.pager}
        onLayout={(event) => {
          // El ancho del visor, no el de la ventana: en la maqueta web la app es más estrecha.
          setWidth(event.nativeEvent.layout.width);
          setHeight(event.nativeEvent.layout.height);
        }}
        renderItem={({ item, index: position }) => (
          <View style={height === 0 ? { width } : { width, height }}>
            {item.kind === "video" && item.video !== undefined ? (
              <VideoPlayer
                id={item.id}
                testID={`viewer-video-${item.id}`}
                uri={item.video.uri}
                {...(item.video.headers === undefined ? {} : { headers: item.video.headers })}
                poster={item.video.poster}
                fit="contain"
                active={position === shown}
                style={styles.slide}
              />
            ) : (
              <Zoomable
                id={item.id}
                zoomed={zoomedId === item.id}
                onZoomedChange={(next) => {
                  setZoomedId(next ? item.id : null);
                }}
              >
                <PhotoSlot
                  id={item.id}
                  source={item.image}
                  testID={`${photoTestID}-${item.id}`}
                  fit="contain"
                  style={styles.slide}
                />
              </Zoomable>
            )}
          </View>
        )}
      />
      <View style={styles.info}>
        {heading === undefined ? null : actions !== undefined && onViewPlace !== undefined ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("medios.viewer.viewPlace")}
            onPress={() => {
              onViewPlace(shown);
            }}
            style={styles.titleLink}
          >
            <NativeText style={styles.title}>{heading}</NativeText>
            <Icon name="chevron-right" size={iconSize.text} color={colors.white} />
          </Pressable>
        ) : (
          <NativeText accessibilityRole="header" style={styles.title}>
            {heading}
          </NativeText>
        )}
        <View style={styles.authorRow}>
          <View style={styles.byline}>
            {isPrivate?.(shown) === true ? <PrivateTag inline testID="viewer-private" /> : null}
            <NativeText style={styles.author}>{byline(shown)}</NativeText>
          </View>
          {actions !== undefined && photo ? (
            <NativeText style={styles.hint}>{t("medios.viewer.pinchHint")}</NativeText>
          ) : null}
        </View>
        {actions !== undefined ? null : (
          <View style={styles.dots}>
            {dots.map((dot) => (
              <View key={dot} style={[styles.dot, dot === shown && styles.dotActive]} />
            ))}
          </View>
        )}
      </View>
      {footer ?? actions ?? (
        <View style={styles.bottom}>
          {report === undefined ? null : (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={report.label}
              onPress={() => {
                report.onPress(shown);
              }}
              style={styles.report}
            >
              <Icon name="alert-triangle" size={iconSize.text} color={colors.white} />
              <NativeText style={styles.reportText}>{report.label}</NativeText>
            </Pressable>
          )}
          <View style={styles.flex} />
          {onViewPlace === undefined || heading === undefined ? null : (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("medios.viewer.viewPlace")}
              onPress={() => {
                onViewPlace(shown);
              }}
              style={styles.viewPlace}
            >
              <NativeText style={styles.viewPlaceText}>{t("medios.viewer.viewPlace")}</NativeText>
              <Icon name="chevron-right" size={iconSize.text} color={colors.white} />
            </Pressable>
          )}
        </View>
      )}
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: VIEWER_BACKGROUND },
  top: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
    paddingBottom: spacing.lg3,
  },
  position: { ...typography.caption, flex: 1, color: colors.onDarkMuted },
  round: {
    width: controlHeight.min,
    minHeight: controlHeight.min,
    borderRadius: controlHeight.min / 2,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: ON_DARK_SOFT,
  },
  pager: { flex: 1 },
  slide: { flex: 1 },
  info: { gap: spacing.xs, paddingHorizontal: spacing.lg3, paddingTop: spacing.lg3 },
  title: { ...typography.headline, color: colors.white },
  titleLink: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs2,
    minHeight: controlHeight.min,
  },
  byline: { flexDirection: "row", alignItems: "center", gap: spacing.xs2, flexShrink: 1 },
  authorRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: spacing.sm,
    marginBottom: spacing.sm,
  },
  author: { ...typography.bodySmall, color: colors.onDarkMuted, flexShrink: 1 },
  hint: { ...typography.captionSmall, color: colors.onDarkMuted },
  dots: { flexDirection: "row", justifyContent: "center", gap: spacing.xs2 },
  dot: { width: DOT_SIZE, height: DOT_SIZE, borderRadius: DOT_SIZE / 2, backgroundColor: DOT_DIM },
  dotActive: { width: DOT_ACTIVE_WIDTH, backgroundColor: colors.white },
  bottom: {
    flexDirection: "row",
    justifyContent: "flex-end",
    minHeight: controlHeight.min,
    paddingHorizontal: spacing.lg3,
    paddingTop: spacing.md,
    paddingBottom: spacing.xl,
  },
  viewPlace: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs2,
    minHeight: controlHeight.min,
  },
  viewPlaceText: { ...typography.label, color: colors.white },
  flex: { flex: 1 },
  // Como en el boceto: más discreto que «Ver el lugar».
  report: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs2,
    minHeight: controlHeight.min,
    opacity: 0.85,
  },
  reportText: { ...typography.caption, color: colors.white },
});
