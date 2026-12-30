import {
  borderWidth,
  colors,
  coverGradientFor,
  coverGradientPoints,
  Icon,
  iconSize,
  radius,
  spacing,
  StatusBadge,
  typography,
} from "@app/ui";
import { LinearGradient } from "expo-linear-gradient";
import { useTranslation } from "react-i18next";
import { Image, Pressable, StyleSheet, Text as NativeText, View } from "react-native";
import { Checkbox, FieldError } from "../../../ui";
import { useSession } from "../../identidad";
import { planMediaUri } from "../api";
import type { MyPlan } from "../publish/api";
import { badgeOf } from "./state";

/**
 * Una imagen del plan sobre su degradado. Va con la sesión: la de una versión sin aprobar solo la
 * ve su autor.
 */
export function PlanImage({
  planId,
  mediaId,
  video = false,
  size,
  label,
}: {
  planId: string;
  mediaId: string | null;
  video?: boolean;
  size: number;
  label?: string;
}) {
  const { session } = useSession();
  return (
    <View
      style={[styles.image, { width: size, height: size }]}
      {...(label === undefined ? {} : { accessible: true, accessibilityLabel: label })}
    >
      <LinearGradient
        colors={coverGradientFor(mediaId ?? planId)}
        start={coverGradientPoints.start}
        end={coverGradientPoints.end}
        style={StyleSheet.absoluteFill}
      />
      {mediaId === null ? null : (
        <Image
          accessibilityIgnoresInvertColors
          source={{
            uri: planMediaUri(planId, mediaId, video ? "portada" : "miniatura"),
            headers: { Authorization: `Bearer ${session?.accessToken ?? ""}` },
          }}
          resizeMode="cover"
          style={StyleSheet.absoluteFill}
        />
      )}
    </View>
  );
}

/** Portada, título, una línea y el estado: la fila de «Mis planes» y la cabecera del rechazo. */
export function PlanRow({ plan, line, size }: { plan: MyPlan; line: string; size: number }) {
  const { t } = useTranslation();
  const badge = badgeOf(t, plan);
  return (
    <View style={styles.row}>
      <PlanImage
        planId={plan.id}
        mediaId={plan.cover?.id ?? null}
        video={plan.cover?.kind === "video"}
        size={size}
      />
      <View style={styles.texts}>
        <NativeText style={styles.title}>{plan.title}</NativeText>
        <NativeText style={styles.line}>{line}</NativeText>
      </View>
      {/* En su caja, para que quede centrada en la fila. */}
      <View>
        <StatusBadge label={badge.label} tone={badge.tone} />
      </View>
    </View>
  );
}

/** Por qué no se ha podido hacer la acción. */
export function ActionError({ status }: { status: number | null }) {
  const { t } = useTranslation();
  if (status === null) return null;
  return (
    <FieldError
      message={t(status === 0 ? "planes.mine.errorOffline" : "planes.mine.errorAction")}
    />
  );
}

/**
 * Un punto de la corrección (boceto CorregirUnico): su marca, qué es y dónde. Sin `onPress` ya no
 * hay a dónde ir; con `onReviewed` lleva la casilla «Lo he revisado».
 */
export function FixPointRow({
  title,
  subtitle,
  done,
  disabled = false,
  onPress,
  onReviewed,
}: {
  title: string;
  subtitle: string;
  done: boolean;
  disabled?: boolean;
  onPress?: (() => void) | undefined;
  onReviewed?: ((value: boolean) => void) | undefined;
}) {
  const { t } = useTranslation();
  const label = `${title}, ${subtitle}`;
  return (
    <View style={styles.point}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={done ? `${label}, ${t("planes.mine.fix.doneHint")}` : label}
        accessibilityState={{ disabled: disabled || onPress === undefined }}
        disabled={disabled || onPress === undefined}
        onPress={onPress}
        style={styles.pointRow}
      >
        <View style={[styles.mark, done ? styles.markDone : styles.markPending]}>
          {done ? <Icon name="check" size={iconSize.action} color={colors.accent} /> : null}
        </View>
        <View style={styles.texts}>
          <NativeText style={styles.title}>{title}</NativeText>
          <NativeText style={styles.line}>{subtitle}</NativeText>
        </View>
        {done ? <NativeText style={styles.done}>{t("planes.mine.fix.done")}</NativeText> : null}
        {onPress === undefined ? null : (
          <Icon name="chevron-right" size={iconSize.action} color={colors.textSecondary} />
        )}
      </Pressable>
      {onReviewed === undefined ? null : (
        <Checkbox
          label={`${t("planes.mine.fix.reviewed")}: ${title}`}
          checked={done}
          onChange={onReviewed}
        >
          {t("planes.mine.fix.reviewed")}
        </Checkbox>
      )}
    </View>
  );
}

// Marca de cada punto (28 en el boceto) y alto mínimo de su fila (60).
const MARK = 28;
const POINT = 60;

const styles = StyleSheet.create({
  point: {
    backgroundColor: colors.white,
    borderRadius: radius.chip,
    paddingHorizontal: spacing.md,
  },
  pointRow: {
    minHeight: POINT,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    paddingVertical: spacing.sm2,
  },
  mark: {
    width: MARK,
    height: MARK,
    borderRadius: MARK / 2,
    alignItems: "center",
    justifyContent: "center",
  },
  markDone: { backgroundColor: colors.accentLight },
  markPending: { borderWidth: borderWidth.strong, borderColor: colors.borderInput },
  done: {
    ...typography.captionTinyStrong,
    color: colors.accent,
    backgroundColor: colors.accentLight,
    borderRadius: radius.chip,
    paddingVertical: spacing.xxs,
    paddingHorizontal: spacing.sm2,
    overflow: "hidden",
  },
  image: { borderRadius: radius.input - 2, overflow: "hidden" },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  texts: { flex: 1, minWidth: 0 },
  title: { ...typography.rowTitle, color: colors.text },
  line: { ...typography.captionSmall, color: colors.textSecondary },
});
