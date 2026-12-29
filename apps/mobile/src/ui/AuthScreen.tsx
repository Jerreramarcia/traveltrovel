import {
  borderWidth,
  colors,
  controlHeight,
  hitSlopTo44,
  IconBadge,
  type IconName,
  ScreenHeader,
  type ScreenHeaderProps,
  spacing,
  typography,
  opacity,
} from "@app/ui";
import type { ReactElement, ReactNode, Ref } from "react";
import { useTranslation } from "react-i18next";
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  type RefreshControlProps,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  Text as NativeText,
  View,
} from "react-native";

type AuthScreenProps = {
  title?: string;
  /** Cabecera a todo el ancho sobre el contenido (Entrar). */
  hero?: ReactNode;
  subtitle?: ReactNode;
  /** `muted` es el gris de primeros pasos; `body` el de las demás pantallas. */
  subtitleTone?: "body" | "muted";
  children?: ReactNode;
  /** Etiqueta de la fila superior («Crear cuenta»). Con `onBack` lleva el círculo de volver. */
  label?: string;
  onBack?: () => void;
  /** La etiqueta en gris pequeño aunque no haya `title` (la pantalla pinta su título abajo). */
  plainLabel?: boolean;
  /** Barra inferior fija (botón principal): se queda sobre el teclado. */
  footer?: ReactNode;
  /** Icono en círculo sobre el título: pantallas de estado («Revisa tu correo»). */
  badge?: IconName;
  /** Color del círculo: verde (por defecto), rojo (eliminar) u ocre (invitación caducada). */
  badgeTone?: "accent" | "danger" | "warning";
  /** Con `badge`, `top` deja el contenido arriba (confirmaciones largas) en vez de centrarlo. */
  anchor?: "center" | "top";
  /** Acción de la fila superior, a la derecha (Editar). */
  action?: ScreenHeaderProps["action"];
  /** A la derecha del título (la cámara de «Añadir»). */
  titleAccessory?: ReactNode;
  /** Tamaño del título: 26 (por defecto), 28 o 30. */
  titleSize?: "title" | "largeTitle" | "display" | "headline";
  /** Separación entre los elementos del contenido. */
  gap?: number;
  /** «Deslizar para recargar» del contenido que se desplaza. */
  refreshControl?: ReactElement<RefreshControlProps>;
  /** Aviso bajo la fila superior, antes del título (sin conexión). */
  notice?: ReactNode;
  /** Aviso fijo bajo la fila superior: no se va al desplazar (la cola de subidas). */
  pinned?: ReactNode;
  /** El contenido que se desplaza, para llevar a un campo («Te falta»). */
  scrollRef?: Ref<ScrollViewInstance>;
};

/** Marco común de las pantallas de acceso: título, subtítulo y contenido que se desplaza. */
export function AuthScreen({
  title,
  hero,
  subtitle,
  subtitleTone = "body",
  children,
  label,
  onBack,
  plainLabel = false,
  footer,
  badge,
  badgeTone = "accent",
  anchor = "center",
  action,
  titleAccessory,
  titleSize = "title",
  gap = spacing.lg,
  refreshControl,
  notice,
  pinned,
  scrollRef,
}: AuthScreenProps) {
  const { t } = useTranslation();
  const centered = badge !== undefined;
  const hasHeader = label !== undefined || onBack !== undefined;
  const heading =
    title === undefined ? null : (
      <View style={[styles.header, centered && styles.headerCentered]}>
        <NativeText
          accessibilityRole="header"
          style={[styles.title, typography[titleSize], centered && styles.textCentered]}
        >
          {title}
        </NativeText>
        {subtitle !== undefined ? (
          <NativeText
            style={[
              centered ? styles.subtitleCentered : styles.subtitle,
              subtitleTone === "muted" && styles.subtitleMuted,
              centered && styles.textCentered,
            ]}
          >
            {subtitle}
          </NativeText>
        ) : null}
      </View>
    );
  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      style={styles.flex}
    >
      {hasHeader ? (
        <View style={styles.top}>
          <ScreenHeader
            title={label ?? ""}
            plainTitle={plainLabel || title !== undefined}
            backLabel={t("settings.back")}
            {...(action === undefined ? {} : { action })}
            {...(onBack === undefined ? {} : { onBack })}
          />
        </View>
      ) : null}
      {pinned}
      <ScrollView
        {...(scrollRef === undefined ? {} : { ref: scrollRef })}
        contentContainerStyle={centered && anchor === "center" ? styles.centered : undefined}
        keyboardShouldPersistTaps="handled"
        {...(refreshControl === undefined ? {} : { refreshControl })}
        style={styles.flex}
      >
        {hero}
        <View style={[styles.inner, hasHeader && styles.innerBelowHeader]}>
          {notice}
          {centered ? (
            <View style={[styles.badge, anchor === "top" && styles.badgeTop]}>
              <IconBadge icon={badge} tone={badgeTone} />
            </View>
          ) : null}
          {title === undefined ? null : titleAccessory === undefined ? (
            heading
          ) : (
            <View style={styles.titleRow}>
              <View style={styles.titleText}>{heading}</View>
              {titleAccessory}
            </View>
          )}
          {children !== undefined ? <View style={{ gap }}>{children}</View> : null}
        </View>
      </ScrollView>
      {footer !== undefined ? <View style={styles.footer}>{footer}</View> : null}
    </KeyboardAvoidingView>
  );
}

