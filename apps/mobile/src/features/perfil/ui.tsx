import {
  borderWidth,
  Button,
  colors,
  controlHeight,
  Icon,
  type IconName,
  iconSize,
  radius,
  spacing,
  Text,
  typography,
} from "@app/ui";
import { useRouter } from "expo-router";
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text as NativeText, View } from "react-native";
import { AuthScreen, FieldError, SessionGuard } from "../identidad";
import type { Profile } from "./api";
import { useProfile } from "./useProfile";

/** Pantalla privada: sin sesión lleva a Entrar. */
export function PrivateScreen({ children }: { children: ReactNode }) {
  return <SessionGuard redirectTo="/entrar">{children}</SessionGuard>;
}

type FrameProps = {
  title: string;
  /** Texto de la fila superior, junto al círculo de volver; por defecto el título. */
  label?: string;
  subtitle?: string;
  /** Icono en círculo sobre el título: pantallas de estado («Estamos preparando tus datos»). */
  badge?: IconName;
  /** Tamaño del título: 26 (por defecto) o 28. */
  titleSize?: "title" | "largeTitle";
  /** Barra inferior fija (botón principal). */
  footer?: ReactNode;
  /** Separación entre los elementos del contenido. */
  gap?: number;
};

/** Marco de las pantallas de Ajustes: fila superior con «Volver», título, contenido y barra inferior. */
export function SubScreen({
  title,
  label,
  subtitle,
  titleSize,
  footer,
  gap,
  badge,
  back = true,
  children,
}: FrameProps & {
  /** Sin círculo de volver (pantalla a la que no se vuelve: «Tu cuenta se ha eliminado»). */
  back?: boolean;
  children?: ReactNode;
}) {
  const router = useRouter();
  return (
    <AuthScreen
      title={title}
      label={label ?? title}
      {...(back
        ? {
            onBack: () => {
              router.back();
            },
          }
        : {})}
      {...(badge === undefined ? {} : { badge })}
      {...(subtitle === undefined ? {} : { subtitle })}
      {...(titleSize === undefined ? {} : { titleSize })}
      {...(footer === undefined ? {} : { footer })}
      {...(gap === undefined ? {} : { gap })}
    >
      {children}
    </AuthScreen>
  );
}

/**
 * Pinta `children` con el perfil cargado; mientras carga o si falla, un aviso con «Reintentar»
 * dentro del mismo marco. `children` devuelve la pantalla entera (con su `SubScreen`).
 */
export function WithProfile({
  children,
  ...frame
}: FrameProps & { children: (profile: Profile) => ReactNode }) {
  const { t } = useTranslation();
  const query = useProfile();
  if (query.data !== undefined) return <>{children(query.data)}</>;
  if (query.isError) {
    return (
      <SubScreen {...frame}>
        <Text variant="secondary">{t("settings.loadError")}</Text>
        <Button
          label={t("settings.retry")}
          variant="secondary"
          onPress={() => {
            void query.refetch();
          }}
        />
      </SubScreen>
    );
  }
  return (
    <SubScreen {...frame}>
      <Text variant="secondary">{t("settings.loading")}</Text>
    </SubScreen>
  );
}

type InfoItem = { icon: IconName; text: string; tone?: "accent" | "danger" };

/** Tarjeta blanca con filas de icono y texto («Tu perfil y tus ajustes.»). */
export function InfoList({ items }: { items: readonly InfoItem[] }) {
  return (
    <View style={styles.info}>
      {items.map((item) => (
        <View key={item.text} style={styles.infoRow}>
          <View style={styles.infoIcon}>
            <Icon
              name={item.icon}
              size={iconSize.row}
              color={item.tone === "danger" ? colors.danger : colors.accent}
            />
          </View>
          <NativeText style={styles.infoText}>{item.text}</NativeText>
        </View>
      ))}
    </View>
  );
}

type ChoiceOption<T extends string> = { value: T; label: string };

/** Pantalla de opciones excluyentes con «Guardar» en la barra inferior (Idioma, Moneda). */
export function ChoiceForm<T extends string>({
  options,
  initial,
  onSave,
  note,
  ...frame
}: FrameProps & {
  options: readonly ChoiceOption<T>[];
  initial: T;
  /** Devuelve un mensaje de error si no se pudo guardar; `null` si fue bien. */
  onSave: (value: T) => Promise<string | null>;
  note?: string;
}) {
  const { t } = useTranslation();
  const [selected, setSelected] = useState<T>(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <SubScreen
      {...frame}
      gap={spacing.sm}
      footer={
        <Button
          label={t("settings.save")}
          disabled={busy}
          onPress={() => {
            setBusy(true);
            setError(null);
            void onSave(selected)
              .then(setError)
              .finally(() => {
                setBusy(false);
              });
          }}
        />
      }
    >
      {options.map((option) => {
        const checked = option.value === selected;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="radio"
            accessibilityLabel={option.label}
            accessibilityState={{ checked, selected: checked }}
            onPress={() => {
              setSelected(option.value);
            }}
            style={styles.choice}
          >
            <View style={[styles.radio, checked && styles.radioChecked]}>
              {checked ? <View style={styles.radioDot} /> : null}
            </View>
            <NativeText style={styles.choiceLabel}>{option.label}</NativeText>
          </Pressable>
        );
      })}
      {error !== null ? <FieldError message={error} /> : null}
      {note !== undefined ? <Text variant="secondary">{note}</Text> : null}
    </SubScreen>
  );
}

// Radio de los bocetos: círculo de 22 con un punto de 12 al elegirlo.
const RADIO = 22;
const RADIO_DOT = 12;

const styles = StyleSheet.create({
  info: {
    backgroundColor: colors.white,
    borderRadius: radius.sm,
    padding: spacing.md2,
    gap: spacing.md,
  },
  infoRow: { flexDirection: "row", alignItems: "flex-start", gap: spacing.md },
  infoIcon: { marginTop: spacing.xxs },
  infoText: { ...typography.bodySmall, flex: 1, color: colors.text },
  choice: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    minHeight: controlHeight.default,
    paddingHorizontal: spacing.md2,
    backgroundColor: colors.white,
    borderRadius: radius.sm,
  },
  choiceLabel: { ...typography.bodyText, flex: 1, color: colors.text },
  radio: {
    width: RADIO,
    height: RADIO,
    borderRadius: RADIO / 2,
    borderWidth: borderWidth.strong,
    borderColor: colors.textSecondary,
    alignItems: "center",
    justifyContent: "center",
  },
  radioChecked: { borderColor: colors.accent },
  radioDot: {
    width: RADIO_DOT,
    height: RADIO_DOT,
    borderRadius: RADIO_DOT / 2,
    backgroundColor: colors.accent,
  },
});
