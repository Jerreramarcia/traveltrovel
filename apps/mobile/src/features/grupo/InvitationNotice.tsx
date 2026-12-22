import {
  colors,
  coverGradientPoints,
  coverGradients,
  fonts,
  radius,
  spacing,
  typography,
} from "@app/ui";
import { LinearGradient } from "expo-linear-gradient";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text as NativeText, View } from "react-native";
import { formatDateRange } from "../viajes";
import { parseInvitationLink } from "./parseInvitationLink";
import { getPendingJoin } from "./pendingJoin";
import { useInvitationPreview } from "./useGroup";

// Miniatura de la portada en el aviso del boceto 85: 44 con radio 10.
const THUMB = 44;
const THUMB_RADIUS = 10;

/**
 * Aviso «Te unirás a …» sobre el formulario de crear cuenta (boceto 85). La invitación sale del
 * parámetro de la ruta o, si no viene, de la unión pendiente. Sin invitación no pinta nada.
 * Lleva su propio margen: va como cabecera del marco del acceso, fuera del relleno del contenido.
 */
export function InvitationNotice({ token }: { token?: string | undefined }) {
  const { t } = useTranslation();
  const valid = parseInvitationLink(token ?? getPendingJoin() ?? "");
  const preview = useInvitationPreview(valid ?? "", { enabled: valid !== null });
  if (valid === null || preview.data === undefined) return null;
  const { trip } = preview.data;
  return (
    <View style={styles.notice}>
      <LinearGradient
        colors={coverGradients[0] as [string, string]}
        {...coverGradientPoints}
        style={styles.thumb}
      />
      <NativeText style={styles.text}>
        <NativeText style={styles.strong}>
          {t("grupo.invitation.notice", { trip: trip.name })}
        </NativeText>
        {"\n"}
        {t("grupo.invitation.noticeBody", {
          name: preview.data.inviterFirstName,
          dates: formatDateRange(trip.startDate, trip.endDate),
        })}
      </NativeText>
    </View>
  );
}

const styles = StyleSheet.create({
  notice: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    backgroundColor: colors.accentLight,
    borderRadius: radius.sm,
    paddingVertical: spacing.sm2,
    paddingHorizontal: spacing.md,
    marginHorizontal: spacing.lg3,
    marginBottom: spacing.md2,
  },
  thumb: { width: THUMB, minHeight: THUMB, borderRadius: THUMB_RADIUS },
  text: { ...typography.bodySmall, color: colors.text, flex: 1 },
  strong: { fontFamily: fonts.bodySemibold },
});
