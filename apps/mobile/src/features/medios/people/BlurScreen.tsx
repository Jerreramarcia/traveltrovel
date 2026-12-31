import { borderWidth, Button, colors, radius, ScreenHeader, spacing, typography } from "@app/ui";
import { useCallback, useEffect, useRef, useState } from "react";
import type { ComponentRef } from "react";
import { useTranslation } from "react-i18next";
import {
  type GestureResponderEvent,
  type LayoutChangeEvent,
  StyleSheet,
  Text as NativeText,
  View,
} from "react-native";
import {
  GestureDetector,
  GestureHandlerRootView,
  usePinchGesture,
} from "react-native-gesture-handler";
import { useConfirmDiscard } from "../../../navigation/useConfirmDiscard";
import { FieldError, FilterChip, TextAction } from "../../../ui";
import { useSession } from "../../identidad";
import { NeedsNetwork, useIsOnline } from "../../sinconexion";
import { StateScreen } from "../../sistema";
import { BlurCanvas } from "../BlurCanvas";
import { discardBlurFile, loadBlurSource, renderBlurred } from "../blur";
import {
  BRUSH_RADIUS,
  type BrushSize,
  blurSigma,
  blurSize,
  type Circle,
  circlesAlong,
  scaleCircles,
} from "../blurShapes";
import { type PreparedPhoto, preparePhoto } from "../preparePhoto";
import { measureOrigin } from "./measureOrigin";

const SIZES = ["small", "medium", "large"] as const;
/** Aumento del botón «Ampliar» y tope del pellizco. */
const ZOOMED = 2;
const MAX_ZOOM = 4;

type Point = { x: number; y: number };
const CENTER: Point = { x: 0, y: 0 };
const clamp = (value: number, limit: number) => Math.min(limit, Math.max(-limit, value));

/** La foto ya difuminada, sin metadatos y con su miniatura (el recorrido de la fase 5). */
export type BlurredPhoto = PreparedPhoto;

/**
 * La herramienta de difuminar: se toca o se arrastra sobre la foto, con tres tamaños de pincel,
 * deshacer, ampliar (pellizco o botón) y vista previa. Al guardar entrega la foto difuminada a
 * `onBlurred`, que la sube donde toque (un plan, una reseña) y devuelve el texto del error o `null`
 * si ya está; entonces se sale con `onDone`. La foto original no cambia. Salir con trazos sin
 * guardar pregunta antes.
 */
