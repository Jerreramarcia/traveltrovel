import {
  colors,
  coverGradientFor,
  coverGradientPoints,
  hitSlopTo44,
  Icon,
  iconSize,
  radius,
  spacing,
  typography,
} from "@app/ui";
import type { TFunction } from "i18next";
import { LinearGradient } from "expo-linear-gradient";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text as NativeText, View } from "react-native";
import type { SavedListSummary, SavedPlace } from "./api";

const THUMB = 56;
const BADGE = 44;
const UNSAVE = 28;

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** «Gion · Mercado»: barrio y tipo de la parada guardada. */
export function placeDetail(place: Pick<SavedPlace, "kind" | "neighborhood">): string {
  return [place.neighborhood, capitalize(place.kind)].filter((part) => part !== "").join(" · ");
}

/** Fila de un lugar guardado (boceto GuardadosLugares): su degradado, nombre, barrio y tipo. */
export function PlaceRow({
  place,
  onPress,
  onUnsave,
}: {
  place: SavedPlace;
  onPress: () => void;
  onUnsave: () => void;
}) {
  const { t } = useTranslation();
  return (
    <View style={styles.row}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${place.name}, ${placeDetail(place)}`}
        onPress={onPress}
        style={styles.rowMain}
      >
        <LinearGradient
          colors={coverGradientFor(place.id)}
          start={coverGradientPoints.start}
          end={coverGradientPoints.end}
          style={styles.thumb}
        />
        <View style={styles.texts}>
          <NativeText numberOfLines={1} style={styles.name}>
            {place.name}
          </NativeText>
          <NativeText numberOfLines={1} style={styles.detail}>
            {placeDetail(place)}
          </NativeText>
        </View>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t("guardados.unsavePlace", { name: place.name })}
        onPress={onUnsave}
        hitSlop={hitSlopTo44(UNSAVE)}
        style={styles.unsave}
      >
        <Icon name="bookmark" size={iconSize.text} color={colors.accent} fill={colors.accent} />
      </Pressable>
      <Icon name="chevron-right" size={iconSize.action} color={colors.textSecondary} />
    </View>
  );
}

/** «5 elementos», «Vacía», y «De grupo» si la ve un grupo de viaje o «Pública» si es pública. */
export function listDetail(
  list: Pick<SavedListSummary, "itemCount" | "visibility">,
  t: TFunction,
): string {
  const items =
    list.itemCount === 0
      ? t("guardados.listCount.empty")
      : t("guardados.listCount.items", { count: list.itemCount });
  if (list.visibility === "trip") return t("guardados.listCount.group", { detail: items });
  if (list.visibility === "public") return t("guardados.listCount.public", { detail: items });
  return items;
}

/** Fila de una lista (boceto GuardadosListas): su icono, nombre y cuántas cosas lleva. */
export function ListRow({ list, onPress }: { list: SavedListSummary; onPress: () => void }) {
  const { t } = useTranslation();
  const detail = listDetail(list, t);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${list.name}, ${detail}`}
      onPress={onPress}
      style={styles.row}
    >
      <View style={styles.badge}>
        <Icon name="list" size={iconSize.back} color={colors.accent} />
      </View>
      <View style={styles.texts}>
        <NativeText numberOfLines={1} style={styles.name}>
          {list.name}
        </NativeText>
        <NativeText numberOfLines={1} style={styles.detail}>
          {detail}
        </NativeText>
      </View>
      <Icon name="chevron-right" size={iconSize.action} color={colors.textSecondary} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    minHeight: 44,
    backgroundColor: colors.white,
    borderRadius: radius.sm,
    padding: spacing.sm2,
    marginBottom: spacing.sm,
  },
  rowMain: { flex: 1, flexDirection: "row", alignItems: "center", gap: spacing.md },
  thumb: { width: THUMB, height: THUMB, borderRadius: spacing.sm2 },
  badge: {
    width: BADGE,
    height: BADGE,
    borderRadius: spacing.md,
    backgroundColor: colors.accentLight,
    alignItems: "center",
    justifyContent: "center",
  },
  texts: { flex: 1, minWidth: 0 },
  name: { ...typography.bodyStrong, color: colors.text },
  detail: { ...typography.captionSmall, color: colors.textSecondary },
  unsave: { width: UNSAVE, height: UNSAVE, alignItems: "center", justifyContent: "center" },
});

/**
 * Fila de un plan o lugar dentro de una lista: su degradado, título, detalle y «quitar». En una
 * lista pública no hay «quitar», y un lugar cuyo plan ya no se ve no se abre (sin `onPress`).
 */
export function ItemRow({
  id,
  title,
  detail,
  onPress,
  remove,
}: {
  id: string;
  title: string;
  detail: string;
  onPress?: () => void;
  remove?: { label: string; onPress: () => void };
}) {
  return (
    <View style={styles.row}>
      <Pressable
        {...(onPress === undefined
          ? {}
          : { accessibilityRole: "button" as const, accessibilityLabel: `${title}, ${detail}` })}
        disabled={onPress === undefined}
        onPress={onPress}
        style={styles.rowMain}
      >
        <LinearGradient
          colors={coverGradientFor(id)}
          start={coverGradientPoints.start}
          end={coverGradientPoints.end}
          style={styles.thumb}
        />
        <View style={styles.texts}>
          <NativeText numberOfLines={1} style={styles.name}>
            {title}
          </NativeText>
          <NativeText numberOfLines={1} style={styles.detail}>
            {detail}
          </NativeText>
        </View>
      </Pressable>
      {remove === undefined ? null : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={remove.label}
          onPress={remove.onPress}
          hitSlop={hitSlopTo44(UNSAVE)}
          style={styles.unsave}
        >
          <Icon name="close" size={iconSize.text} color={colors.textSecondary} />
        </Pressable>
      )}
    </View>
  );
}
