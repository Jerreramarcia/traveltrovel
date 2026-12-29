import { borderWidth, Button, colors, radius, ScreenHeader, spacing, typography } from "@app/ui";
import { useRouter } from "expo-router";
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
import { useGoBack } from "../../../navigation/useGoBack";
import { FieldError, TextAction } from "../../../ui";
import { useSession } from "../../identidad";
import {
  BlurCanvas,
  BRUSH_RADIUS,
  type BrushSize,
  blurSigma,
  blurSize,
  type Circle,
  circlesAlong,
  discardBlurFile,
  loadBlurSource,
  photoUri,
  preparePhoto,
  renderBlurred,
  scaleCircles,
} from "../../medios";
import { NeedsNetwork, useIsOnline } from "../../sinconexion";
import { StateScreen } from "../../sistema";
import { uuidv7 } from "../../viajes";
import { planMediaUri } from "../api";
import { FilterChip } from "../parts";
import { itemsOf, withStopItems } from "./album";
import { uploadDraftPhoto } from "./api";
import { isBlurredCopy, isPlanCopy, originalOf, samePhoto } from "./blurredCopies";
import { measureOrigin } from "./measureOrigin";
import { saveErrorKey, useSaveErrorText } from "./parts";
import { type StopContext, WithStopMedia } from "./StopMedia";

const SIZES = ["small", "medium", "large"] as const;
/** Aumento del botón «Ampliar» y tope del pellizco. */
const ZOOMED = 2;
const MAX_ZOOM = 4;

type Point = { x: number; y: number };
const CENTER: Point = { x: 0, y: 0 };
const clamp = (value: number, limit: number) => Math.min(limit, Math.max(-limit, value));

/**
 * La herramienta de difuminar: se toca o se arrastra sobre la foto, con tres tamaños de pincel,
 * deshacer, ampliar (pellizco o botón) y vista previa. Al guardar se sube una foto nueva al plan;
 * la del viaje no cambia. Salir con trazos sin guardar pregunta antes.
 */
export function BlurScreen({
  planId,
  stopId,
  mediaId,
}: {
  planId: string;
  stopId: string;
  mediaId: string;
}) {
  return (
    <WithStopMedia planId={planId} stopId={stopId}>
      {(context) => <Blur context={context} mediaId={mediaId} />}
    </WithStopMedia>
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

function Blur({ context, mediaId }: { context: StopContext; mediaId: string }) {
  const { draft, tools, stop, tripId } = context;
  const { t } = useTranslation();
  const router = useRouter();
  const chooseHref = `/publicar/${draft.planId}/elegir/${stop.id}` as const;
  const goBack = useGoBack(chooseHref);
  const online = useIsOnline();
  const saveErrorText = useSaveErrorText();
  // Del plan: elegida como suya, una difuminada o una que el plan ya publicó (`tripCopies`).
  const fromPlan =
    draft.selection.some(
      (item) => item.source.kind === "plan" && item.source.mediaId === mediaId,
    ) || isPlanCopy(draft, mediaId);
  const url =
    fromPlan || tripId === null
      ? planMediaUri(draft.planId, mediaId, "imagen")
      : photoUri(tripId, mediaId, "image");
  const { source, failed, retry } = useBlurSource(mediaId, url);
  const [frame, setFrame] = useState<{ width: number; height: number } | null>(null);
  // Cada toque o arrastre es un trazo: «Deshacer» quita uno entero.
  const [strokes, setStrokes] = useState<Circle[][]>([]);
  const [brush, setBrush] = useState<BrushSize>("medium");
  const [preview, setPreview] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // La ya subida, por si falla guardar el borrador: reintentar no la sube otra vez.
  const uploaded = useRef<{ strokes: Circle[][]; mediaId: string } | null>(null);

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

  const upload = async (): Promise<string | null> => {
    if (uploaded.current?.strokes === strokes) return uploaded.current.mediaId;
    const blurred = await renderBlurred(source.uri, scaleCircles(circles, 1 / fit));
    const size = blurSize(source.width, source.height);
    let prepared;
    try {
      // El mismo recorrido que las fotos de la fase 5: sin metadatos, con su tope y su miniatura.
      prepared = await preparePhoto({ uri: blurred, width: size.width, height: size.height });
    } catch (failure) {
      discardBlurFile(blurred);
      throw failure;
    }
    // La foto del viaje de la que sale, también al volver a difuminar desde una copia.
    const from = originalOf(draft, mediaId);
    const blurredFrom = fromPlan && from === mediaId ? undefined : from;
    const result = await uploadDraftPhoto(draft.planId, {
      id: uuidv7(),
      stopId: stop.id,
      ...(blurredFrom === undefined ? {} : { blurredFrom }),
      width: prepared.image.width,
      height: prepared.image.height,
      image: prepared.image.uri,
      thumb: prepared.thumb.uri,
    });
    // Ya subidos (o no: al reintentar se vuelven a hacer), no se quedan en el móvil.
    for (const file of [blurred, prepared.image.uri, prepared.thumb.uri]) discardBlurFile(file);
    if (!result.ok) {
      setError(
        t(
          result.code === "TOO_MANY_PHOTOS"
            ? "planes.publish.media.maxPhotos"
            : saveErrorKey(result.status),
        ),
      );
      return null;
    }
    // Ya se sabe, aunque después no se guarde el borrador.
    if (blurredFrom !== undefined) {
      tools.noteBlurredCopy({ mediaId: result.data.mediaId, blurredFrom });
    }
    uploaded.current = { strokes, mediaId: result.data.mediaId };
    return result.data.mediaId;
  };

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      const newId = await upload();
      if (newId === null) return;
      const result = await tools.save((latest) => {
        const items = itemsOf(latest.selection, stop.id);
        // Sustituye a todo lo que hubiera de esta foto: ella misma y sus copias anteriores.
        const same = (item: (typeof items)[number]) =>
          samePhoto(latest, item.source.mediaId, mediaId);
        // En las demás paradas la original (o una copia sin difuminar) sale también: con una copia
        // difuminada solo se publica con permiso. Las difuminadas y las «con permiso» se quedan.
        const others = latest.selection.filter(
          (one) =>
            one.stopId === stop.id ||
            !same(one) ||
            one.people === "permission" ||
            isBlurredCopy(latest, one.source.mediaId),
        );
        const at = items.findIndex(same);
        const item = {
          stopId: stop.id,
          source: { kind: "plan" as const, mediaId: newId },
          position: 0,
          people: "blurred" as const,
        };
        const next = items.filter((one) => !same(one));
        next.splice(at >= 0 ? at : next.length, 0, item);
        return { selection: withStopItems(others, stop.id, next) };
      });
      if (result.ok) {
        allowLeave();
        router.dismissTo(chooseHref);
      } else setError(saveErrorText(draft, result));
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
          onBack={goBack}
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
          {...(circles.length === 0
            ? { disabledReason: t("planes.publish.media.blurNothing") }
            : {})}
          onPress={() => void save()}
        />
        <NeedsNetwork />
      </View>
      {dialog}
    </GestureHandlerRootView>
  );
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
