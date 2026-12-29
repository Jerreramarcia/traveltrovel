import { borderWidth, colors, Icon, spacing, typography } from "@app/ui";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text as NativeText, View } from "react-native";
import type { Place, Stop } from "./api";
import { formatTravel } from "./format";
import { openDirections } from "./openInMaps";

/**
 * Tramo entre dos paradas del Plan (boceto TimelineFoto): la nota del autor del plan, si la hay,
 * lo que la app calcula («≈ 2,7 km · 34 min a pie») y «Cómo ir», que abre la ruta en transporte
 * público en la app de mapas. No inventa líneas ni horarios.
 */
export function LegRow({
  travel,
  travelNote,
  from,
  to,
}: {
  travel: Stop["travelFromPrevious"];
  /** Un viaje guardado en el móvil antes de la fase 6c no la trae (`undefined`). */
  travelNote?: string | null | undefined;
  from: Pick<Place, "lat" | "lng">;
  to: Pick<Place, "name" | "lat" | "lng">;
}) {
  const { t } = useTranslation();
  const [failed, setFailed] = useState(false);
  const open = () => {
    setFailed(false);
    openDirections({ lat: from.lat, lng: from.lng }, { lat: to.lat, lng: to.lng }, "transit").catch(
      () => {
        setFailed(true);
      },
    );
  };
  return (
    <View style={styles.leg}>
      {!travelNote ? null : <NativeText style={styles.note}>{travelNote}</NativeText>}
      <View style={styles.row}>
        <NativeText style={styles.travel}>{travel === null ? "" : formatTravel(travel)}</NativeText>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("viajes.timeline.howToGetTo", { name: to.name })}
          hitSlop={{ top: spacing.xxs, bottom: spacing.xxs }}
          onPress={open}
          style={styles.action}
        >
          <NativeText style={styles.actionText}>{t("viajes.timeline.howToGet")}</NativeText>
          <Icon name="chevron-right" size={CHEVRON} color={colors.accent} />
        </Pressable>
      </View>
      {failed ? (
        <NativeText accessibilityLiveRegion="polite" style={styles.error}>
          {t("viajes.timeline.mapsError")}
        </NativeText>
      ) : null}
    </View>
  );
}

// Medidas del boceto: la línea de puntos cae bajo el centro de la miniatura (60 / 2 - 1) y el texto
// del tramo empieza donde el de la parada (60 + 14).
const LINE_LEFT = 29;
const TEXT_LEFT = 43;
const CHEVRON = 14;
// «Cómo ir» mide 40 de alto; con `hitSlop` su zona táctil llega a 44.
const ACTION_HEIGHT = 40;

export const styles = StyleSheet.create({
  leg: {
    marginLeft: LINE_LEFT,
    paddingLeft: TEXT_LEFT,
    borderLeftWidth: borderWidth.mark,
    borderLeftColor: colors.borderStrong,
    borderStyle: "dotted",
  },
  note: { ...typography.captionSmall, color: colors.textBody, paddingTop: spacing.xs },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.sm2 },
  travel: { ...typography.captionSmall, flex: 1, color: colors.textSecondary },
  action: {
    minHeight: ACTION_HEIGHT,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
  },
  actionText: { ...typography.captionStrong, color: colors.accent },
  error: { ...typography.captionSmall, color: colors.danger, paddingBottom: spacing.xs },
});
