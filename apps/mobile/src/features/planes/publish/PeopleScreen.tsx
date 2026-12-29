import { Button, colors, controlHeight, radius, spacing, typography } from "@app/ui";
import { useRouter } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text as NativeText, View } from "react-native";
import { useGoBack } from "../../../navigation/useGoBack";
import { AuthScreen, FieldError } from "../../../ui";
import { MediaTile } from "../../medios";
import { NeedsNetwork, useIsOnline } from "../../sinconexion";
import { itemsOf, tripItem, withStopItems } from "./album";
import { isBlurredCopy, samePhoto, sourceOf } from "./blurredCopies";
import { useSaveErrorText } from "./parts";
import { type StopContext, WithStopMedia } from "./StopMedia";

type Choice = "blur" | "remove" | "permission";

/**
 * «Hay personas en esta foto» (boceto FotoConPersonas): difuminar, no publicarla o publicarla con
 * permiso. Un vídeo no se difumina.
 */
export function PeopleScreen({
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
      {(context) => <People context={context} mediaId={mediaId} />}
    </WithStopMedia>
  );
}

function People({ context, mediaId }: { context: StopContext; mediaId: string }) {
  const { draft, tools, stop, media } = context;
  const { t } = useTranslation();
  const router = useRouter();
  const goBack = useGoBack(`/publicar/${draft.planId}/elegir/${stop.id}`);
  const online = useIsOnline();
  const saveErrorText = useSaveErrorText();
  const current = itemsOf(draft.selection, stop.id).find((i) => i.source.mediaId === mediaId);
  const source = current?.source ?? sourceOf(draft, mediaId);
  const view = media(source);
  const video = view.kind === "video";
  // De un vídeo no se propone nada: lo decide el autor.
  const [choice, setChoice] = useState<Choice | null>(
    current?.people === "permission" ? "permission" : video ? null : "blur",
  );
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const options: { value: Choice; title: string; hint?: string }[] = [
    ...(video
      ? []
      : [
          {
            value: "blur" as const,
            title: t("planes.publish.media.blur"),
            hint: t("planes.publish.media.blurHint"),
          },
        ]),
    {
      value: "remove",
      title: t(video ? "planes.publish.media.dropVideo" : "planes.publish.media.dropPhoto"),
      hint: t("planes.publish.media.dropHint"),
    },
    // Una difuminada ya no se publica «tal cual» (una que el plan ya publicó del viaje, sí).
    ...(isBlurredCopy(draft, source.mediaId)
      ? []
      : [
          {
            value: "permission" as const,
            title: t(
              video
                ? "planes.publish.media.permissionVideo"
                : "planes.publish.media.permissionPhoto",
            ),
          },
        ]),
  ];

  const save = async () => {
    if (choice === null) return;
    if (choice === "blur") {
      router.replace(`/publicar/${draft.planId}/difuminar/${mediaId}?parada=${stop.id}`);
      return;
    }
    setError(null);
    setSending(true);
    const result = await tools.save((latest) => {
      // Publicar o quitar la original se lleva también sus copias difuminadas.
      const items = itemsOf(latest.selection, stop.id);
      const next = items.filter(
        (item) =>
          item.source.mediaId === mediaId || !samePhoto(latest, item.source.mediaId, mediaId),
      );
      const at = next.findIndex((item) => item.source.mediaId === mediaId);
      if (choice === "remove") {
        if (at >= 0) next.splice(at, 1);
      } else {
        const item = {
          ...(next[at] ?? { ...tripItem(stop.id, mediaId), source: sourceOf(latest, mediaId) }),
          people: choice,
        };
        if (at >= 0) next[at] = item;
        else next.push(item);
      }
      return { selection: withStopItems(latest.selection, stop.id, next) };
    });
    setSending(false);
    if (result.ok) goBack();
    else setError(saveErrorText(draft, result));
  };

  return (
    <AuthScreen
      label={t(video ? "planes.publish.media.videoWithPeople" : "planes.publish.media.withPeople")}
      title={t(video ? "planes.publish.media.thereAreVideo" : "planes.publish.media.thereAre")}
      subtitle={t("planes.publish.media.notAccepted")}
      onBack={goBack}
      gap={spacing.sm}
      footer={
        <>
          {error === null ? null : <FieldError message={error} />}
          <Button
            label={t("planes.publish.media.save")}
            disabled={choice === null || sending || (!online && choice !== "blur")}
            onPress={() => void save()}
          />
          <NeedsNetwork />
        </>
      }
    >
      <View pointerEvents="none" style={styles.preview}>
        <MediaTile item={view} onPress={() => undefined} style={styles.tile} />
      </View>
      <View accessibilityRole="radiogroup" style={styles.options}>
        {options.map((option) => {
          const selected = choice === option.value;
          return (
            <Pressable
              key={option.value}
              accessibilityRole="radio"
              accessibilityLabel={
                option.hint === undefined ? option.title : `${option.title}. ${option.hint}`
              }
              accessibilityState={{ checked: selected }}
              onPress={() => {
                setChoice(option.value);
              }}
              style={[styles.option, option.hint !== undefined && styles.card]}
            >
              <View style={[styles.radio, selected && styles.radioOn]}>
                {selected ? <View style={styles.dot} /> : null}
              </View>
              <View style={styles.texts}>
                <NativeText style={option.hint === undefined ? styles.plain : styles.title}>
                  {option.title}
                </NativeText>
                {option.hint === undefined ? null : (
                  <NativeText style={styles.hint}>{option.hint}</NativeText>
                )}
              </View>
            </Pressable>
          );
        })}
      </View>
    </AuthScreen>
  );
}

const PREVIEW = 230;
const RADIO = 22;

const styles = StyleSheet.create({
  preview: { height: PREVIEW, marginBottom: spacing.xs2 },
  tile: { flex: 1, borderRadius: radius.md },
  options: { gap: spacing.sm },
  option: {
    minHeight: controlHeight.min,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
  },
  card: {
    backgroundColor: colors.white,
    borderRadius: radius.sm,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md2,
  },
  radio: {
    width: RADIO,
    height: RADIO,
    borderRadius: RADIO / 2,
    borderWidth: 2,
    borderColor: colors.borderInput,
    alignItems: "center",
    justifyContent: "center",
  },
  radioOn: { borderColor: colors.accent },
  dot: { width: 12, height: 12, borderRadius: 6, backgroundColor: colors.accent },
  texts: { flex: 1 },
  title: { ...typography.label, color: colors.text },
  hint: { ...typography.caption, color: colors.textSecondary },
  plain: { ...typography.secondary, color: colors.text },
});
