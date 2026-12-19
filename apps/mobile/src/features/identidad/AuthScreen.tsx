import { colors, fonts, spacing, Text } from "@app/ui";
import type { ReactNode } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text as NativeText,
  View,
} from "react-native";

type AuthScreenProps = { title: string; subtitle?: string; children: ReactNode };

/** Marco común de las pantallas de acceso: título, subtítulo y contenido que se desplaza. */
export function AuthScreen({ title, subtitle, children }: AuthScreenProps) {
  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      style={styles.flex}
    >
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        style={styles.flex}
      >
        <View style={styles.header}>
          <Text variant="heading">{title}</Text>
          {subtitle !== undefined ? <Text variant="secondary">{subtitle}</Text> : null}
        </View>
        {children}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

/** Texto pulsable de una línea («¿Olvidaste tu contraseña?», «Cambiar correo»…). */
export function TextAction({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={8}>
      <NativeText style={styles.action}>{label}</NativeText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.xl, gap: spacing.lg },
  header: { gap: spacing.sm },
  action: { fontFamily: fonts.body, fontSize: 15, fontWeight: "600", color: colors.accent },
});
