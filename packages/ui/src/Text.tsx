import type { ReactNode } from "react";
import { StyleSheet, Text as NativeText } from "react-native";
import { colors, typography } from "./tokens";

export type TextProps = {
  children: ReactNode;
  variant?: "body" | "heading" | "secondary";
};

export function Text({ children, variant = "body" }: TextProps) {
  return <NativeText style={styles[variant]}>{children}</NativeText>;
}

const styles = StyleSheet.create({
  body: { ...typography.body, color: colors.text },
  heading: { ...typography.heading, color: colors.text },
  secondary: { ...typography.secondary, color: colors.textSecondary },
});
