import { BOOKING_MAX_FILES } from "@app/contracts/schemas";
import {
  borderWidth,
  colors,
  controlHeight,
  hitSlopTo44,
  Icon,
  iconSize,
  radius,
  spacing,
  typography,
} from "@app/ui";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text as NativeText, View } from "react-native";
import { FieldError, TextAction } from "../../../ui";
import { SectionLabel } from "../parts";
import type { useAttachments } from "./useAttachments";

type Attachments = ReturnType<typeof useAttachments>;

/** «Ficheros»: los de la reserva, el código leído y los botones para añadir foto o PDF. */
export function FilesSection({ attachments }: { attachments: Attachments }) {
  const { t } = useTranslation();
  const { files, code, codeNotice, fileError, roomForFiles } = attachments;
  return (
    <View style={styles.section}>
      <SectionLabel text={t("cartera.form.files").toUpperCase()} />
      <NativeText style={styles.hint}>
        {t("cartera.form.filesHint", { count: BOOKING_MAX_FILES })}
      </NativeText>
      {files.map((file) => (
        <View key={file.id} style={styles.file}>
          <Icon
            name={file.type === "application/pdf" ? "file" : "image"}
            size={iconSize.row}
            color={colors.accent}
          />
          <NativeText numberOfLines={1} style={styles.fileName}>
            {file.label}
          </NativeText>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("cartera.form.removeFile", { name: file.label })}
            onPress={() => {
              attachments.removeFile(file);
            }}
            hitSlop={hitSlopTo44(iconSize.row)}
          >
            <Icon name="close" size={iconSize.row} color={colors.textSecondary} />
          </Pressable>
        </View>
      ))}
      {code === null ? null : (
        <View style={styles.code}>
          <NativeText style={styles.codeText}>
            {code.format === "other"
              ? t("cartera.form.codeReadOther")
              : t("cartera.form.codeRead", {
                  format: t(`cartera.form.codeFormats.${code.format}`),
                })}
          </NativeText>
          <TextAction
            size="small"
            label={t("cartera.form.removeCode")}
            onPress={attachments.removeCode}
          />
        </View>
      )}
      {code === null && codeNotice === "none" ? (
        <NativeText style={styles.hint}>{t("cartera.form.codeNone")}</NativeText>
      ) : null}
      {fileError === null ? null : <FieldError message={fileError} />}
      {roomForFiles ? (
        <View style={styles.attach}>
          <AttachButton
            icon="image"
            label={t("cartera.form.addPhoto")}
            onPress={() => {
              void attachments.pickPhoto();
            }}
          />
          <AttachButton
            icon="file"
            label={t("cartera.form.addPdf")}
            onPress={() => {
              void attachments.pickDocument();
            }}
          />
        </View>
      ) : null}
    </View>
  );
}

function AttachButton({
  icon,
  label,
  onPress,
}: {
  icon: "image" | "file";
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={styles.attachButton}
    >
      <Icon name={icon} size={iconSize.text} color={colors.textBody} />
      <NativeText style={styles.attachText}>{label}</NativeText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.sm },
  hint: { ...typography.caption, color: colors.textSecondary },
  file: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    minHeight: controlHeight.row,
    paddingHorizontal: spacing.md2,
    borderRadius: radius.sm,
    backgroundColor: colors.white,
  },
  fileName: { ...typography.rowTitle, color: colors.text, flex: 1 },
  code: {
    gap: spacing.xs,
    alignItems: "flex-start",
    padding: spacing.md,
    borderRadius: radius.sm,
    backgroundColor: colors.accentTint,
  },
  codeText: { ...typography.label, color: colors.accentDark },
  attach: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  attachButton: {
    flexGrow: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    minHeight: controlHeight.tall,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.sm,
    borderWidth: borderWidth.strong,
    borderStyle: "dashed",
    borderColor: colors.borderInput,
  },
  attachText: { ...typography.label, color: colors.textBody },
});
