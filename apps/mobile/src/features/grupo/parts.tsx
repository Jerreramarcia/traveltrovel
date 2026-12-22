import {
  borderWidth,
  colors,
  controlHeight,
  coverGradients,
  fonts,
  hitSlopTo44,
  radius,
  spacing,
  typography,
} from "@app/ui";
import type { TFunction } from "i18next";
import { Pressable, StyleSheet, Text as NativeText, View } from "react-native";
import { TextAction } from "../../ui";
import type { InvitableRole, Traveler } from "./api";

// Piezas comunes de las pantallas del grupo: avatar con inicial, nombre del rol y el selector
// de rol (solo Viajero y Solo ver: «Solo gastos» es de otra fase).

export const INVITABLE_ROLES: readonly InvitableRole[] = ["traveler", "viewer"];

/** Nombre del rol de un miembro tal como se lee en la lista. */
export function roleLabel(t: TFunction, role: Traveler["role"]): string {
  return t(`grupo.roles.${role}`);
}

// Colores de los avatares de los demás miembros: los oscuros de las portadas (morado, teja,
// azul y verde), en los que la inicial blanca se lee bien.
const AVATAR_COLORS = [4, 0, 3, 1].map((index) => coverGradients[index]?.[1] ?? colors.accent);

function hash(text: string): number {
  let value = 0;
  for (let i = 0; i < text.length; i += 1) value = (value * 31 + text.charCodeAt(i)) >>> 0;
  return value;
}

/** Color del avatar: tú en verde, sin cuenta en ocre, pendiente en gris y el resto por su id. */
export function avatarColor(person: {
  id: string;
  isMe?: boolean;
  role?: Traveler["role"] | "pending";
}): string {
  if (person.isMe === true) return colors.accent;
  if (person.role === "guest") return colors.warning;
  if (person.role === "pending") return colors.textSecondary;
  return AVATAR_COLORS[hash(person.id) % AVATAR_COLORS.length] ?? colors.accent;
}

/** Círculo con la inicial: 32 en la ficha y 40 en la pantalla de invitar. */
export function Avatar({
  name,
  color,
  size = "small",
}: {
  name: string;
  color: string;
  size?: "small" | "large";
}) {
  const initial = name.trim().charAt(0).toLocaleUpperCase("es") || "?";
  return (
    <View
      style={[
        styles.avatar,
        size === "large" ? styles.avatarLarge : styles.avatarSmall,
        { backgroundColor: color },
      ]}
    >
      <NativeText style={size === "large" ? styles.initialLarge : styles.initialSmall}>
        {initial}
      </NativeText>
    </View>
  );
}

/** Píldoras para elegir rol (40 de alto, zona táctil de 44). */
export function RoleChips({
  t,
  selected,
  onSelect,
  labelFor,
  disabled = false,
}: {
  t: TFunction;
  selected: InvitableRole;
  onSelect: (role: InvitableRole) => void;
  /** Etiqueta para el lector de pantalla cuando el texto se repite en la pantalla. */
  labelFor?: (role: InvitableRole) => string;
  disabled?: boolean;
}) {
  const slop = hitSlopTo44(controlHeight.compact);
  return (
    <View style={styles.chips}>
      {INVITABLE_ROLES.map((role) => {
        const active = role === selected;
        const label = roleLabel(t, role);
        return (
          <Pressable
            key={role}
            accessibilityRole="button"
            accessibilityLabel={labelFor?.(role) ?? label}
            accessibilityState={{ selected: active, disabled }}
            disabled={disabled}
            hitSlop={{ top: slop, bottom: slop }}
            onPress={() => {
              onSelect(role);
            }}
            style={[styles.chip, active ? styles.chipActive : styles.chipIdle]}
          >
            <NativeText style={[styles.chipLabel, active && styles.chipLabelActive]}>
              {label}
            </NativeText>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Cabecera de sección en mayúsculas («VIAJEROS · 3 + 1 PENDIENTE»). */
export function SectionLabel({ text }: { text: string }) {
  return (
    <NativeText accessibilityRole="header" style={styles.sectionLabel}>
      {text}
    </NativeText>
  );
}

/** Aviso de una consulta del grupo que falló, con «Reintentar». */
export function QueryErrorCard({
  t,
  message,
  onRetry,
}: {
  t: TFunction;
  message: string;
  onRetry: () => void;
}) {
  return (
    <View style={styles.errorCard}>
      <NativeText accessibilityRole="alert" style={styles.errorText}>
        {message}
      </NativeText>
      <TextAction size="small" label={t("grupo.section.retry")} onPress={onRetry} />
    </View>
  );
}

// Avatares de los bocetos: 32 con la inicial a 14 (ficha) y 40 con la inicial a 18 (invitar).
const AVATAR_SMALL = 32;
const AVATAR_LARGE = 40;

const styles = StyleSheet.create({
  avatar: { alignItems: "center", justifyContent: "center" },
  avatarSmall: { width: AVATAR_SMALL, minHeight: AVATAR_SMALL, borderRadius: AVATAR_SMALL / 2 },
  avatarLarge: { width: AVATAR_LARGE, minHeight: AVATAR_LARGE, borderRadius: AVATAR_LARGE / 2 },
  initialSmall: { ...typography.label, color: colors.white },
  initialLarge: {
    fontFamily: fonts.bodySemibold,
    fontSize: 18,
    lineHeight: 22,
    color: colors.white,
  },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  chip: {
    minHeight: controlHeight.compact,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.chip,
    alignItems: "center",
    justifyContent: "center",
  },
  chipActive: { backgroundColor: colors.text },
  chipIdle: {
    backgroundColor: colors.white,
    borderWidth: borderWidth.thin,
    borderColor: colors.border,
  },
  chipLabel: { ...typography.label, color: colors.text },
  chipLabelActive: { color: colors.white },
  errorCard: {
    gap: spacing.xs,
    alignItems: "flex-start",
    backgroundColor: colors.white,
    borderRadius: radius.sm,
    padding: spacing.md,
  },
  errorText: { ...typography.caption, color: colors.textSecondary },
  sectionLabel: {
    ...typography.labelSmall,
    color: colors.textSecondary,
    textTransform: "uppercase",
  },
});
