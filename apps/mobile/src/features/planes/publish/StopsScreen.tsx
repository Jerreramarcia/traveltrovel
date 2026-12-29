import {
  borderWidth,
  Button,
  colors,
  controlHeight,
  coverGradientFor,
  coverGradientPoints,
  hitSlopTo44,
  Icon,
  iconSize,
  radius,
  ScreenHeader,
  spacing,
  typography,
} from "@app/ui";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import { type ComponentProps, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text as NativeText, View } from "react-native";
import DraggableFlatList from "react-native-draggable-flatlist";
import { useGoBack } from "../../../navigation/useGoBack";
import { FieldError, TextAction } from "../../../ui";
import { NeedsNetwork, useIsOnline } from "../../sinconexion";
import { FilterChip } from "../parts";
import { Confirm } from "./Confirm";
import type { Draft, DraftDay, DraftStop } from "./api";
import { useDraftAutosave } from "./autosave";
import { type Missing, missingFor } from "./missing";
import {
  type DraftTools,
  MissingBar,
  saveErrorKey,
  SaveStatus,
  StepProgress,
  WithDraft,
} from "./parts";
import { StopEditor } from "./StopEditor";

const AUTO_TITLE = /^Día \d+$/;
const MAX_JUMPS = 3;
const JUMP_WAIT = 100;
const PRICES = ["gratis", "€", "€€", "€€€"] as const;
type Price = (typeof PRICES)[number];

/** Un día que se queda sin paradas sobra (no se pueden añadir): se quita y se renumera. */
export const withoutEmptyDays = (days: DraftDay[]): DraftDay[] =>
  days
    .filter((day) => day.stops.length > 0)
    .map((day, index) => ({
      ...day,
      day: index + 1,
      title: AUTO_TITLE.test(day.title) ? `Día ${String(index + 1)}` : day.title,
    }));

/**
 * «Publicar 3» (boceto PublicarFalta): las paradas por día, para ordenarlas, quitarlas, ponerles
 * precio y escribir lo que se publica de cada una. No se añaden paradas: salen del viaje («Volver a cargar desde el
 * viaje»). Cada parada lleva a su álbum de fotos y vídeo.
 */
export function StopsScreen({ planId }: { planId: string }) {
  return (
    <WithDraft planId={planId}>{(draft, tools) => <Stops draft={draft} tools={tools} />}</WithDraft>
  );
}

