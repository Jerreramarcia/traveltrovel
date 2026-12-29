import { colors, controlHeight, radius, spacing, typography } from "@app/ui";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text as NativeText, View } from "react-native";
import { retryUpload, visibleUploads } from "./uploadQueue";
import { useSecondsLeft } from "./useSecondsLeft";
import { useUploads, useUploadsProfileId } from "./useUploads";

/**
 * Aviso fijo de la cola de un viaje (bocetos FotosViaje y ColaSubidas): cuántas van, las que no se
 * han podido subir con «Reintentar» y la espera por el límite de subidas. Sin nada pendiente ni
 * fallado no pinta nada.
 */
export function UploadsBanner({ tripId, onOpen }: { tripId: string; onOpen: () => void }) {
  const { t } = useTranslation();
  const profileId = useUploadsProfileId();
  const { items, waitUntil } = useUploads({ tripId });
  const seconds = useSecondsLeft(waitUntil);
  const shown = visibleUploads(items);
  const done = shown.filter((entry) => entry.status === "done").length;
  const failed = shown.filter((entry) => entry.status === "failed").length;
  const pending = shown.length - done - failed;
  if (profileId === null || (pending === 0 && failed === 0)) return null;
  const progress = t("medios.queue.banner", { done, total: shown.length });
  // También el recuerdo fallado que no se enseña aparte: sus fotos no pueden ir sin él.
  const retry = async () => {
    for (const entry of items.filter((one) => one.status === "failed")) {
      await retryUpload(profileId, entry.id);
    }
  };
  return (
    <View style={[styles.banner, pending === 0 && styles.onlyFailed]}>
      {pending === 0 ? null : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${progress}. ${t("medios.queue.open")}`}
          onPress={onOpen}
          style={styles.progress}
        >
          <View style={styles.row}>
            <NativeText style={styles.text}>{progress}</NativeText>
            <NativeText style={styles.open}>{t("medios.queue.open")}</NativeText>
          </View>
          <View style={styles.track}>
            <View style={[styles.fill, { width: `${String((done / shown.length) * 100)}%` }]} />
          </View>
          {seconds === 0 ? null : (
            <NativeText style={styles.wait}>{t("medios.queue.waiting", { seconds })}</NativeText>
          )}
        </Pressable>
      )}
      {failed === 0 ? null : (
        <View style={styles.row}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("medios.queue.failed", { count: failed })}
            onPress={() => {
              void retry();
            }}
            style={styles.action}
          >
            <NativeText style={styles.failed}>
              {t("medios.queue.failed", { count: failed })}
            </NativeText>
          </Pressable>
          {pending > 0 ? null : (
            <Pressable accessibilityRole="button" onPress={onOpen} style={styles.action}>
              <NativeText style={styles.failed}>{t("medios.queue.open")}</NativeText>
            </Pressable>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    marginHorizontal: spacing.xl,
    marginTop: spacing.sm,
    paddingHorizontal: spacing.md2,
    borderRadius: radius.sm,
    backgroundColor: colors.accentLight,
  },
  onlyFailed: { backgroundColor: colors.warningLight },
  progress: {
    minHeight: controlHeight.min,
    justifyContent: "center",
    gap: spacing.sm,
    paddingVertical: spacing.sm2,
  },
  row: { flexDirection: "row", justifyContent: "space-between", gap: spacing.sm },
  text: { ...typography.labelSmall, color: colors.text, flexShrink: 1 },
  open: { ...typography.labelSmall, color: colors.accentDark },
  track: {
    height: spacing.xs2,
    borderRadius: spacing.xs2 / 2,
    backgroundColor: colors.white,
    overflow: "hidden",
  },
  fill: { height: spacing.xs2, backgroundColor: colors.accent },
  wait: { ...typography.caption, color: colors.warning },
  action: { minHeight: controlHeight.min, justifyContent: "center" },
  failed: { ...typography.labelSmall, color: colors.warning },
});