type TextActionProps = {
  label: string;
  onPress: () => void;
  /** Tamaño de la letra: 15 (por defecto), 14 o 13. */
  size?: "body" | "label" | "small";
  /** Fila de 44 de alto con el texto centrado («Explorar planes sin cuenta»). */
  block?: boolean;
  tone?: "accent" | "muted";
  disabled?: boolean;
  /** Lo que lee el lector de pantalla además de la etiqueta (por qué está desactivado). */
  hint?: string;
};

const actionTypography = {
  body: typography.bodyStrong,
  label: typography.label,
  small: typography.labelSmall,
} as const;

// Zona táctil vertical hasta los 44 mínimos, sin cambiar el aspecto del texto.
export const actionHitSlop = (size: keyof typeof actionTypography) => {
  const slop = hitSlopTo44(actionTypography[size].lineHeight);
  return { top: slop, bottom: slop };
};

/** Texto pulsable de una línea («¿Olvidaste tu contraseña?», «Cambiar correo»…). */
export function TextAction({
  label,
  onPress,
  size = "body",
  block = false,
  tone = "accent",
  disabled = false,
  hint,
}: TextActionProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      {...(hint === undefined ? {} : { accessibilityHint: hint })}
      onPress={onPress}
      accessibilityState={{ disabled }}
      disabled={disabled}
      hitSlop={{ ...actionHitSlop(size), left: spacing.sm, right: spacing.sm }}
      style={block ? styles.block : undefined}
    >
      <NativeText
        style={[
          actionTypography[size],
          { color: tone === "accent" ? colors.accent : colors.textSecondary },
          disabled && styles.disabled,
        ]}
      >
        {label}
      </NativeText>
    </Pressable>
  );
}

/** «¿Ya tienes cuenta? Entrar»: frase corta con su acción, centrada. */
export function InlinePrompt({ text, action }: { text: string; action: TextActionProps }) {
  return (
    <View style={styles.prompt}>
      <NativeText style={styles.promptText}>{text}</NativeText>
      <TextAction size="label" {...action} />
    </View>
  );
}

const styles = StyleSheet.create({
  titleRow: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  titleText: { flex: 1 },
  disabled: { opacity: opacity.disabled },
  prompt: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.xs },
  promptText: { ...typography.secondary, color: colors.textBody },
  flex: { flex: 1, backgroundColor: colors.background },
  top: { paddingHorizontal: spacing.lg3, paddingTop: spacing.lg3 },
  inner: { padding: spacing.lg3, paddingBottom: spacing.xl },
  // Bajo la fila superior el título ya queda a su margen (14): sin el aire de arriba.
  innerBelowHeader: { paddingTop: 0 },
  centered: { flexGrow: 1, justifyContent: "center" },
  badge: { alignItems: "center", marginBottom: spacing.lg2 },
  badgeTop: { marginTop: spacing.sm2 },
  header: { gap: spacing.xs2, marginBottom: spacing.lg },
  headerCentered: { alignItems: "center", gap: spacing.sm, marginBottom: spacing.lg2 },
  title: { color: colors.text },
  subtitle: { ...typography.secondary, color: colors.textBody },
  subtitleCentered: { ...typography.bodyText, color: colors.textBody },
  subtitleMuted: { color: colors.textSecondary },
  textCentered: { textAlign: "center" },
  footer: {
    backgroundColor: colors.white,
    borderTopColor: colors.border,
    borderTopWidth: borderWidth.thin,
    paddingTop: spacing.md,
    paddingHorizontal: spacing.lg3,
    paddingBottom: spacing.lg,
    gap: spacing.sm,
  },
  block: {
    minHeight: controlHeight.min,
    alignItems: "center",
    justifyContent: "center",
  },
});