export function BlurScreen({
  mediaId,
  url,
  onBack,
  onBlurred,
  onDone,
}: {
  /** La foto que se difumina: nombra su copia en la caché del móvil. */
  mediaId: string;
  /** De dónde se baja la foto (con la sesión). */
  url: string;
  onBack: () => void;
  onBlurred: (photo: BlurredPhoto) => Promise<string | null>;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const online = useIsOnline();
  const { source, failed, retry } = useBlurSource(mediaId, url);
  const [frame, setFrame] = useState<{ width: number; height: number } | null>(null);
  // Cada toque o arrastre es un trazo: «Deshacer» quita uno entero.
  const [strokes, setStrokes] = useState<Circle[][]>([]);
  const [brush, setBrush] = useState<BrushSize>("medium");
  const [preview, setPreview] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // La ya preparada, por si `onBlurred` falla: reintentar entrega la misma, sin rehacerla.
  const prepared = useRef<{ strokes: Circle[][]; photo: BlurredPhoto; files: string[] } | null>(
    null,
  );
  // Lo preparado que no se llegó a entregar se borra al salir.
  useEffect(
    () => () => {
      for (const file of prepared.current?.files ?? []) discardBlurFile(file);
    },
    [],
  );

  const area = useRef<ComponentRef<typeof View>>(null);
  // Dónde está el lienzo en la página: se mide al empezar cada gesto.
  const origin = useRef<Point | null>(null);
  // Los círculos de un trazo solo se ven mientras se pinta.
  const [drawing, setDrawing] = useState(false);
  // El trazo que se está empezando: su medida puede no haber llegado aún.
  const starting = useRef<{ cancelled: boolean; added: boolean } | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState(CENTER);
  // Ampliada, el dedo mueve la foto en vez de pintar.
  const [moving, setMoving] = useState(false);
  const moveFrom = useRef<{ page: Point; pan: Point } | null>(null);
  const pinchFrom = useRef(1);
  const { dialog, allowLeave } = useConfirmDiscard(strokes.length > 0, "blur");

  const zoomTo = (next: number) => {
    setZoom(next);
    if (next === 1) {
      setPan(CENTER);
      setMoving(false);
    }
  };
  // Un segundo dedo es un pellizco: lo que empezó el primero no es un trazo.
  const dropStroke = () => {
    const stroke = starting.current;
    if (stroke === null) return;
    starting.current = null;
    stroke.cancelled = true;
    setDrawing(false);
    origin.current = null;
    if (stroke.added) setStrokes((all) => all.slice(0, -1));
  };
  // Corre en JS (cambia el estado de React): sin el enganche de reanimated.
  const pinch = usePinchGesture({
    testID: "blur-pinch",
    runOnJS: true,
    disableReanimated: true,
    onActivate: () => {
      pinchFrom.current = zoom;
      dropStroke();
    },
    onUpdate: (event) => {
      zoomTo(Math.min(MAX_ZOOM, Math.max(1, pinchFrom.current * event.scale)));
    },
  });

  if (source === null) {
    return failed ? (
      <StateScreen kind="error" primary={{ label: t("state.retry"), onPress: retry }} />
    ) : (
      <StateScreen kind="loading" />
    );
  }

  // La foto entera dentro del hueco: el lienzo mide exactamente lo que se ve de ella.
  const fit =
    frame === null ? 0 : Math.min(frame.width / source.width, frame.height / source.height);
  const fitted = { width: source.width * fit, height: source.height * fit };
  // Ampliar es pintar la foto más grande: los trazos se guardan en las medidas sin ampliar.
  const shown = { width: fitted.width * zoom, height: fitted.height * zoom };
  const circles = strokes.flat();
  const painting = drawing ? (strokes[strokes.length - 1] ?? []) : [];

  // Con la posición en la página menos la del lienzo: `locationX` depende de qué vista reciba el
  // toque.
  const pagePoint = (event: GestureResponderEvent) => ({
    x: event.nativeEvent.pageX,
    y: event.nativeEvent.pageY,
  });
  const start = (event: GestureResponderEvent) => {
    const page = pagePoint(event);
    setError(null);
    if (moving) {
      moveFrom.current = { page, pan };
      return;
    }
    origin.current = null;
    setDrawing(true);
    const stroke = { cancelled: false, added: false };
    starting.current = stroke;
    measureOrigin(area.current, (x, y) => {
      if (stroke.cancelled) return;
      stroke.added = true;
      origin.current = { x, y };
      const circle = {
        x: (page.x - x) / zoom,
        y: (page.y - y) / zoom,
        radius: BRUSH_RADIUS[brush] / zoom,
      };
      setStrokes((all) => [...all, [circle]]);
    });
  };
  const drag = (event: GestureResponderEvent) => {
    const touches = event.nativeEvent.touches as unknown[] | undefined;
    if (touches !== undefined && touches.length > 1) {
      dropStroke();
      return;
    }
    const page = pagePoint(event);
    if (moving) {
      const from = moveFrom.current;
      if (from === null) return;
      setPan({
        x: clamp(from.pan.x + page.x - from.page.x, (shown.width - fitted.width) / 2),
        y: clamp(from.pan.y + page.y - from.page.y, (shown.height - fitted.height) / 2),
      });
      return;
    }
    const at = origin.current;
    if (at === null) return;
    const point = { x: (page.x - at.x) / zoom, y: (page.y - at.y) / zoom };
    setStrokes((all) => {
      const stroke = all[all.length - 1];
      const last = stroke?.[stroke.length - 1];
      if (stroke === undefined || last === undefined) return all;
      return [...all.slice(0, -1), [...stroke, ...circlesAlong(last, point)]];
    });
  };
  const end = () => {
    starting.current = null;
    setDrawing(false);
    origin.current = null;
    moveFrom.current = null;
  };

  const prepare = async (): Promise<BlurredPhoto> => {
    if (prepared.current?.strokes === strokes) return prepared.current.photo;
    // Otros trazos: lo preparado antes ya no vale.
    for (const file of prepared.current?.files ?? []) discardBlurFile(file);
    prepared.current = null;
    const blurred = await renderBlurred(source.uri, scaleCircles(circles, 1 / fit));
    const size = blurSize(source.width, source.height);
    let photo: BlurredPhoto;
    try {
      // El mismo recorrido que las fotos de la fase 5: sin metadatos, con su tope y su miniatura.
      photo = await preparePhoto({ uri: blurred, width: size.width, height: size.height });
    } catch (failure) {
      discardBlurFile(blurred);
      throw failure;
    }
    prepared.current = { strokes, photo, files: [blurred, photo.image.uri, photo.thumb.uri] };
    return photo;
  };

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      const failure = await onBlurred(await prepare());
      if (failure !== null) {
        setError(failure);
        return;
      }
      // Ya entregada, no se queda en el móvil.
      for (const file of prepared.current?.files ?? []) discardBlurFile(file);
      prepared.current = null;
      allowLeave();
      onDone();
    } catch {
      setError(t("planes.publish.media.blurFailed"));
    } finally {
      setSaving(false);
    }
  };

  // Sin desplazamiento: un `ScrollView` se quedaría con los arrastres verticales sobre la foto.
  return (
    <GestureHandlerRootView style={styles.screen}>
      <View style={styles.body}>
        <ScreenHeader
          title={t("planes.publish.media.blur")}
          plainTitle
          backLabel={t("settings.back")}
          onBack={onBack}
        />
        <NativeText style={styles.lead}>{t("planes.publish.media.blurHow")}</NativeText>
        <GestureDetector gesture={pinch}>
          <View
            testID="blur-frame"
            collapsable={false}
            onLayout={(event: LayoutChangeEvent) => {
              const { width, height } = event.nativeEvent.layout;
              setFrame({ width, height });
            }}
            style={styles.frame}
          >
            <View
              ref={area}
              collapsable={false}
              testID="blur-area"
              accessible
              accessibilityLabel={t("planes.publish.media.blurArea")}
              style={[shown, { left: pan.x, top: pan.y }]}
              onStartShouldSetResponder={() => !preview && !saving}
              onResponderTerminationRequest={() => false}
              onResponderGrant={start}
              onResponderMove={drag}
              onResponderRelease={end}
              // Se lo queda el pellizco: lo empezado no era un trazo.
              onResponderTerminate={() => {
                dropStroke();
                end();
              }}
            >
              {/* Sin eventos propios: las coordenadas del toque son las de este hueco. */}
              <View pointerEvents="none" style={shown}>
                {fit === 0 ? null : (
                  <BlurCanvas
                    uri={source.uri}
                    width={shown.width}
                    height={shown.height}
                    circles={scaleCircles(circles, zoom)}
                    sigma={blurSigma(shown.width, shown.height)}
                  />
                )}
                {preview
                  ? null
                  : scaleCircles(painting, zoom).map((circle, index) => (
                      <View
                        key={index}
                        testID="blur-outline"
                        style={[
                          styles.outline,
                          {
                            left: circle.x - circle.radius,
                            top: circle.y - circle.radius,
                            width: circle.radius * 2,
                            height: circle.radius * 2,
                            borderRadius: circle.radius,
                          },
                        ]}
                      />
                    ))}
              </View>
            </View>
          </View>
        </GestureDetector>
        <View style={styles.sizes}>
          <FilterChip
            icon="zoom-in"
            label={t(zoom > 1 ? "planes.publish.media.zoomOut" : "planes.publish.media.zoomIn")}
            onPress={() => {
              zoomTo(zoom > 1 ? 1 : ZOOMED);
            }}
          />
          {zoom > 1 ? (
            <FilterChip
              label={t("planes.publish.media.move")}
              selected={moving}
              onPress={() => {
                setMoving((value) => !value);
              }}
            />
          ) : null}
        </View>
        <View accessibilityRole="radiogroup" style={styles.sizes}>
          {SIZES.map((size) => (
            <FilterChip
              key={size}
              radio
              label={t(`planes.publish.media.brush.${size}`)}
              selected={brush === size}
              onPress={() => {
                setBrush(size);
              }}
            />
          ))}
        </View>
        <View style={styles.actions}>
          <TextAction
            block
            label={t("planes.publish.media.undo")}
            disabled={strokes.length === 0 || saving}
            onPress={() => {
              setStrokes((all) => all.slice(0, -1));
            }}
          />
          <TextAction
            block
            label={t(
              preview ? "planes.publish.media.keepBlurring" : "planes.publish.media.preview",
            )}
            onPress={() => {
              setPreview((value) => !value);
            }}
          />
        </View>
      </View>
      <View style={styles.footer}>
        {error === null ? null : <FieldError message={error} />}
        <Button
          label={t("planes.publish.media.save")}
          loading={saving}
          disabled={!online || circles.length === 0 || fit === 0}
          disabledReason={circles.length === 0 ? t("planes.publish.media.blurNothing") : undefined}
          onPress={() => void save()}
        />
        <NeedsNetwork />
      </View>
      {dialog}
    </GestureHandlerRootView>
  );
}

