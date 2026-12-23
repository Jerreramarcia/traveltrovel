import { Button, colors, type IconName, spacing, typography, useTabBarClearance } from "@app/ui";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, StyleSheet, Text as NativeText, View } from "react-native";
import { AuthScreen } from "../../ui";

export type StateAction = { label: string; onPress: () => void };

export type StateScreenProps = {
  /** `error`: algo falló en el servidor; `offline`: sin red; `success`: hecho; `loading`: cargando. */
  kind: "error" | "success" | "loading" | "offline";
  /** Sustituye al título genérico del tipo. */
  title?: string;
  /** Sustituye al texto genérico del tipo. */
  message?: string;
  /** «Reintentar» en `error` y `offline`; «Continuar» en `success` (los textos se pueden cambiar). */
  primary?: StateAction;
  secondary?: StateAction;
  /** Pantalla de una barra de pestañas: los botones quedan por encima de la cápsula flotante. */
  tabs?: boolean;
};

const BADGES: Record<
  Exclude<StateScreenProps["kind"], "loading">,
  { icon: IconName; tone: "accent" | "danger" }
> = {
  error: { icon: "alert-triangle", tone: "danger" },
  offline: { icon: "alert-triangle", tone: "danger" },
  success: { icon: "check", tone: "accent" },
};

/** Estados genéricos a pantalla completa: error, éxito, cargando y sin conexión (boceto «Error»). */
export function StateScreen({
  kind,
  title,
  message,
  primary,
  secondary,
  tabs = false,
}: StateScreenProps) {
  const { t } = useTranslation();
  const clearance = useTabBarClearance();
  if (kind === "loading") {
    return (
      <View style={styles.loading} accessibilityLiveRegion="polite">
        <ActivityIndicator color={colors.accent} />
        <NativeText style={styles.loadingText}>{t("state.loading")}</NativeText>
      </View>
    );
  }
  const copy = {
    error: { title: t("state.errorTitle"), body: t("state.errorBody") },
    offline: { title: t("state.offlineTitle"), body: t("state.offlineBody") },
    success: { title: t("state.successTitle"), body: t("state.successBody") },
  }[kind];
  const badge = BADGES[kind];
  const buttons =
    primary !== undefined || secondary !== undefined ? (
      <>
        {primary !== undefined ? <Button label={primary.label} onPress={primary.onPress} /> : null}
        {secondary !== undefined ? (
          <Button label={secondary.label} variant="secondary" onPress={secondary.onPress} />
        ) : null}
      </>
    ) : undefined;
  // El pie ya deja `spacing.lg` abajo: se suma lo que falta hasta librar la cápsula.
  const footer =
    tabs && buttons !== undefined ? (
      <View testID="state-footer" style={{ paddingBottom: clearance - spacing.lg }}>
        {buttons}
      </View>
    ) : (
      buttons
    );
  return (
    <View style={styles.screen} accessibilityLiveRegion="polite">
      <AuthScreen
        label={kind === "success" ? t("state.successBadge") : t("state.errorBadge")}
        title={title ?? copy.title}
        subtitle={message ?? copy.body}
        badge={badge.icon}
        badgeTone={badge.tone}
        footer={footer}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  loading: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.md,
    backgroundColor: colors.background,
  },
  loadingText: { ...typography.secondary, color: colors.textSecondary },
});
