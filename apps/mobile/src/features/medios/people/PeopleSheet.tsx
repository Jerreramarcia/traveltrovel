import {
  borderWidth,
  Button,
  colors,
  controlHeight,
  Icon,
  iconSize,
  radius,
  spacing,
  typography,
} from "@app/ui";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Modal, Pressable, ScrollView, StyleSheet, Text as NativeText, View } from "react-native";
import { type MediaItem, MediaTile } from "../MediaTile";
import { PrivateTag } from "../PrivateTag";

/** Lo que se hace con cada una: `skip` es no publicarla. */
export type PeopleAnswer = "none" | "blurred" | "skip" | "permission";

type Choice = Exclude<PeopleAnswer, "none">;

/**
 * «¿Sale alguien en estas fotos?» (bocetos PreguntaPersonas y PreguntaPersonasB). Es obligatoria:
 * no se cierra deslizando, tocando fuera ni con «atrás»; solo respondiendo. Primero se marcan las
 * que tienen personas y después se dice qué hacer con cada una. No toca nada: `onAnswer`
 * recibe lo que se hace con cada una y quien la abre (el borrador de un plan, una reseña) lo aplica.
 */
export function PeopleSheet({
  photos,
  onAnswer,
  initialMarked = [],
  initialStep = 0,
  privateIds = [],
}: {
  photos: MediaItem[];
  /** Las de un recuerdo «Solo tú»: llevan su candado. */
  privateIds?: readonly string[];
  onAnswer: (answers: Record<string, PeopleAnswer>) => void;
  /** Solo para comparar con los bocetos. */
  initialMarked?: string[];
  initialStep?: number;
}) {
  const { t } = useTranslation();
  const [marked, setMarked] = useState<string[]>(initialMarked);
  // 0: marcar. 1…n: qué hacer con la marcada `step - 1`.
  const [step, setStep] = useState(initialStep);
  const [choices, setChoices] = useState<Record<string, Choice>>({});

  const nameOf = (photo: MediaItem) =>
    t(photo.kind === "video" ? "planes.publish.media.video" : "planes.publish.media.photo", {
      number: photos.indexOf(photo) + 1,
    });
  const secret = (photo: MediaItem) => privateIds.includes(photo.id);
  const withPeople = photos.filter((photo) => marked.includes(photo.id));
  const current = step === 0 ? undefined : withPeople[step - 1];
  const video = current?.kind === "video";
  // De un vídeo no se propone nada: lo decide el autor.
  const choice =
    current === undefined ? undefined : (choices[current.id] ?? (video ? undefined : "blurred"));

  const answer = (answers: Record<string, Choice>) => {
    onAnswer(Object.fromEntries(photos.map((photo) => [photo.id, answers[photo.id] ?? "none"])));
  };

  const confirm = () => {
    if (current === undefined || choice === undefined) return;
    const next = { ...choices, [current.id]: choice };
    setChoices(next);
    if (step < withPeople.length) setStep(step + 1);
    else
      answer(Object.fromEntries(withPeople.map((photo) => [photo.id, next[photo.id] ?? "skip"])));
  };

  const options: { value: Choice; title: string; hint: string }[] = [
    ...(video
      ? []
      : [
          {
            value: "blurred" as const,
            title: t("planes.publish.media.blur"),
            hint: t("planes.publish.media.blurHint"),
          },
        ]),
    {
      value: "skip",
      title: t(video ? "planes.publish.media.dropVideo" : "planes.publish.media.dropPhoto"),
      hint: t("planes.publish.media.dropHint"),
    },
    {
      value: "permission",
      title: t("planes.publish.people.permission"),
      hint: t("planes.publish.people.permissionHint"),
    },
  ];

  return (
    <Modal
      testID="people-modal"
      visible
      transparent
      animationType="slide"
      onRequestClose={() => {
        // «Atrás» vuelve a la pregunta anterior; de la primera no se sale sin responder.
        if (step > 0) setStep(step - 1);
      }}
    >
      <View style={styles.screen}>
        <View testID="people-sheet" accessibilityViewIsModal style={styles.sheet}>
          <View style={styles.handle} />
          <ScrollView contentContainerStyle={styles.content}>
            {current === undefined ? (
              <>
                <NativeText accessibilityRole="header" style={styles.title}>
                  {t("planes.publish.people.title")}
                </NativeText>
                <NativeText style={styles.lead}>{t("planes.publish.people.subtitle")}</NativeText>
                <View style={styles.thumbs}>
                  {photos.map((photo) => {
                    const on = marked.includes(photo.id);
                    return (
                      <View
                        key={photo.id}
                        style={photos.length > 3 ? styles.thumbSmall : styles.thumbWide}
                      >
                        <Pressable
                          accessibilityRole="checkbox"
                          accessibilityLabel={[
                            t("planes.publish.people.mark", { name: nameOf(photo) }),
                            ...(secret(photo) ? [t("medios.album.private")] : []),
                          ].join(", ")}
                          accessibilityState={{ checked: on }}
                          onPress={() => {
                            setMarked(
                              on ? marked.filter((id) => id !== photo.id) : [...marked, photo.id],
                            );
                          }}
                          style={styles.thumb}
                        >
                          <View pointerEvents="none" style={styles.fill}>
                            <MediaTile
                              item={photo}
                              onPress={() => undefined}
                              style={[styles.fill, styles.thumbImage]}
                            />
                          </View>
                          {secret(photo) ? <PrivateTag /> : null}
                          {on ? (
                            <>
                              <View style={styles.ring} />
                              <View style={styles.badge}>
                                <Icon name="users" size={iconSize.action} color={colors.warning} />
                              </View>
                            </>
                          ) : null}
                        </Pressable>
                      </View>
                    );
                  })}
                </View>
                <Button
                  label={t("planes.publish.people.nobody")}
                  variant="secondary"
                  disabled={withPeople.length > 0}
                  disabledReason={t("planes.publish.people.someMarked")}
                  onPress={() => {
                    answer({});
                  }}
                />
                {withPeople.length === 0 ? null : (
                  <Button
                    label={t("planes.publish.people.continueMarked", { count: withPeople.length })}
                    onPress={() => {
                      setStep(1);
                    }}
                  />
                )}
              </>
            ) : (
              <>
                <View style={styles.head}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t("settings.back")}
                    onPress={() => {
                      setStep(step - 1);
                    }}
                    style={styles.back}
                  >
                    <Icon name="chevron-left" size={iconSize.back} color={colors.text} />
                  </Pressable>
                  <View style={styles.headText}>
                    <NativeText accessibilityRole="header" style={styles.stepTitle}>
                      {t(
                        video
                          ? "planes.publish.people.whatVideo"
                          : "planes.publish.people.whatPhoto",
                      )}
                    </NativeText>
                    <NativeText style={styles.count}>
                      {t("planes.publish.people.of", { number: step, count: withPeople.length })}
                    </NativeText>
                  </View>
                </View>
                <View pointerEvents="none" style={styles.preview}>
                  <MediaTile
                    item={current}
                    onPress={() => undefined}
                    style={[styles.fill, styles.previewImage]}
                  />
                  {secret(current) ? <PrivateTag /> : null}
                </View>
                <View accessibilityRole="radiogroup" style={styles.options}>
                  {options.map((option) => {
                    const selected = choice === option.value;
                    return (
                      <Pressable
                        key={option.value}
                        accessibilityRole="radio"
                        accessibilityLabel={`${option.title}. ${option.hint}`}
                        accessibilityState={{ checked: selected }}
                        onPress={() => {
                          setChoices({ ...choices, [current.id]: option.value });
                        }}
                        style={[styles.option, selected && styles.optionOn]}
                      >
                        <View style={[styles.radio, selected && styles.radioOn]}>
                          {selected ? <View style={styles.dot} /> : null}
                        </View>
                        <View style={styles.headText}>
                          <NativeText style={styles.optionTitle}>{option.title}</NativeText>
                          <NativeText style={styles.count}>{option.hint}</NativeText>
                        </View>
                      </Pressable>
                    );
                  })}
                </View>
                <Button
                  label={t(
                    choice === "blurred"
                      ? "planes.publish.people.blurAction"
                      : choice === "skip"
                        ? "planes.publish.people.skipAction"
                        : "planes.publish.people.continue",
                  )}
                  disabled={choice === undefined}
                  disabledReason={
                    choice === undefined ? t("planes.publish.people.chooseVideo") : undefined
                  }
                  onPress={confirm}
                />
              </>
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const BACK = 44;
const RADIO = 22;
const BADGE = 30;
const PREVIEW = 220;

const styles = StyleSheet.create({
  screen: { flex: 1, justifyContent: "flex-end", backgroundColor: colors.overlay },
  sheet: {
    maxHeight: "92%",
    backgroundColor: colors.background,
    borderTopLeftRadius: radius.pill,
    borderTopRightRadius: radius.pill,
    paddingTop: spacing.sm2,
  },
  handle: {
    alignSelf: "center",
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.borderInput,
    marginBottom: spacing.md2,
  },
  content: { paddingHorizontal: spacing.lg3, paddingBottom: spacing.lg3, gap: spacing.sm2 },
  title: { ...typography.title, color: colors.text },
  lead: { ...typography.secondary, color: colors.textBody },
  thumbs: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
    marginTop: spacing.xs,
    marginBottom: spacing.xs2,
  },
  thumbWide: { flex: 1 },
  thumbSmall: { width: "22%" },
  thumb: { aspectRatio: 1, borderRadius: radius.sm, overflow: "hidden" },
  fill: { flex: 1 },
  thumbImage: { borderRadius: radius.sm },
  ring: {
    ...StyleSheet.absoluteFill,
    borderWidth: 3,
    borderColor: colors.warning,
    borderRadius: radius.sm,
  },
  badge: {
    position: "absolute",
    right: spacing.xs2,
    top: spacing.xs2,
    width: BADGE,
    height: BADGE,
    borderRadius: BADGE / 2,
    backgroundColor: colors.warningLight,
    alignItems: "center",
    justifyContent: "center",
  },
  head: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  back: {
    width: BACK,
    height: BACK,
    borderRadius: BACK / 2,
    backgroundColor: colors.white,
    borderWidth: borderWidth.thin,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
  },
  headText: { flex: 1 },
  stepTitle: { ...typography.headline, color: colors.text },
  count: { ...typography.caption, color: colors.textSecondary },
  preview: { height: PREVIEW },
  previewImage: { borderRadius: radius.md },
  options: { gap: spacing.sm },
  option: {
    minHeight: controlHeight.min,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    backgroundColor: colors.white,
    borderWidth: borderWidth.strong,
    borderColor: colors.border,
    borderRadius: radius.sm,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md2,
  },
  optionOn: { borderColor: colors.accent, backgroundColor: colors.accentLight },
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
  optionTitle: { ...typography.label, color: colors.text },
});
