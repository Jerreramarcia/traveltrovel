import { colors, Icon, iconSize, radius, spacing, typography } from "@app/ui";
import NetInfo from "@react-native-community/netinfo";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text as NativeText, View } from "react-native";
import { showNetwork } from "./network";

// Piezas del boceto SinConexion (vista «Hoy» sin red). Las pantallas de otras features las reciben
// por props desde la ruta, sin conocer esta feature.

/** Fila de algo guardado en el móvil: hora, nombre, «Guardado» y la marca. */
export function SavedRow({ time, title }: { time: string; title: string }) {
  const { t } = useTranslation();
  const saved = t("sinconexion.saved");
  return (
    <View
      accessible
      accessibilityLabel={[time, title, saved].filter((part) => part !== "").join(", ")}
      style={styles.row}
    >
      <NativeText style={styles.time}>{time}</NativeText>
      <View style={styles.rowText}>
        <NativeText style={styles.title}>{title}</NativeText>
        <NativeText style={styles.saved}>{saved}</NativeText>
      </View>
      <Icon name="check" size={iconSize.text} color={colors.accent} />
    </View>
  );
}

/**
 * «Con conexión»: lo que necesita red (el mapa en directo y las rutas a pie). `children` añade más
 * líneas (p. ej. los gastos que se sincronizarán al volver).
 */
export function OnlineOnlyCard({ children }: { children?: ReactNode }) {
  const { t } = useTranslation();
  return (
    <View style={styles.section}>
      <NativeText style={styles.label}>{t("sinconexion.onlineOnly.title")}</NativeText>
      <View style={styles.card}>
        <OnlineOnlyLine icon={<Icon name="map" size={iconSize.row} color={colors.accent} />}>
          {t("sinconexion.onlineOnly.map")}
        </OnlineOnlyLine>
        {children}
      </View>
    </View>
  );
}

/** Una línea de la tarjeta «Con conexión»: icono y texto. */
export function OnlineOnlyLine({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <View style={styles.line}>
      {icon}
      <NativeText style={styles.lineText}>{children}</NativeText>
    </View>
  );
}

/** «Reintentar»: vuelve a preguntar por la red; si ha vuelto, lo que esperaba se recarga solo. */
export async function retryNetwork(): Promise<void> {
  showNetwork(await NetInfo.refresh());
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    padding: spacing.sm2,
    borderRadius: radius.sm,
    backgroundColor: colors.white,
  },
  time: {
    ...typography.captionTinyStrong,
    color: colors.accent,
    width: spacing.xl * 2 - spacing.xs,
  },
  rowText: { flex: 1, minWidth: 0 },
  title: { ...typography.bodyStrong, color: colors.text },
  saved: { ...typography.captionSmall, color: colors.textSecondary },
  section: { gap: spacing.sm },
  label: { ...typography.labelSmall, color: colors.textSecondary, marginTop: spacing.xs },
  card: {
    gap: spacing.md,
    padding: spacing.md2,
    borderRadius: radius.sm,
    backgroundColor: colors.white,
  },
  line: { flexDirection: "row", alignItems: "flex-start", gap: spacing.md },
  lineText: { ...typography.bodySmall, color: colors.text, flex: 1 },
});
