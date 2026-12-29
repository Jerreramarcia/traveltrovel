import {
  borderWidth,
  Button,
  colors,
  hitSlopTo44,
  Icon,
  iconSize,
  radius,
  spacing,
  typography,
} from "@app/ui";
import { useRouter } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, ScrollView, StyleSheet, Text as NativeText, View } from "react-native";
import { useGoBack } from "../../../navigation/useGoBack";
import { AuthScreen, FieldError } from "../../../ui";
import { MediaTile } from "../../medios";
import { NeedsNetwork, useIsOnline } from "../../sinconexion";
import { FilterChip } from "../parts";
import { copiesOf, isBlurredCopy, originalOf, publishedCopyOf } from "./blurredCopies";
import { type Item, STOP_MAX_PHOTOS, STOP_MAX_VIDEOS, tripItem } from "./album";
import { SaveStatus, useSaveErrorText } from "./parts";
import { type StopContext, WithStopMedia } from "./StopMedia";
import { useStopSelection } from "./useStopSelection";

type Filter = "all" | "chosen" | "unchosen" | "people";

/**
 * «Elige qué se publica» (boceto ElegirFotosPublicar): las fotos y vídeos del viaje en esta parada
 * (y las ya difuminadas), para marcar cuáles salen. Las que tienen personas se marcan con su botón.
 */
export function ChooseMediaScreen({ planId, stopId }: { planId: string; stopId: string }) {
  return (
    <WithStopMedia planId={planId} stopId={stopId}>
      {(context) => <Choose context={context} />}
    </WithStopMedia>
  );
}

