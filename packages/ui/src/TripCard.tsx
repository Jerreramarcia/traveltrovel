import { LinearGradient } from "expo-linear-gradient";
import { Pressable, StyleSheet, Text as NativeText, View } from "react-native";
import { StatusBadge, type StatusTone } from "./StatusBadge";
import {
  colors,
  coverGradientFor,
  coverGradientPoints,
  coverScrim,
  layout,
  radius,
  spacing,
  typography,
} from "./tokens";

export type TripCardProps = {
  id: string;
  title: string;
  dates: string;
  subtitle?: string;
  badge?: { label: string; tone: StatusTone };
  // Sin `onPress` la tarjeta no es pulsable (la portada de la ficha del viaje).
  onPress?: () => void;
  accessibilityLabel?: string;
  testID?: string;
  // Portada baja de la ficha del viaje (116 en vez de 134).
  compact?: boolean;
};

const scrimStart = { x: 0, y: 0 } as const;
const scrimEnd = { x: 0, y: 1 } as const;

export function TripCard({
  id,
  title,
  dates,
  subtitle,
  badge,
  onPress,
  accessibilityLabel,
  testID,
  compact = false,
}: TripCardProps) {
  const content = (
    <>
      <LinearGradient
        colors={coverGradientFor(id)}
        start={coverGradientPoints.start}
        end={coverGradientPoints.end}
        style={styles.fill}
      />
      <LinearGradient
        colors={coverScrim}
        start={scrimStart}
        end={scrimEnd}
        style={compact ? styles.scrimCompact : styles.scrim}
      />
      <View style={styles.texts}>
        <NativeText numberOfLines={2} style={styles.title}>
          {title}
        </NativeText>
        <NativeText numberOfLines={1} style={styles.detail}>
          {dates}
        </NativeText>
        {subtitle ? (
          <NativeText numberOfLines={1} style={styles.detail}>
            {subtitle}
          </NativeText>
        ) : null}
      </View>
      {badge ? (
        <View style={styles.badge}>
          <StatusBadge label={badge.label} tone={badge.tone} />
        </View>
      ) : null}
    </>
  );
  const style = [styles.card, compact && styles.cardCompact];
  if (onPress === undefined) {
    return (
      <View testID={testID} style={style}>
        {content}
      </View>
    );
  }
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      style={style}
    >
      {content}
    </Pressable>
  );
}

export const styles = StyleSheet.create({
  card: {
    minHeight: layout.tripCard,
    borderRadius: radius.lg,
    overflow: "hidden",
    justifyContent: "flex-end",
    backgroundColor: colors.text,
  },
  cardCompact: { minHeight: layout.tripHero },
  fill: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 },
  // Capa oscura de la parte baja (83 de 134 en el boceto) sin altura fija: sigue a la tarjeta.
  scrim: { position: "absolute", left: 0, right: 0, bottom: 0, top: "38%" },
  // Igual con la portada baja: 71 de 116.
  scrimCompact: { position: "absolute", left: 0, right: 0, bottom: 0, top: "39%" },
  badge: { position: "absolute", top: spacing.sm2, right: spacing.sm2 },
  texts: {
    paddingHorizontal: spacing.md2,
    paddingBottom: spacing.sm2 + spacing.xxs,
    paddingTop: spacing.xl,
  },
  title: { ...typography.headline, color: colors.white },
  detail: {
    ...typography.captionSmall,
    color: colors.white,
    opacity: 0.92,
    marginTop: spacing.xxs,
  },
});
