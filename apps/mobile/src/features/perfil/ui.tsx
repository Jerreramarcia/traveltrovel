import { Button, colors, fonts, radius, spacing, Text } from "@app/ui";
import { useRouter } from "expo-router";
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text as NativeText, View } from "react-native";
import { AuthScreen, FieldError, SessionGuard, TextAction } from "../identidad";
import type { Profile } from "./api";
import { useProfile } from "./useProfile";

/** Pantalla privada: sin sesión lleva a Entrar. */
export function PrivateScreen({ children }: { children: ReactNode }) {
  return <SessionGuard redirectTo="/entrar">{children}</SessionGuard>;
}

/** Marco de las pantallas de Ajustes: título, contenido y «Volver». */
export function SubScreen({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  return (
    <AuthScreen title={title} {...(subtitle === undefined ? {} : { subtitle })}>
      {children}
      <TextAction
        label={t("settings.back")}
        onPress={() => {
          router.back();
        }}
      />
    </AuthScreen>
  );
}

/** Pinta `children` con el perfil cargado; mientras carga o si falla, un aviso con «Reintentar». */
export function WithProfile({ children }: { children: (profile: Profile) => ReactNode }) {
  const { t } = useTranslation();
  const query = useProfile();
  if (query.data !== undefined) return <>{children(query.data)}</>;
  if (query.isError) {
    return (
      <View style={styles.status}>
        <Text variant="secondary">{t("settings.loadError")}</Text>
        <Button
          label={t("settings.retry")}
          variant="secondary"
          onPress={() => {
            void query.refetch();
          }}
        />
      </View>
    );
  }
  return <Text variant="secondary">{t("settings.loading")}</Text>;
}

export function SectionTitle({ children }: { children: string }) {
  return (
    <NativeText accessibilityRole="header" style={styles.section}>
      {children}
    </NativeText>
  );
}

/** Fila de Ajustes: etiqueta, valor opcional y flecha. */
export function SettingsRow({
  label,
  value,
  onPress,
}: {
  label: string;
  value?: string | undefined;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={value === undefined ? label : `${label}, ${value}`}
      onPress={onPress}
      style={styles.row}
    >
      <NativeText style={styles.rowLabel}>{label}</NativeText>
      {value !== undefined ? <NativeText style={styles.rowValue}>{value}</NativeText> : null}
      <NativeText style={styles.chevron}>›</NativeText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  status: { gap: spacing.md },
  choices: { gap: spacing.sm },
  rowChecked: { borderColor: colors.accent, backgroundColor: colors.accentLight },
  tick: { fontSize: 18, fontWeight: "700", color: colors.accent },
  section: {
    fontFamily: fonts.body,
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 0.8,
    color: colors.textSecondary,
    marginTop: spacing.sm,
  },
  row: {
    minHeight: 52,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: "#FFFFFF",
  },
  rowLabel: { flex: 1, fontFamily: fonts.body, fontSize: 16, color: colors.text },
  rowValue: { fontFamily: fonts.body, fontSize: 14, color: colors.textSecondary },
  chevron: { fontSize: 20, color: colors.textSecondary },
});

type ChoiceOption<T extends string> = { value: T; label: string };

/** Lista de opciones excluyentes con «Guardar» (Idioma, Moneda). */
export function ChoiceForm<T extends string>({
  options,
  initial,
  onSave,
}: {
  options: readonly ChoiceOption<T>[];
  initial: T;
  /** Devuelve un mensaje de error si no se pudo guardar; `null` si fue bien. */
  onSave: (value: T) => Promise<string | null>;
}) {
  const { t } = useTranslation();
  const [selected, setSelected] = useState<T>(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <View style={styles.choices}>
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
            style={[styles.row, checked && styles.rowChecked]}
          >
            <NativeText style={styles.rowLabel}>{option.label}</NativeText>
            {checked ? <NativeText style={styles.tick}>✓</NativeText> : null}
          </Pressable>
        );
      })}
      {error !== null ? <FieldError message={error} /> : null}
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
    </View>
  );
}
