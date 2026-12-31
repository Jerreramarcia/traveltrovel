import { colors, hitSlopTo44, spacing, typography } from "@app/ui";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text as NativeText, View } from "react-native";
import type { PlanOrder } from "./api";

const ORDERS: readonly PlanOrder[] = ["relevance", "best_rated"];
// Los textos de 13 (boceto Buscar) ganan su zona táctil hasta los 44.
const SLOP = hitSlopTo44(typography.labelSmall.lineHeight);

/**
 * El orden de Descubrir y Buscar (boceto Buscar): «Recomendados», el de siempre, y «Mejor
 * valorados» al lado. El elegido va en verde.
 */
export function OrderToggle({
  order,
  onChange,
}: {
  order: PlanOrder;
  onChange: (order: PlanOrder) => void;
}) {
  const { t } = useTranslation();
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={t("planes.search.order")}
      style={styles.row}
    >
      {ORDERS.map((one) => {
        const checked = one === order;
        return (
          <Pressable
            key={one}
            accessibilityRole="radio"
            accessibilityLabel={t(`planes.search.orders.${one}`)}
            accessibilityState={{ checked }}
            hitSlop={{ top: SLOP, bottom: SLOP, left: spacing.xs, right: spacing.xs }}
            onPress={() => {
              onChange(one);
            }}
          >
            <NativeText style={[styles.text, checked && styles.checked]}>
              {t(`planes.search.orders.${one}`)}
            </NativeText>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  text: { ...typography.labelSmall, color: colors.textSecondary },
  checked: { color: colors.accent },
});
