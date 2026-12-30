import { Button, CircleIconButton, colors, radius, spacing, typography } from "@app/ui";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Modal, Pressable, ScrollView, StyleSheet, Text as NativeText, View } from "react-native";
import { Checkbox, CheckBoxMark, TextField } from "../../../ui";
import { NeedsNetwork, useIsOnline } from "../../sinconexion";
import { PlanImage } from "../mine/parts";
import { orderedMedia, type PlanMediaItem } from "../planMedia";
import { REASON_CODES, type ReasonCode, reviewerReasonKey } from "../reasons";
import type { RejectInput, ReviewPlan } from "./api";

// Tope de la nota de rechazo (el del contrato).
const NOTE_MAX = 500;
const THUMB = 64;

type Marks = { stopIds: string[]; mediaIds: string[] };

const toggled = (list: string[], id: string) =>
  list.includes(id) ? list.filter((one) => one !== id) : [...list, id];

/**
 * Qué hay que corregir: uno o varios motivos, cada uno con las paradas y fotos afectadas (si se
 * quieren marcar), y una nota para el autor. Sin motivo no se rechaza.
 */
export function RejectSheet({
  plan,
  busy,
  error,
  onClose,
  onReject,
}: {
  plan: ReviewPlan;
  busy: boolean;
  error: React.ReactNode;
  onClose: () => void;
  onReject: (input: RejectInput) => void;
}) {
  const { t } = useTranslation();
  const online = useIsOnline();
  const [chosen, setChosen] = useState<Partial<Record<ReasonCode, Marks>>>({});
  const [note, setNote] = useState("");
  const stops = plan.itinerary.flatMap((day) => day.stops);
  const media = orderedMedia(plan);
  const reasons = REASON_CODES.filter((code) => chosen[code] !== undefined);

  const toggle = (code: ReasonCode) => {
    setChosen((current) => {
      const { [code]: marks, ...rest } = current;
      return marks === undefined ? { ...current, [code]: { stopIds: [], mediaIds: [] } } : rest;
    });
  };
  const mark = (code: ReasonCode, kind: keyof Marks, id: string) => {
    setChosen((current) => {
      const marks = current[code] ?? { stopIds: [], mediaIds: [] };
      return { ...current, [code]: { ...marks, [kind]: toggled(marks[kind], id) } };
    });
  };

  const submit = () => {
    onReject({
      reasons: reasons.map((reason) => {
        const marks = chosen[reason];
        const stopIds = stops.filter((stop) => marks?.stopIds.includes(stop.id)).map((s) => s.id);
        const mediaIds = media
          .filter((item) => marks?.mediaIds.includes(item.media.id))
          .map((item) => item.media.id);
        return {
          reason,
          ...(stopIds.length === 0 ? {} : { stopIds }),
          ...(mediaIds.length === 0 ? {} : { mediaIds }),
        };
      }),
      note: note.trim() === "" ? null : note.trim(),
    });
  };

  return (
    <Modal transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.screen}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <NativeText accessibilityRole="header" style={styles.title}>
              {t("planes.review.rejectTitle")}
            </NativeText>
            <CircleIconButton
              icon="close"
              accessibilityLabel={t("planes.review.close")}
              onPress={onClose}
            />
          </View>
          <ScrollView
            style={styles.scroll}
            contentContainerStyle={styles.content}
            keyboardShouldPersistTaps="handled"
          >
            {REASON_CODES.map((code) => {
              const marks = chosen[code];
              return (
                <View key={code} style={styles.reason}>
                  <Checkbox
                    label={t(reviewerReasonKey(code))}
                    checked={marks !== undefined}
                    onChange={() => {
                      toggle(code);
                    }}
                  />
                  {marks === undefined ? null : (
                    <View style={styles.affected}>
                      <NativeText style={styles.section}>{t("planes.review.stops")}</NativeText>
                      {stops.map((stop) => (
                        <Checkbox
                          key={stop.id}
                          label={stop.name}
                          checked={marks.stopIds.includes(stop.id)}
                          onChange={() => {
                            mark(code, "stopIds", stop.id);
                          }}
                        />
                      ))}
                      {media.length === 0 ? null : (
                        <>
                          <NativeText style={styles.section}>
                            {t("planes.review.photos")}
                          </NativeText>
                          <View style={styles.photos}>
                            {media.map((item, position) => (
                              <PhotoMark
                                key={item.media.id}
                                planId={plan.id}
                                item={item}
                                number={position + 1}
                                checked={marks.mediaIds.includes(item.media.id)}
                                onPress={() => {
                                  mark(code, "mediaIds", item.media.id);
                                }}
                              />
                            ))}
                          </View>
                        </>
                      )}
                    </View>
                  )}
                </View>
              );
            })}
            <TextField
              label={t("planes.review.note")}
              value={note}
              onChangeText={setNote}
              multiline
              maxLength={NOTE_MAX}
            />
          </ScrollView>
          {error}
          <Button
            label={t("planes.review.confirmReject")}
            disabled={!online || busy || reasons.length === 0}
            {...(online && reasons.length === 0
              ? { disabledReason: t("planes.review.needReason") }
              : {})}
            onPress={submit}
          />
          <NeedsNetwork />
        </View>
      </View>
    </Modal>
  );
}

function PhotoMark({
  planId,
  item,
  number,
  checked,
  onPress,
}: {
  planId: string;
  item: PlanMediaItem;
  number: number;
  checked: boolean;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  const video = item.media.kind === "video";
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={t(video ? "planes.review.video" : "planes.mine.photo", { number })}
      accessibilityState={{ checked }}
      aria-checked={checked}
      onPress={onPress}
    >
      <PlanImage planId={planId} mediaId={item.media.id} video={video} size={THUMB} />
      <View style={styles.mark}>
        <CheckBoxMark checked={checked} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, justifyContent: "flex-end", backgroundColor: colors.overlay },
  sheet: {
    maxHeight: "90%",
    backgroundColor: colors.background,
    borderTopLeftRadius: radius.pill,
    borderTopRightRadius: radius.pill,
    padding: spacing.lg3,
    gap: spacing.md,
  },
  header: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  title: { ...typography.title, color: colors.text, flex: 1 },
  scroll: { flexGrow: 0, flexShrink: 1 },
  content: { gap: spacing.sm },
  reason: { gap: spacing.xs2 },
  affected: { marginLeft: spacing.xl, gap: spacing.xs2 },
  section: { ...typography.labelSmall, color: colors.textSecondary },
  photos: { flexDirection: "row", flexWrap: "wrap", gap: spacing.xs2 },
  mark: { position: "absolute", top: spacing.xxs2, right: spacing.xxs2 },
});
