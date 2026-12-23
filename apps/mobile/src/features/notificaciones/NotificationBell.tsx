import { borderWidth, CircleIconButton, colors, iconSize } from "@app/ui";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import { useRefetchOnFocus } from "../../lib/refresh";
import { useUnreadCount } from "./useNotifications";

/**
 * Campana de la cabecera de Descubrir (boceto): lleva el punto rojo si hay avisos sin leer y abre
 * `/notificaciones`. Si el contador falla queda como una campana sin punto.
 */
export function NotificationBell() {
  const { t } = useTranslation();
  const router = useRouter();
  const unread = useUnreadCount();
  // Al volver de los avisos (ya marcados) o de otra pantalla: sin tiempo real, se pide al volver.
  useRefetchOnFocus(() => unread.refetch({ cancelRefetch: false }));
  const count = unread.data?.count ?? 0;
  return (
    <View>
      <CircleIconButton
        icon="bell"
        glyphSize={iconSize.row}
        accessibilityLabel={
          count > 0 ? t("notificaciones.bell.unread", { count }) : t("notificaciones.bell.label")
        }
        onPress={() => {
          router.push("/notificaciones");
        }}
      />
      {count > 0 ? (
        <View testID="notification-dot" pointerEvents="none" style={styles.dot} />
      ) : null}
    </View>
  );
}

// Punto del boceto: 9 de diámetro con 2 de borde blanco, a 10 de arriba y 11 de la derecha.
const DOT = 9 + 2 * borderWidth.mark;

const styles = StyleSheet.create({
  dot: {
    position: "absolute",
    top: 10,
    right: 11,
    width: DOT,
    height: DOT,
    borderRadius: DOT / 2,
    backgroundColor: colors.danger,
    borderColor: colors.white,
    borderWidth: borderWidth.mark,
  },
});
