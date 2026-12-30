import {
  borderWidth,
  colors,
  coverGradientFor,
  coverGradientPoints,
  radius,
  spacing,
  typography,
} from "@app/ui";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Modal, Pressable, StyleSheet, Text as NativeText, View } from "react-native";
import { useSession } from "../../identidad";
import { MediaTile, PrivateTag, type StopMedia } from "../../medios";
import type { Trip } from "../../viajes";
import { countMedia, orderedMedia, planPriceLevel } from "../planMedia";
import { PlanScreen } from "../PlanScreen";
import type { Draft } from "./api";
import { draftToPlanView, type PlanView, viewMedia } from "./draftPreview";
import { originalOf } from "./blurredCopies";
import { draftMedia } from "./StopMedia";
import { privateIdsOf } from "./unanswered";

// Medidas del boceto Publicar4Previa: portada de 96, tira de 52, cuatro fotos y dos paradas.
const COVER = 96;
const THUMB = 52;
const THUMBS = 4;
const STOPS = 2;

/** La vista previa del paso 4: el resumen de la ficha y, al tocarlo, la ficha entera. */
export function PreviewStep({
  draft,
  trip,
  stops,
}: {
  draft: Draft;
  trip: Trip | null;
  stops: StopMedia[];
}) {
  const { session } = useSession();
  const headers = { Authorization: `Bearer ${session?.accessToken ?? ""}` };
  // Sin el viaje, sus fotos no se pueden publicar: solo se enseña lo que ya es del plan.
  const shown =
    trip === null
      ? { ...draft, selection: draft.selection.filter((item) => item.source.kind === "plan") }
      : draft;
  const view = draftToPlanView(
    shown,
    draftMedia(draft.planId, draft, trip?.id ?? null, stops, headers),
    trip,
  );
  const secret = privateIdsOf(stops);
  const [open, setOpen] = useState(false);
  const close = () => {
    setOpen(false);
  };
  return (
    <>
      <Card
        view={view}
        secret={(mediaId) => secret.has(originalOf(draft, mediaId))}
        onPress={() => {
          setOpen(true);
        }}
      />
      {open ? (
        <Modal visible animationType="slide" onRequestClose={close}>
          <PlanScreen mode="preview" plan={view} onClose={close} />
        </Modal>
      ) : null}
    </>
  );
}

function Card({
  view,
  secret,
  onPress,
}: {
  view: PlanView;
  /** Si es de un recuerdo «Solo tú»: lleva su candado. */
  secret: (mediaId: string) => boolean;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  const media = orderedMedia(view).map((item) => item.media);
  const cover = view.cover === null ? null : viewMedia(view, view.cover, "full").source;
  const { photos, videos } = countMedia(media);
  const stops = view.itinerary.flatMap((day) => day.stops).slice(0, STOPS);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t("planes.publish.review.openPreview")}
      onPress={onPress}
      style={styles.card}
    >
      <View style={styles.cover}>
        <LinearGradient
          colors={coverGradientFor(view.id)}
          start={coverGradientPoints.start}
          end={coverGradientPoints.end}
          style={StyleSheet.absoluteFill}
        />
        {cover === null ? null : (
          <Image source={cover} contentFit="cover" style={StyleSheet.absoluteFill} />
        )}
        <NativeText style={styles.full}>{t("planes.publish.review.full")}</NativeText>
      </View>
      <View style={styles.body}>
        <View style={styles.titleRow}>
          <NativeText style={styles.title}>{view.title}</NativeText>
          <NativeText style={styles.free}>{t("planes.plan.prices.gratis")}</NativeText>
        </View>
        <NativeText style={styles.by}>
          {t("planes.publish.review.by", { name: view.author.name })}
        </NativeText>
        <View style={styles.stats}>
          <Stat
            value={t("planes.plan.days", { count: view.days })}
            label={t("planes.plan.stops", { count: view.stops })}
          />
          <Stat
            value={t(`planes.plan.prices.${planPriceLevel(view)}`)}
            label={t("planes.publish.review.priceLabel")}
          />
          <Stat value={String(photos + videos)} label={t("planes.publish.review.mediaLabel")} />
        </View>
        {view.summary === "" ? null : (
          <NativeText numberOfLines={2} style={styles.summary}>
            {view.summary}
          </NativeText>
        )}
        {media.length === 0 ? null : (
          <View style={styles.thumbs} pointerEvents="none">
            {media.slice(0, THUMBS).map((one) => (
              <View key={one.id} style={styles.thumb}>
                <MediaTile item={viewMedia(view, one, "thumb")} style={styles.thumbImage} />
                {secret(one.id) ? <PrivateTag /> : null}
              </View>
            ))}
          </View>
        )}
        {stops.map((stop) => (
          <View key={stop.id} style={styles.stop}>
            <NativeText style={styles.time}>{stop.time}</NativeText>
            <NativeText style={styles.name}>{stop.name}</NativeText>
            {view.unpriced?.includes(stop.id) ? null : (
              <NativeText style={styles.price}>
                {t(`planes.plan.prices.${stop.priceLevel}`)}
              </NativeText>
            )}
          </View>
        ))}
      </View>
    </Pressable>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <View style={styles.stat}>
      <NativeText style={styles.statValue}>{value}</NativeText>
      <NativeText style={styles.statLabel}>{label}</NativeText>
    </View>
  );
}

const styles = StyleSheet.create({
  stat: {
    flex: 1,
    backgroundColor: colors.background,
    borderRadius: radius.input,
    paddingVertical: spacing.xs2,
    paddingHorizontal: spacing.sm2,
  },
  statValue: { ...typography.bodyStrong, color: colors.text },
  statLabel: { ...typography.captionSmall, color: colors.textSecondary },
  card: {
    backgroundColor: colors.white,
    borderWidth: borderWidth.thin,
    borderColor: colors.border,
    borderRadius: radius.lg,
    overflow: "hidden",
  },
  cover: { height: COVER },
  full: {
    ...typography.captionStrong,
    position: "absolute",
    top: spacing.sm2,
    right: spacing.sm2,
    color: colors.white,
    backgroundColor: "rgba(16,35,31,.8)",
    borderRadius: radius.chip,
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.sm2,
    overflow: "hidden",
  },
  body: { paddingVertical: spacing.sm2, paddingHorizontal: spacing.md, gap: spacing.sm },
  titleRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  title: { ...typography.headline, color: colors.text, flex: 1 },
  free: {
    ...typography.captionStrong,
    color: colors.accentDark,
    backgroundColor: colors.accentLight,
    borderRadius: radius.chip,
    paddingVertical: spacing.xxs,
    paddingHorizontal: spacing.sm2,
    overflow: "hidden",
  },
  by: { ...typography.captionSmall, color: colors.textSecondary, marginTop: -spacing.xs },
  stats: { flexDirection: "row", gap: spacing.xs2 },
  summary: { ...typography.bodySmall, color: colors.textBody },
  thumbs: { flexDirection: "row", gap: spacing.xs2 },
  thumb: { flex: 1, height: THUMB, borderRadius: radius.input, overflow: "hidden" },
  thumbImage: { flex: 1, borderRadius: radius.input },
  stop: { flexDirection: "row", alignItems: "center", gap: spacing.sm2 },
  time: { ...typography.captionTinyStrong, color: colors.accent, width: 38 },
  name: { ...typography.labelSmall, color: colors.text, flex: 1 },
  price: { ...typography.captionSmall, color: colors.textSecondary },
});