function Choose({ context }: { context: StopContext }) {
  const { draft, tools, stop, candidates, media } = context;
  const { t } = useTranslation();
  const router = useRouter();
  const albumHref = `/publicar/${draft.planId}/parada/${stop.id}` as const;
  const goBack = useGoBack(albumHref);
  const online = useIsOnline();
  const saveErrorText = useSaveErrorText();
  const { items, setItems, persist, autosave } = useStopSelection(draft, tools, stop.id);
  // Marcadas sin decidir que ya no están en la parada: siguen a la vista para volver a por ellas.
  const [unpicked, setUnpicked] = useState<Item["source"][]>([]);
  const [filter, setFilter] = useState<Filter>("all");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Las del viaje en la parada (las que el plan ya publicó, como la copia del plan: no hace falta
  // el viaje para volver a publicarlas) y, después, lo elegido que no está entre ellas
  // (difuminadas, las que ya publicó el plan sin el viaje, o fotos que se cambiaron de parada).
  const fromTrip = candidates.map((one) => {
    const copy = publishedCopyOf(draft, one.id);
    return copy === undefined
      ? { kind: "trip" as const, mediaId: one.id }
      : { kind: "plan" as const, mediaId: copy };
  });
  const known = new Set(fromTrip.map((one) => one.mediaId));
  const extra = items.filter((item) => !known.has(item.source.mediaId)).map((item) => item.source);
  const all: Item["source"][] = [
    ...fromTrip,
    ...extra,
    ...unpicked.filter((one) => extra.every((other) => other.mediaId !== one.mediaId)),
  ];
  // La original (o una copia sin difuminar) de una foto que ya tiene copia difuminada.
  const isBlurred = (source: Item["source"]) =>
    !isBlurredCopy(draft, source.mediaId) &&
    copiesOf(draft, originalOf(draft, source.mediaId)).length > 0;
  const itemOf = (source: Item["source"]) =>
    items.find((item) => item.source.mediaId === source.mediaId);
  const withPeople = items.filter((item) => item.people !== "none");
  const asIs = items.filter((item) => item.people === "permission");
  const videos = items.filter((item) => media(item.source).kind === "video").length;
  const photos = items.length - videos;

  const shown = all
    .map((source, index) => ({ source, number: index + 1, item: itemOf(source) }))
    .filter(({ item }) =>
      filter === "all"
        ? true
        : filter === "chosen"
          ? item !== undefined
          : filter === "unchosen"
            ? item === undefined
            : item !== undefined && item.people !== "none",
    );

  /** Si no cabe uno más como `source`, lo dice. */
  const full = (source: Item["source"]) => {
    const video = media(source).kind === "video";
    if (video ? videos < STOP_MAX_VIDEOS : photos < STOP_MAX_PHOTOS) return false;
    setError(t(video ? "planes.publish.media.maxVideos" : "planes.publish.media.maxPhotos"));
    return true;
  };

  const without = (source: Item["source"]) =>
    items.filter((item) => item.source.mediaId !== source.mediaId);

  const toggle = (source: Item["source"]) => {
    setError(null);
    if (itemOf(source) !== undefined) {
      setItems(without(source));
      return;
    }
    // La original de una difuminada no se elige sin más: se vuelve a preguntar por sus personas.
    if (isBlurred(source)) {
      people(source);
      return;
    }
    if (!full(source)) setItems([...items, { ...tripItem(stop.id, source.mediaId), source }]);
  };

  const then = async (next: Item[], go: () => void) => {
    setError(null);
    setSending(true);
    const failure = await persist(next);
    setSending(false);
    if (failure === null) go();
    else setError(saveErrorText(draft, failure));
  };

  /**
   * A la pantalla de personas. Aquí nunca se elige nada: entra en la selección cuando se guarda qué
   * hacer. La que ya estaba elegida sin decidir sale hasta entonces.
   */
  const people = (source: Item["source"]) => {
    const item = itemOf(source);
    // Cambiar una copia elegida por su original no ocupa sitio.
    const copies = copiesOf(draft, originalOf(draft, source.mediaId));
    const replaces = items.some((one) => copies.includes(one.source.mediaId));
    if (item === undefined && !replaces && full(source)) return;
    const next = item?.people === "none" ? without(source) : items;
    if (next !== items && !known.has(source.mediaId)) setUnpicked([...unpicked, source]);
    setItems(next);
    void then(next, () => {
      router.push(`/publicar/${draft.planId}/personas/${source.mediaId}?parada=${stop.id}`);
    });
  };

  const [first] = asIs;
  const count =
    videos === 0
      ? t("planes.publish.media.publish", { count: photos })
      : t("planes.publish.media.publishWithVideo", { count: photos });

  return (
    <AuthScreen
      label={stop.name}
      title={t("planes.publish.media.chooseTitle")}
      titleSize="largeTitle"
      subtitle={t("planes.publish.media.chooseSubtitle")}
      onBack={goBack}
      gap={spacing.md}
      notice={<SaveStatus autosave={autosave} />}
      footer={
        <>
          {error === null ? null : <FieldError message={error} />}
          <Button
            label={count}
            disabled={!online || sending}
            onPress={() =>
              void then(items, () => {
                router.dismissTo(albumHref);
              })
            }
          />
          <NeedsNetwork />
        </>
      }
    >
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.filters}
      >
        {(
          [
            ["all", t("planes.publish.media.filters.all")],
            ["chosen", t("planes.publish.media.filters.chosen", { total: items.length })],
            ["unchosen", t("planes.publish.media.filters.unchosen")],
            ["people", t("planes.publish.media.filters.people", { total: withPeople.length })],
          ] as const
        ).map(([value, label]) => (
          <FilterChip
            key={value}
            label={label}
            selected={filter === value}
            onPress={() => {
              setFilter(value);
            }}
          />
        ))}
      </ScrollView>
      {first === undefined ? null : (
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            people(first.source);
          }}
          style={styles.warning}
        >
          <Icon name="alert-triangle" size={iconSize.row} color={colors.warning} />
          <NativeText style={styles.warningText}>
            <NativeText style={styles.strong}>
              {t("planes.publish.media.peopleWarning", { count: asIs.length })}
            </NativeText>{" "}
            {t("planes.publish.media.peopleWarningBody")}
          </NativeText>
          <NativeText style={[styles.warningText, styles.review, styles.strong]}>
            {t("planes.publish.media.review")}
          </NativeText>
        </Pressable>
      )}
      {all.length === 0 ? (
        <NativeText style={styles.note}>{t("planes.publish.media.empty")}</NativeText>
      ) : null}
      <View style={styles.grid}>
        {shown.map(({ source, number, item }) => {
          const view = media(source);
          const video = view.kind === "video";
          const name = t(video ? "planes.publish.media.video" : "planes.publish.media.photo", {
            number,
          });
          const marked = item !== undefined && item.people !== "none";
          const blurred = item === undefined && isBlurred(source);
          return (
            <View key={source.mediaId} style={styles.cell}>
              <View>
                <Pressable
                  accessibilityRole="checkbox"
                  accessibilityLabel={name}
                  accessibilityState={{ checked: item !== undefined }}
                  disabled={sending}
                  onPress={() => {
                    toggle(source);
                  }}
                  style={styles.square}
                >
                  <View pointerEvents="none" style={StyleSheet.absoluteFill}>
                    <MediaTile item={view} onPress={() => undefined} style={styles.fill} />
                  </View>
                  {item === undefined ? null : <View style={styles.ring} />}
                  <View style={[styles.check, item === undefined && styles.unchecked]}>
                    {item === undefined ? null : (
                      <Icon name="check" size={iconSize.action} color={colors.white} />
                    )}
                  </View>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t(
                    video ? "planes.publish.media.markVideo" : "planes.publish.media.markPhoto",
                    { number },
                  )}
                  accessibilityState={{ selected: marked }}
                  disabled={!online || sending}
                  hitSlop={hitSlopTo44(BADGE)}
                  onPress={() => {
                    people(source);
                  }}
                  style={[
                    styles.people,
                    video ? styles.peopleVideo : styles.peoplePhoto,
                    marked && styles.marked,
                  ]}
                >
                  <Icon
                    name="users"
                    size={iconSize.action}
                    color={marked ? colors.warning : colors.text}
                  />
                  {marked ? (
                    <NativeText style={styles.peopleText}>
                      {t("planes.publish.media.people")}
                    </NativeText>
                  ) : null}
                </Pressable>
                {blurred ? (
                  <View pointerEvents="none" style={styles.blurred}>
                    <NativeText style={styles.peopleText}>
                      {t("planes.publish.media.alreadyBlurred")}
                    </NativeText>
                  </View>
                ) : null}
              </View>
            </View>
          );
        })}
      </View>
      <View style={styles.privacy}>
        <Icon name="shield" size={iconSize.text} color={colors.textSecondary} />
        <NativeText style={[styles.note, styles.privacyText]}>
          {t("planes.publish.media.privacy")}
        </NativeText>
      </View>
    </AuthScreen>
  );
}

