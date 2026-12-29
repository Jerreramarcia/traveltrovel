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

/**
 * La herramienta de difuminar: se toca o se arrastra sobre la foto, con tres tamaños de pincel,
 * deshacer y vista previa. Al guardar se sube una foto nueva al plan; la del viaje no cambia.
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
  const origin = useRef<{ x: number; y: number } | null>(null);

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
  const shown = { width: source.width * fit, height: source.height * fit };
  const circles = strokes.flat();

  // Con la posición en la página menos la del lienzo: `locationX` depende de qué vista reciba el
  // toque.
  const pagePoint = (event: GestureResponderEvent) => ({
    x: event.nativeEvent.pageX,
    y: event.nativeEvent.pageY,
  });
  const start = (event: GestureResponderEvent) => {
    const page = pagePoint(event);
    setError(null);
    origin.current = null;
    measureOrigin(area.current, (x, y) => {
      origin.current = { x, y };
      const circle = { x: page.x - x, y: page.y - y, radius: BRUSH_RADIUS[brush] };
      setStrokes((all) => [...all, [circle]]);
    });
  };
  const drag = (event: GestureResponderEvent) => {
    const at = origin.current;
    if (at === null) return;
    const page = pagePoint(event);
    const point = { x: page.x - at.x, y: page.y - at.y };
    setStrokes((all) => {
      const stroke = all[all.length - 1];
      const last = stroke?.[stroke.length - 1];
      if (stroke === undefined || last === undefined) return all;
      return [...all.slice(0, -1), [...stroke, ...circlesAlong(last, point)]];
    });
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
      if (result.ok) router.dismissTo(chooseHref);
      else setError(saveErrorText(draft, result));
    } catch {
      setError(t("planes.publish.media.blurFailed"));
    } finally {
      setSaving(false);
    }
  };

  // Sin desplazamiento: un `ScrollView` se quedaría con los arrastres verticales sobre la foto.
  return (
    <View style={styles.screen}>
      <View style={styles.body}>
        <ScreenHeader
          title={t("planes.publish.media.blur")}
          plainTitle
          backLabel={t("settings.back")}
          onBack={goBack}
        />
        <NativeText style={styles.lead}>{t("planes.publish.media.blurHow")}</NativeText>
        <View
          testID="blur-frame"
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
            style={shown}
            onStartShouldSetResponder={() => !preview && !saving}
            onResponderTerminationRequest={() => false}
            onResponderGrant={start}
            onResponderMove={drag}
          >
            {/* Sin eventos propios: las coordenadas del toque son las de este hueco. */}
            <View pointerEvents="none" style={shown}>
              {fit === 0 ? null : (
                <BlurCanvas
                  uri={source.uri}
                  width={shown.width}
                  height={shown.height}
                  circles={circles}
                  sigma={blurSigma(shown.width, shown.height)}
                />
              )}
              {preview
                ? null
                : circles.map((circle, index) => (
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
          disabled={!online || saving || circles.length === 0 || fit === 0}
          onPress={() => void save()}
        />
        <NeedsNetwork />
      </View>
    </View>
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
