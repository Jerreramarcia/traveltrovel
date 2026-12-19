import type { ReactNode } from "react";
import { StyleSheet, Text as NativeText } from "react-native";
import { colors, fonts } from "./tokens";

export type TextProps = {
  children: ReactNode;
  variant?: "body" | "heading" | "secondary";
};

export function Text({ children, variant = "body" }: TextProps) {
  return <NativeText style={styles[variant]}>{children}</NativeText>;
}

const styles = StyleSheet.create({
  body: { fontFamily: fonts.body, fontSize: 16, lineHeight: 24, color: colors.text },
  heading: { fontFamily: fonts.heading, fontSize: 24, lineHeight: 30, color: colors.text },
  secondary: { fontFamily: fonts.body, fontSize: 14, lineHeight: 20, color: colors.textSecondary },
});
