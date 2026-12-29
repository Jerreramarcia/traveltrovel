import {
  colors,
  coverGradientFor,
  coverGradientPoints,
  radius,
  spacing,
  StatusBadge,
  typography,
} from "@app/ui";
import { LinearGradient } from "expo-linear-gradient";
import { useTranslation } from "react-i18next";
import { Image, StyleSheet, Text as NativeText, View } from "react-native";
import { FieldError } from "../../../ui";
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

const styles = StyleSheet.create({
  image: { borderRadius: radius.input - 2, overflow: "hidden" },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  texts: { flex: 1, minWidth: 0 },
  title: { ...typography.rowTitle, color: colors.text },
  line: { ...typography.captionSmall, color: colors.textSecondary },
});
