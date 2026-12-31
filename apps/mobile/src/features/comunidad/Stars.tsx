import { colors, Icon } from "@app/ui";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, View } from "react-native";

const STARS = [1, 2, 3, 4, 5] as const;
export type StarCount = (typeof STARS)[number];
/** Zona táctil de cada estrella editable (boceto Valorar). */
const TOUCH = 44;

/** «4 estrellas, Muy bueno»: lo que anuncia cada estrella y lo que dice la nota. */
export function useStarLabel() {
  const { t } = useTranslation();
  return (stars: StarCount) =>
    t("comunidad.stars.label", {
      count: stars,
      text: t(`comunidad.stars.${String(stars)}` as `comunidad.stars.${StarCount}`),
    });
}

const clampStars = (value: number): StarCount | 0 =>
  Math.min(5, Math.max(0, Math.round(value))) as StarCount | 0;

/**
 * Cinco estrellas, llenas hasta `value` (redondeado). Con `onChange` es editable: un botón por
 * estrella, que anuncia su número y su texto («4 estrellas, Muy bueno»). Sin él, una imagen con la
 * nota.
 */
export function Stars({
  value,
  onChange,
  size,
}: {
  value: number;
  onChange?: (stars: StarCount) => void;
  size: number;
}) {
  const { t } = useTranslation();
  const label = useStarLabel();
  const filled = clampStars(value);
  const star = (n: StarCount) => (
    <Icon
      name="star"
      size={size}
      color={n <= filled ? colors.star : colors.starEmpty}
      fill={n <= filled ? colors.star : "none"}
    />
  );

  if (onChange === undefined) {
    return (
      <View
        accessible
        accessibilityRole="image"
        accessibilityLabel={filled === 0 ? t("comunidad.stars.none") : label(filled)}
        style={styles.row}
      >
        {STARS.map((n) => (
          <View key={n}>{star(n)}</View>
        ))}
      </View>
    );
  }
  return (
    <View style={styles.row}>
      {STARS.map((n) => (
        <Pressable
          key={n}
          accessibilityRole="button"
          accessibilityLabel={label(n)}
          accessibilityState={{ selected: n === filled }}
          onPress={() => {
            onChange(n);
          }}
          style={styles.touch}
        >
          {star(n)}
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", justifyContent: "center", alignItems: "center" },
  touch: { width: TOUCH, minHeight: TOUCH, alignItems: "center", justifyContent: "center" },
});