const CHECK = 24;
const BADGE = 26;
const GAP = spacing.xs;

const styles = StyleSheet.create({
  filters: { gap: spacing.sm },
  warning: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm2,
    backgroundColor: colors.warningLight,
    borderRadius: radius.sm,
    paddingVertical: spacing.sm2,
    paddingHorizontal: spacing.md,
  },
  warningText: { ...typography.caption, color: colors.warning, flexShrink: 1 },
  review: { flexShrink: 0 },
  strong: { fontWeight: "700" },
  grid: { flexDirection: "row", flexWrap: "wrap", margin: -GAP / 2 },
  cell: { width: "33.333%", padding: GAP / 2 },
  square: { aspectRatio: 1, borderRadius: radius.input - 2, overflow: "hidden" },
  fill: { flex: 1 },
  ring: {
    ...StyleSheet.absoluteFill,
    borderWidth: 3,
    borderColor: colors.accent,
    borderRadius: radius.input - 2,
  },
  check: {
    position: "absolute",
    right: spacing.xs2,
    top: spacing.xs2,
    width: CHECK,
    height: CHECK,
    borderRadius: CHECK / 2,
    backgroundColor: colors.accent,
    alignItems: "center",
    justifyContent: "center",
  },
  unchecked: {
    backgroundColor: "rgba(255,255,255,0.35)",
    borderWidth: borderWidth.strong + 0.5,
    borderColor: colors.white,
  },
  people: {
    position: "absolute",
    bottom: spacing.xs2,
    minHeight: BADGE,
    minWidth: BADGE,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.xs,
    borderRadius: BADGE / 2,
    backgroundColor: colors.white,
  },
  // Abajo a la izquierda va la duración del vídeo.
  peoplePhoto: { left: spacing.xs2 },
  peopleVideo: { right: spacing.xs2 },
  marked: { backgroundColor: colors.warningLight, paddingHorizontal: spacing.sm },
  blurred: {
    position: "absolute",
    left: spacing.xs2,
    top: spacing.xs2,
    backgroundColor: colors.warningLight,
    borderRadius: radius.chip / 2,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xxs,
  },
  peopleText: { ...typography.captionTinyStrong, color: colors.warning },
  privacy: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  privacyText: { flexShrink: 1 },
  note: { ...typography.caption, color: colors.textSecondary },
});
