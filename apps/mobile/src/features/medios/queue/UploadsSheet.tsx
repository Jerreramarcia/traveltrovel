import {
  borderWidth,
  Button,
  CircleIconButton,
  colors,
  controlHeight,
  DiscardDialog,
  Icon,
  iconSize,
  radius,
  spacing,
  typography,
} from "@app/ui";
import type { TFunction } from "i18next";
import { useRouter } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, ScrollView, StyleSheet, Text as NativeText, View } from "react-native";
import { useGoBack } from "../../../navigation/useGoBack";
import { type Trip, useTrip } from "../../viajes";
import { PhotoSlot } from "../parts";
import {
  cancelAll,
  memoryOf,
  removeUpload,
  retryUpload,
  type UploadEntry,
  visibleUploads,
} from "./uploadQueue";
import { useSecondsLeft } from "./useSecondsLeft";
import { useUploads, useUploadsProfileId } from "./useUploads";

/** Primero lo que pide atención; lo hecho, al final. */
const ORDER = { failed: 0, uploading: 1, queued: 2, done: 3 } as const;
/** Cuántas hechas se enseñan; el resto se resume. */
const DONE_SHOWN = 2;

/**
 * La hoja «Subidas» (boceto ColaSubidas): cada entrada con su miniatura y su estado, «Reintentar» y
 * «Quitar» en las falladas, y «Cancelar todo», que
 * pregunta antes si queda algo por subir.
 */
export function UploadsSheet({ tripId }: { tripId: string }) {
  const { t } = useTranslation();
  const profileId = useUploadsProfileId();
  const goBack = useGoBack(`/viajes/${tripId}`);
  const [confirming, setConfirming] = useState(false);
  const trip = useTrip(tripId).data;
  const { items, waitUntil } = useUploads({ tripId });
  const seconds = useSecondsLeft(waitUntil);
  const shown = visibleUploads(items).sort((a, b) => ORDER[a.status] - ORDER[b.status]);
  const done = shown.filter((entry) => entry.status === "done").length;
  const failed = shown.filter((entry) => entry.status === "failed").length;
  const hidden = Math.max(0, done - DONE_SHOWN);
  const listed = shown.slice(0, shown.length - hidden);
  const summary = [
    t("medios.queue.summary", { done, total: shown.length }),
    ...(failed === 0 ? [] : [t("medios.queue.summaryFailed", { count: failed })]),
  ].join(" · ");
  const retryAll = async () => {
    if (profileId === null) return;
    for (const entry of items.filter((one) => one.status === "failed")) {
      await retryUpload(profileId, entry.id);
    }
  };
  // La nota de un recuerdo sin subir no está en ningún otro sitio.
  const notes = items.some((one) => one.target.kind === "memory" && one.status !== "done");
  const cancel = async () => {
    if (profileId === null) return;
    await cancelAll(profileId, tripId);
    goBack();
  };
  return (
    <View style={styles.sheet}>
      <View style={styles.handle} />
      <View style={styles.head}>
        <View style={styles.headTexts}>
          <NativeText accessibilityRole="header" style={styles.title}>
            {t("medios.queue.title")}
          </NativeText>
          <NativeText style={styles.summary}>{summary}</NativeText>
        </View>
        <CircleIconButton
          icon="close"
          accessibilityLabel={t("medios.queue.close")}
          onPress={goBack}
        />
      </View>
      {seconds === 0 || shown.length === done ? null : (
        <View style={styles.waiting}>
          <Icon name="clock" size={iconSize.action} color={colors.warning} />
          <NativeText style={styles.waitingText}>
            {t("medios.queue.waiting", { seconds })}
          </NativeText>
        </View>
      )}
      <ScrollView style={styles.list} contentContainerStyle={styles.listContent}>
        {shown.length === 0 ? (
          <NativeText style={styles.note}>{t("medios.queue.empty")}</NativeText>
        ) : null}
        {listed.map((entry) => (
          <Row
            key={entry.id}
            entry={entry}
            name={nameOf(entry, trip, t)}
            profileId={profileId}
            memory={memoryIn(entry, items)}
          />
        ))}
        {hidden === 0 ? null : (
          <NativeText style={styles.note}>
            {t("medios.queue.moreDone", { count: hidden })}
          </NativeText>
        )}
      </ScrollView>
      {failed === 0 ? null : (
        <Button
          label={t("medios.queue.retryAll", { count: failed })}
          onPress={() => {
            void retryAll();
          }}
        />
      )}
      {shown.length === 0 ? null : (
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            // Con todo subido no se pierde nada: no hay qué preguntar.
            if (items.every((one) => one.status === "done")) void cancel();
            else setConfirming(true);
          }}
          style={styles.cancel}
        >
          <NativeText style={styles.cancelText}>{t("medios.queue.cancelAll")}</NativeText>
        </Pressable>
      )}
      <DiscardDialog
        visible={confirming}
        title={t("medios.queue.cancelTitle")}
        message={[
          t("medios.queue.cancelBody"),
          ...(notes ? [t("medios.queue.cancelNotes")] : []),
        ].join(" ")}
        keepLabel={t("medios.queue.cancelKeep")}
        discardLabel={t("medios.queue.cancelConfirm")}
        onKeep={() => {
          setConfirming(false);
        }}
        onDiscard={() => {
          setConfirming(false);
          void cancel();
        }}
      />
    </View>
  );
}

