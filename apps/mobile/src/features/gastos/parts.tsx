import { colors, coverGradients, fonts, spacing, typography } from "@app/ui";
import type { TFunction } from "i18next";
import { StyleSheet, Text as NativeText, View } from "react-native";
import type { BalancePerson, ExpenseCategory } from "./api";

// Piezas comunes de las pantallas de gastos y saldos.

export const categoryLabel = (t: TFunction, category: ExpenseCategory): string =>
  t(`gastos.categories.${category}`);

/** Escriben (gastos y pagos) todos los roles menos «Solo ver»; la API decide, esto solo oculta. */
export const canWriteExpenses = (trip: { myRole: string }): boolean => trip.myRole !== "viewer";

// Marcas que rodean lo que va en negrita: no se pueden teclear, así que un nombre no las cuela.
const OPEN = "\u0001";
const CLOSE = "\u0002";
// eslint-disable-next-line no-control-regex -- son justo los caracteres de control que se quitan
const clean = (value: string) => value.replace(/[\u0001\u0002]/g, "");

/** Marca `value` para que `Rich` lo pinte en negrita: `t("clave", { name: bold(name) })`. */
export const bold = (value: string): string => `${OPEN}${clean(value)}${CLOSE}`;

/** Texto con partes en negrita, las marcadas por `rich`, dentro de un solo `Text`. */
export function Rich({ text, style }: { text: string; style: object }) {
  const parts = text.split(new RegExp(`${OPEN}(.*?)${CLOSE}`, "gu"));
  return (
    <NativeText style={style}>
      {parts.map((part, index) =>
        index % 2 === 1 ? (
          // Las partes impares son lo marcado. El orden nunca cambia: el índice es estable.
          <NativeText key={index} style={styles.bold}>
            {part}
          </NativeText>
        ) : (
          part
        ),
      )}
    </NativeText>
  );
}

/** Etiqueta en mayúsculas sobre un grupo de tarjetas («ÚLTIMOS GASTOS»). */
export function SectionLabel({ text }: { text: string }) {
  return (
    <NativeText accessibilityRole="header" style={styles.sectionLabel}>
      {text}
    </NativeText>
  );
}

/** Círculo de 48 con la inicial, el de la cabecera de Liquidar. */
export function BigAvatar({ name }: { name: string }) {
  const initial = name.trim().charAt(0).toLocaleUpperCase("es") || "?";
  return (
    <View style={styles.avatar}>
      <NativeText style={styles.avatarInitial}>{initial}</NativeText>
    </View>
  );
}

/** Quien paga y quien cobra, vistos desde `meId`. */
export type DebtView = "payee" | "payer" | "third";

export function debtView(meId: string | undefined, from: string, to: string): DebtView {
  if (meId !== undefined && to === meId) return "payee";
  if (meId !== undefined && from === meId) return "payer";
  return "third";
}

export const nameOf = (people: BalancePerson[], participantId: string): string =>
  people.find((person) => person.participantId === participantId)?.name ?? "";

const styles = StyleSheet.create({
  bold: { fontFamily: fonts.bodySemibold },
  sectionLabel: {
    ...typography.labelSmall,
    textTransform: "uppercase",
    color: colors.textSecondary,
  },
  avatar: {
    width: spacing.xl * 2,
    height: spacing.xl * 2,
    borderRadius: spacing.xl,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: coverGradients[4]?.[1] ?? colors.accent,
  },
  avatarInitial: {
    ...typography.avatarInitialSmall,
    fontSize: 22,
    lineHeight: 26,
    color: colors.white,
  },
});