function Stops({ draft, tools }: { draft: Draft; tools: DraftTools }) {
  const { t } = useTranslation();
  const router = useRouter();
  const goBack = useGoBack(`/publicar/${draft.planId}/detalles`);
  const online = useIsOnline();
  const [itinerary, setItinerary] = useState(draft.itinerary);
  const [dayNumber, setDayNumber] = useState(1);
  const [editing, setEditing] = useState<string | null>(null);
  const [confirmingReload, setConfirmingReload] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // La parada donde se acaba de elegir precio: ahí se ofrece ponerlo en todas.
  const [priced, setPriced] = useState<string | null>(null);
  // La parada a la que lleva «Te falta».
  const [goingTo, setGoingTo] = useState<string | null>(null);
  const list =
    useRef<
      ComponentProps<typeof DraggableFlatList<DraftStop>>["ref"] extends
        React.Ref<infer List> | undefined
        ? List
        : never
    >(null);

  const current = { ...draft, itinerary };
  const autosave = useDraftAutosave(draft.planId, current);
  const lacking = missingFor(3, current);

  const day = itinerary.find((one) => one.day === dayNumber) ?? itinerary[0];
  const all = itinerary.flatMap((one) => one.stops);
  const tips = all.filter((stop) => stop.tip !== null).length;
  const edited = all.find((stop) => stop.id === editing);

  const setStops = (change: (stops: DraftStop[]) => DraftStop[]) => {
    setItinerary((current) =>
      withoutEmptyDays(current.map((one) => ({ ...one, stops: change(one.stops) }))),
    );
  };

  const move = (from: number, to: number) => {
    if (day === undefined || from === to || to < 0 || to >= day.stops.length) return;
    const stops = [...day.stops];
    stops.splice(to, 0, ...stops.splice(from, 1));
    setItinerary((current) =>
      current.map((one) => (one.day === day.day ? { ...one, stops } : one)),
    );
  };

  const withPrice = day?.stops.find((stop) => stop.priceLevel !== null);
  const applyFrom = day?.stops.find((stop) => stop.id === priced) ?? withPrice;

  const priceAll = (price: Price) => {
    setStops((stops) => stops.map((stop) => ({ ...stop, priceLevel: price })));
  };

  const goTo = (target: Missing["target"]) => {
    if (!("stopId" in target)) return;
    const found = itinerary.find((one) => one.stops.some((stop) => stop.id === target.stopId));
    if (found === undefined) return;
    setDayNumber(found.day);
    setGoingTo(target.stopId);
    // La hora solo se pone en el editor.
    if (found.stops.find((stop) => stop.id === target.stopId)?.time === null) {
      setEditing(target.stopId);
    }
  };

  // Reintentos del salto a una fila que la lista aún no ha medido.
  const retries = useRef(0);
  const retry = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (retry.current !== null) clearTimeout(retry.current);
    },
    [],
  );
  // Se acerca a ojo, para que la lista pinte y mida hasta allí, y vuelve a saltar.
  const onScrollFailed = ({
    index,
    averageItemLength,
  }: {
    index: number;
    averageItemLength: number;
  }) => {
    list.current?.scrollToOffset({ offset: averageItemLength * index, animated: true });
    if (retries.current >= MAX_JUMPS) return;
    retries.current += 1;
    if (retry.current !== null) clearTimeout(retry.current);
    retry.current = setTimeout(() => {
      list.current?.scrollToIndex({ index, animated: true });
    }, JUMP_WAIT);
  };

  useEffect(() => {
    const index = day?.stops.findIndex((stop) => stop.id === goingTo) ?? -1;
    if (index < 0) return;
    retries.current = 0;
    list.current?.scrollToIndex({ index, animated: true });
    setGoingTo(null);
  }, [day, goingTo]);

  const next = async () => {
    setSending(true);
    setError(null);
    const result = await tools.save({ step: 4, itinerary });
    setSending(false);
    if (result.ok) router.push(`/publicar/${draft.planId}/revisar`);
    else setError(t(saveErrorKey(result.status)));
  };

  // Primero se guarda lo escrito: el servidor conserva los textos de las paradas que siguen.
  const reload = async () => {
    setConfirmingReload(false);
    setSending(true);
    setError(null);
    // Lo que venga del viaje manda: que no lo pise un autoguardado pendiente.
    autosave.hold();
    let result = await tools.save({ step: 3, itinerary });
    if (result.ok) result = await tools.reload();
    setSending(false);
    if (!result.ok) {
      setError(t(saveErrorKey(result.status)));
      return;
    }
    setItinerary(result.data.itinerary);
  };

  /** Al álbum de una parada, con lo escrito ya guardado. */
  const openAlbum = async (stopId: string) => {
    setSending(true);
    setError(null);
    const result = await tools.save({ itinerary });
    setSending(false);
    if (result.ok) router.push(`/publicar/${draft.planId}/parada/${stopId}`);
    else setError(t(saveErrorKey(result.status)));
  };

  /** Lo que le falta a una parada para poder enviarse, una línea por aviso. */
  const problemsOf = (stop: DraftStop): string[] =>
    [
      stop.name === "" ? t("planes.publish.stops.noName") : null,
      stop.lat === null || stop.lng === null ? t("planes.publish.stops.noLocation") : null,
      stop.time === null ? t("planes.publish.stops.missingTimeLine") : null,
      stop.priceLevel === null ? t("planes.publish.stops.choosePrice") : null,
    ].filter((line) => line !== null);

  return (
    <View style={styles.screen}>
      <View style={styles.top}>
        <ScreenHeader
          title={t("planes.publish.stops.step")}
          plainTitle
          backLabel={t("settings.back")}
          onBack={goBack}
        />
        <StepProgress step={3} />
        <SaveStatus autosave={autosave} />
        <NativeText accessibilityRole="header" style={styles.title}>
          {t("planes.publish.stops.title")}
        </NativeText>
        <NativeText style={styles.lead}>{t("planes.publish.stops.subtitle")}</NativeText>
        <View style={styles.progress}>
          <View style={styles.progressHead}>
            <NativeText style={styles.progressLabel}>
              {t("planes.publish.stops.tipsAdded")}
            </NativeText>
            <NativeText style={styles.progressCount}>
              {t("planes.publish.stops.of", { done: tips, total: all.length })}
            </NativeText>
          </View>
          <View style={styles.track}>
            <View
              style={[
                styles.fill,
                {
                  width:
                    `${String(all.length === 0 ? 0 : Math.round((tips / all.length) * 100))}%` as `${number}%`,
                },
              ]}
            />
          </View>
        </View>
        <View style={styles.days}>
          {itinerary.map((one) => (
            <FilterChip
              key={one.day}
              label={t("planes.publish.stops.day", { day: one.day })}
              selected={one.day === day?.day}
              onPress={() => {
                setDayNumber(one.day);
              }}
            />
          ))}
        </View>
      </View>
      <DraggableFlatList
        ref={list}
        onScrollToIndexFailed={onScrollFailed}
        containerStyle={styles.list}
        contentContainerStyle={styles.listContent}
        data={day?.stops ?? []}
        keyExtractor={(stop) => stop.id}
        onDragEnd={({ from, to }) => {
          move(from, to);
        }}
        renderItem={({ item, drag, getIndex }) => {
          const problems = problemsOf(item);
          return (
            <View style={[styles.card, problems.length > 0 && styles.cardWarning]}>
              <View style={styles.row}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t("planes.publish.stops.reorder", { name: item.name })}
                  onPressIn={drag}
                  accessibilityActions={[
                    { name: "moveUp", label: t("viajes.itinerary.moveUp") },
                    { name: "moveDown", label: t("viajes.itinerary.moveDown") },
                  ]}
                  onAccessibilityAction={(event) => {
                    const index = getIndex() ?? 0;
                    if (event.nativeEvent.actionName === "moveUp") move(index, index - 1);
                    if (event.nativeEvent.actionName === "moveDown") move(index, index + 1);
                  }}
                  hitSlop={{ left: hitSlopTo44(HANDLE), right: hitSlopTo44(HANDLE) }}
                  style={styles.handle}
                >
                  <Icon name="grip" size={iconSize.text} color={colors.textSecondary} />
                </Pressable>
                <LinearGradient
                  colors={coverGradientFor(item.id)}
                  start={coverGradientPoints.start}
                  end={coverGradientPoints.end}
                  style={styles.thumb}
                />
                <View style={styles.texts}>
                  {item.time === null ? null : (
                    <NativeText style={styles.time}>{item.time}</NativeText>
                  )}
                  <NativeText style={styles.name}>{item.name}</NativeText>
                  {item.tip === null ? (
                    <NativeText style={styles.noTip}>
                      {t("planes.publish.stops.tipMissing")}
                    </NativeText>
                  ) : (
                    <View style={styles.tipDone}>
                      <Icon name="check" size={iconSize.action} color={colors.accent} />
                      <NativeText style={styles.tip}>
                        {t("planes.publish.stops.tipDone")}
                      </NativeText>
                    </View>
                  )}
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t("planes.publish.stops.editStop", { name: item.name })}
                  onPress={() => {
                    setEditing(item.id);
                  }}
                  hitSlop={hitSlopTo44(controlHeight.compact)}
                  style={styles.edit}
                >
                  <NativeText style={styles.editLabel}>{t("planes.publish.stops.edit")}</NativeText>
                </Pressable>
              </View>
              {problems.map((line) => (
                <NativeText key={line} style={styles.warning}>
                  {line}
                </NativeText>
              ))}
              <View
                accessibilityRole="radiogroup"
                accessibilityLabel={t("planes.publish.stops.priceOf", { name: item.name })}
                style={styles.prices}
              >
                {PRICES.map((price) => {
                  const selected = item.priceLevel === price;
                  return (
                    <Pressable
                      key={price}
                      accessibilityRole="radio"
                      accessibilityLabel={t(`planes.plan.prices.${price}`)}
                      accessibilityState={{ selected, checked: selected }}
                      onPress={() => {
                        setPriced(item.id);
                        setStops((stops) =>
                          stops.map((stop) =>
                            stop.id === item.id ? { ...stop, priceLevel: price } : stop,
                          ),
                        );
                      }}
                      style={[styles.price, selected && styles.priceSelected]}
                    >
                      <NativeText
                        style={[styles.priceLabel, selected && styles.priceLabelSelected]}
                      >
                        {t(`planes.plan.prices.${price}`)}
                      </NativeText>
                    </Pressable>
                  );
                })}
              </View>
              <View style={styles.links}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t("planes.publish.media.stopPhotosOf", { name: item.name })}
                  accessibilityState={{ disabled: !online || sending }}
                  disabled={!online || sending}
                  onPress={() => void openAlbum(item.id)}
                  style={styles.photos}
                >
                  <Icon name="image" size={iconSize.action} color={colors.accent} />
                  <NativeText style={styles.photosLabel}>
                    {t("planes.publish.media.stopPhotos", {
                      total: draft.selection.filter((one) => one.stopId === item.id).length,
                    })}
                  </NativeText>
                </Pressable>
                {item.id !== applyFrom?.id || !item.priceLevel ? null : (
                  <TextAction
                    block
                    size="small"
                    label={t("planes.publish.stops.applyAll", {
                      price: t(`planes.plan.prices.${item.priceLevel}`),
                    })}
                    onPress={() => {
                      if (item.priceLevel) priceAll(item.priceLevel);
                    }}
                  />
                )}
              </View>
            </View>
          );
        }}
        ListFooterComponent={
          <View style={styles.listFooter}>
            {all.length === 0 ? (
              <NativeText style={styles.lead}>{t("planes.publish.stops.empty")}</NativeText>
            ) : null}
            {confirmingReload ? (
              <Confirm
                title={t("planes.publish.stops.reloadTitle")}
                body={t("planes.publish.stops.reloadBody")}
                confirm={t("planes.publish.stops.reloadConfirm")}
                disabled={!online || sending}
                onConfirm={() => void reload()}
                onCancel={() => {
                  setConfirmingReload(false);
                }}
              />
            ) : (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("planes.publish.stops.reload")}
                accessibilityState={{ disabled: !online || sending }}
                disabled={!online || sending}
                onPress={() => {
                  setConfirmingReload(true);
                }}
                style={styles.reload}
              >
                <NativeText style={styles.reloadLabel}>
                  {t("planes.publish.stops.reload")}
                </NativeText>
              </Pressable>
            )}
          </View>
        }
      />
      <View style={styles.footer}>
        {error === null ? null : <FieldError message={error} />}
        <MissingBar missing={lacking} onGo={goTo} />
        <Button
          label={t("planes.publish.continue")}
          disabled={!online || sending || lacking.length > 0}
          onPress={() => void next()}
        />
        <NeedsNetwork />
      </View>
      {edited === undefined ? null : (
        <StopEditor
          stop={edited}
          onClose={() => {
            setEditing(null);
          }}
          onRemove={() => {
            setEditing(null);
            setStops((stops) => stops.filter((stop) => stop.id !== edited.id));
          }}
          onSave={(saved) => {
            setEditing(null);
            setStops((stops) => stops.map((stop) => (stop.id === saved.id ? saved : stop)));
          }}
        />
      )}
    </View>
  );
}