/** La parada de la entrada, su día o, sin ninguno, lo que es. */
function nameOf(entry: UploadEntry, trip: Trip | undefined, t: TFunction): string {
  const { target } = entry;
  const stopId = target.kind === "memory" ? target.input.stopId : target.stopId;
  const day = target.kind === "memory" ? target.input.dayNumber : target.dayNumber;
  const stop = trip?.days.flatMap((d) => d.stops).find((s) => s.id === stopId)?.place.name;
  const place = stop ?? (day == null ? null : t("medios.queue.day", { day }));
  const kind =
    target.kind === "tripVideo" ? "video" : target.kind === "memory" ? "memory" : "photo";
  if (place === null) return t(`medios.queue.${kind}`);
  return kind === "video" ? t("medios.queue.videoOf", { name: place }) : place;
}

/** El recuerdo en cola de la entrada (ella misma o el suyo), que se puede abrir para editarlo. */
function memoryIn(entry: UploadEntry, items: UploadEntry[]): UploadEntry | null {
  const id = entry.target.kind === "memory" ? entry.id : memoryOf(entry.target);
  return items.find((one) => one.id === id && one.target.kind === "memory") ?? null;
}

function Row({
  entry,
  name,
  profileId,
  memory,
}: {
  entry: UploadEntry;
  name: string;
  profileId: string | null;
  /** Su recuerdo en cola, si lo tiene: se edita, y quitarlo pregunta antes de perder la nota. */
  memory: UploadEntry | null;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const { status } = entry;
  const note = memory?.target.kind === "memory" ? memory.target.input.note : null;
  const failed = status === "failed";
  const percent = Math.round(entry.progress * 100);
  const state = {
    queued: t("medios.queue.queued"),
    // Las fotos no dicen su avance: sin él no se enseña «0 %».
    uploading:
      percent === 0 ? t("medios.queue.uploading") : t("medios.queue.progress", { percent }),
    done: t("medios.queue.done"),
    failed: entry.error ?? "",
  }[status];
  return (
    <View style={[styles.card, failed && styles.cardFailed]}>
      <View style={styles.row}>
        <PhotoSlot
          testID={`upload-thumb-${entry.id}`}
          id={entry.id}
          source={entry.thumbUri === null ? null : { uri: entry.thumbUri }}
          style={styles.thumb}
        >
          {entry.target.kind === "tripVideo" ? (
            <View style={styles.videoMark}>
              <Icon name="play" size={spacing.sm2} color={colors.white} />
            </View>
          ) : null}
        </PhotoSlot>
        <View style={styles.texts}>
          <NativeText style={styles.name}>{name}</NativeText>
          <NativeText
            style={[
              styles.state,
              failed && styles.stateFailed,
              status === "done" && styles.stateDone,
            ]}
          >
            {state}
          </NativeText>
          {status !== "uploading" || percent === 0 ? null : (
            <View
              accessibilityRole="progressbar"
              accessibilityValue={{ min: 0, max: 100, now: percent }}
              style={styles.track}
            >
              <View style={[styles.fill, { width: `${String(percent)}%` }]} />
            </View>
          )}
        </View>
        {status === "done" ? (
          <View style={styles.check}>
            <Icon name="check" size={iconSize.action} color={colors.accent} />
          </View>
        ) : null}
      </View>
      {!failed || profileId === null ? null : (
        <View style={styles.actions}>
          {([...(memory === null ? [] : ["edit" as const]), "remove", "retry"] as const).map(
            (action) => (
              <Pressable
                key={action}
                accessibilityRole="button"
                accessibilityLabel={t(`medios.queue.${action}Of`, { name })}
                onPress={() => {
                  if (action === "edit" && memory !== null) {
                    router.push(`/viajes/${memory.target.tripId}/diario/${memory.id}`);
                  } else if (action === "retry") void retryUpload(profileId, entry.id);
                  // Quitar el recuerdo pierde su nota, que no está en ningún otro sitio.
                  else if (entry.target.kind === "memory") setConfirming(true);
                  else void removeUpload(profileId, entry.id);
                }}
                style={styles.action}
              >
                <NativeText style={styles.actionText}>{t(`medios.queue.${action}`)}</NativeText>
              </Pressable>
            ),
          )}
        </View>
      )}
      <DiscardDialog
        visible={confirming}
        title={t("medios.queue.removeMemoryTitle")}
        message={
          note === null
            ? t("medios.queue.removeMemoryBody")
            : t("medios.queue.removeMemoryNote", { note })
        }
        keepLabel={t("medios.queue.removeMemoryKeep")}
        discardLabel={t("medios.queue.removeMemoryConfirm")}
        onKeep={() => {
          setConfirming(false);
        }}
        onDiscard={() => {
          setConfirming(false);
          if (profileId !== null) void removeUpload(profileId, entry.id);
        }}
      />
    </View>
  );
}

const THUMB = controlHeight.min;
const MARK = 28;

const styles = StyleSheet.create({
  sheet: {
    flex: 1,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.sm,
    gap: spacing.sm,
    backgroundColor: colors.background,
  },
  handle: {
    alignSelf: "center",
    width: 40,
    height: spacing.xs,
    borderRadius: spacing.xs / 2,
    backgroundColor: colors.border,
  },
  head: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  headTexts: { flex: 1, gap: spacing.xxs },
  title: { ...typography.heading, color: colors.text },
  summary: { ...typography.bodySmall, color: colors.textBody },
  waiting: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: radius.sm,
    backgroundColor: colors.warningLight,
  },
  waitingText: { ...typography.labelSmall, color: colors.warning },
  list: { flex: 1 },
  listContent: { gap: spacing.xs2 },
  note: { ...typography.caption, color: colors.textSecondary, textAlign: "center" },
  card: {
    paddingVertical: spacing.xs2,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.sm,
    borderWidth: borderWidth.strong,
    borderColor: colors.border,
    backgroundColor: colors.white,
    gap: spacing.xs,
  },
  cardFailed: { borderColor: colors.warning },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.sm2 },
  thumb: { width: THUMB, minHeight: THUMB, borderRadius: spacing.sm2, overflow: "hidden" },
  videoMark: {
    position: "absolute",
    left: spacing.xs,
    bottom: spacing.xs,
    width: 18,
    height: 18,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.overlay,
  },
  texts: { flex: 1, gap: spacing.xxs },
  name: { ...typography.labelSmall, color: colors.text },
  state: { ...typography.caption, color: colors.textSecondary },
  stateFailed: { color: colors.warning },
  stateDone: { color: colors.accent },
  track: {
    height: spacing.xs2,
    borderRadius: spacing.xs2 / 2,
    backgroundColor: colors.neutralLight,
    overflow: "hidden",
  },
  fill: { height: spacing.xs2, backgroundColor: colors.accent },
  check: {
    width: MARK,
    minHeight: MARK,
    borderRadius: MARK / 2,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.accentLight,
  },
  actions: { flexDirection: "row", justifyContent: "flex-end", gap: spacing.sm },
  action: {
    minHeight: controlHeight.min,
    justifyContent: "center",
    paddingHorizontal: spacing.lg,
    borderRadius: radius.pill,
    borderWidth: borderWidth.strong,
    borderColor: colors.text,
  },
  actionText: { ...typography.labelSmall, color: colors.text },
  cancel: { minHeight: controlHeight.min, alignItems: "center", justifyContent: "center" },
  cancelText: { ...typography.label, color: colors.text },
});