type Source = { uri: string; width: number; height: number };

/** La foto en el móvil, con sus medidas; `null` mientras llega. */
function useBlurSource(mediaId: string, url: string) {
  const { session } = useSession();
  const profileId = session?.user.id;
  const [source, setSource] = useState<Source | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (profileId === undefined) return;
    let alive = true;
    let loaded: string | null = null;
    loadBlurSource(profileId, mediaId, url).then(
      (result) => {
        loaded = result.uri;
        if (alive) setSource(result);
        else discardBlurFile(result.uri);
      },
      () => {
        if (alive) setFailed(true);
      },
    );
    return () => {
      alive = false;
      if (loaded !== null) discardBlurFile(loaded);
    };
  }, [profileId, mediaId, url, attempt]);
  const retry = useCallback(() => {
    setFailed(false);
    setAttempt((n) => n + 1);
  }, []);
  return { source, failed, retry };
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  body: { flex: 1, paddingHorizontal: spacing.lg3, paddingTop: spacing.lg3, gap: spacing.md },
  footer: {
    backgroundColor: colors.white,
    borderTopColor: colors.border,
    borderTopWidth: borderWidth.thin,
    paddingTop: spacing.md,
    paddingHorizontal: spacing.lg3,
    paddingBottom: spacing.lg,
    gap: spacing.sm,
  },
  lead: { ...typography.secondary, color: colors.textBody },
  frame: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.md,
    overflow: "hidden",
  },
  outline: { position: "absolute", borderWidth: 2, borderColor: colors.white },
  sizes: { flexDirection: "row", justifyContent: "center", gap: spacing.sm },
  actions: { flexDirection: "row", justifyContent: "space-around" },
});