// Miniatura de la parada (48 en el boceto) y ancho del asa.
const THUMB = 48;
const HANDLE = 28;
const BAR = 8;

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  top: { paddingHorizontal: spacing.lg3, paddingTop: spacing.lg3 },
  title: { ...typography.largeTitle, color: colors.text, marginBottom: spacing.xs2 },
  lead: { ...typography.secondary, color: colors.textBody, marginBottom: spacing.md },
  progress: {
    backgroundColor: colors.white,
    borderRadius: radius.sm,
    paddingVertical: spacing.sm2,
    paddingHorizontal: spacing.md,
    marginBottom: spacing.md,
    gap: spacing.xs2,
  },
  progressHead: { flexDirection: "row", justifyContent: "space-between" },
  progressLabel: { ...typography.labelSmall, color: colors.text },
  progressCount: { ...typography.caption, color: colors.textSecondary },
  track: { height: BAR, borderRadius: BAR / 2, backgroundColor: colors.neutralLight },
  fill: { height: BAR, borderRadius: BAR / 2, backgroundColor: colors.accent },
  days: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  list: { flex: 1 },
  listContent: { paddingHorizontal: spacing.lg3, paddingVertical: spacing.md },
  card: {
    gap: spacing.sm,
    backgroundColor: colors.white,
    borderRadius: radius.sm,
    borderWidth: borderWidth.strong,
    borderColor: colors.white,
    padding: spacing.sm,
    marginBottom: spacing.sm,
  },
  cardWarning: { borderColor: colors.warning },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  warning: { ...typography.captionTinyStrong, color: colors.warning },
  prices: { flexDirection: "row", gap: spacing.xs2 },
  price: {
    flex: 1,
    minHeight: controlHeight.min,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.pill,
    borderWidth: borderWidth.thin,
    borderColor: colors.borderInput,
  },
  priceSelected: { backgroundColor: colors.text, borderColor: colors.text },
  priceLabel: { ...typography.labelSmall, color: colors.text },
  priceLabelSelected: { color: colors.white },
  links: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  tipDone: { flexDirection: "row", alignItems: "center", gap: spacing.xs },
  handle: {
    width: HANDLE,
    minHeight: controlHeight.min,
    alignItems: "center",
    justifyContent: "center",
  },
  thumb: { width: THUMB, height: THUMB, borderRadius: radius.input - 2 },
  texts: { flex: 1, minWidth: 0 },
  time: { ...typography.captionTinyStrong, color: colors.accent },
  name: { ...typography.rowTitle, color: colors.text },
  tip: { ...typography.captionTinyStrong, color: colors.accent },
  noTip: { ...typography.captionTinyStrong, color: colors.textSecondary },
  photos: {
    minHeight: controlHeight.min,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
  },
  photosLabel: { ...typography.labelSmall, color: colors.accent },
  edit: {
    minHeight: controlHeight.compact,
    justifyContent: "center",
    paddingHorizontal: spacing.md,
    borderRadius: radius.chip,
    borderWidth: borderWidth.strong,
    borderColor: colors.text,
  },
  editLabel: { ...typography.labelSmall, color: colors.text },
  listFooter: { gap: spacing.sm, marginTop: spacing.xxs },
  reload: {
    minHeight: controlHeight.min,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.sm,
    borderWidth: borderWidth.strong,
    borderStyle: "dashed",
    borderColor: colors.borderInput,
  },
  reloadLabel: { ...typography.label, color: colors.textBody },
  footer: {
    backgroundColor: colors.white,
    borderTopColor: colors.border,
    borderTopWidth: borderWidth.thin,
    paddingTop: spacing.md,
    paddingHorizontal: spacing.lg3,
    paddingBottom: spacing.lg,
    gap: spacing.sm,
  },
});
