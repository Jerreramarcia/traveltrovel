import {
  borderWidth,
  Button,
  colors,
  controlHeight,
  Icon,
  iconSize,
  radius,
  spacing,
  StateView,
  typography,
  useTabBarClearance,
} from "@app/ui";
import { useRouter } from "expo-router";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text as NativeText,
  useWindowDimensions,
  View,
} from "react-native";
import { QueryErrorCard } from "../../ui";
import { useIsOnline } from "../sinconexion";
import { StateScreen } from "../sistema";
import type { PlanCategory, PlanOrder, PlanSummary } from "./api";
import { CATEGORIES } from "./categories";
import { usePlans } from "./hooks";
import { OrderToggle } from "./OrderToggle";
import { PlanCard } from "./PlanCard";
import { FilterChip, nearEnd } from "./parts";
import { resetSearch } from "./searchFilters";

// Márgenes de los bocetos: 20 a los lados; entre fichas de una fila, 12.
const SIDE = spacing.lg3;
const TILE_GAP = spacing.md;

/**
 * Descubrir (boceto Descubrir): la cabecera de la ruta, «¿A dónde vas?», las fichas de categoría,
 * el orden («Recomendados» o «Mejor valorados», que ordena las filas y la categoría, no los
 * destacados), los planes destacados y una fila por categoría. Las tarjetas llevan su nota y
 * «Plan probado». Sin sesión se ve igual. Lo de otras fases del boceto (precios, «Gratis»,
 * «Planifica tu viaje por presupuesto») no se pinta. Necesita conexión.
 */
export function DiscoverScreen({ header }: { header: ReactNode }) {
  const { t } = useTranslation();
  const router = useRouter();
  const clearance = useTabBarClearance();
  const online = useIsOnline();
  const [category, setCategory] = useState<PlanCategory | null>(null);
  const [order, setOrder] = useState<PlanOrder>("relevance");
  // Ancho de la pantalla (no el de la ventana: en la maqueta web la app es más estrecha que ella).
  const [width, setWidth] = useState(useWindowDimensions().width);
  const featured = usePlans({ destacados: true });
  const ordered = order === "relevance" ? {} : { order };
  const everything = usePlans(ordered);
  const inCategory = usePlans(category === null ? ordered : { categoria: category, ...ordered });

  const top = (
    <>
      {header}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t("planes.discover.searchLabel")}
        onPress={() => {
          resetSearch();
          router.push("/buscar");
        }}
        style={styles.search}
      >
        <Icon name="search" size={iconSize.row} color={colors.textSecondary} />
        <NativeText style={styles.searchText}>{t("planes.discover.search")}</NativeText>
      </Pressable>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.chipsScroll}
        contentContainerStyle={styles.chips}
      >
        <FilterChip
          label={t("planes.discover.all")}
          selected={category === null}
          onPress={() => {
            setCategory(null);
          }}
        />
        {CATEGORIES.map((id) => (
          <FilterChip
            key={id}
            label={t(`planes.categories.${id}`)}
            selected={category === id}
            onPress={() => {
              setCategory(id);
            }}
          />
        ))}
      </ScrollView>
      <View style={styles.order}>
        <OrderToggle order={order} onChange={setOrder} />
      </View>
    </>
  );

  const open = (plan: PlanSummary) => {
    router.push(`/planes/${plan.id}`);
  };
  const shown = category === null ? everything : inCategory;
  const plans = shown.plans;

  // Un solo árbol: la cabecera, el buscador y las fichas no se desmontan al cambiar de categoría.
  return (
    <ScrollView
      testID="discover-scroll"
      onLayout={(event) => {
        setWidth(event.nativeEvent.layout.width);
      }}
      style={styles.screen}
      contentContainerStyle={[styles.content, { paddingBottom: clearance }]}
      scrollEventThrottle={200}
      onScroll={(event) => {
        // La lista de una categoría pide más al llegar abajo; las filas de «Todos» son un adelanto.
        if (
          category !== null &&
          nearEnd(event) &&
          inCategory.hasNextPage &&
          !inCategory.isFetchingNextPage
        ) {
          void inCategory.fetchNextPage();
        }
      }}
    >
      {top}
      {plans === undefined ? (
        !online ? (
          <View style={styles.state}>
            <StateView
              icon="alert-triangle"
              tone="neutral"
              title={t("planes.discover.needsNetworkTitle")}
              body={t("planes.discover.needsNetworkBody")}
            />
          </View>
        ) : shown.isError ? (
          <QueryErrorCard
            message={t("planes.discover.error")}
            onRetry={() => {
              void shown.refetch();
            }}
          />
        ) : (
          <View style={styles.state}>
            <StateScreen kind="loading" />
          </View>
        )
      ) : shown.isPlaceholderData ? (
        <View style={styles.state}>
          <StateScreen kind="loading" />
        </View>
      ) : category === null ? (
        <Everything featured={featured.plans ?? []} plans={plans} width={width} onOpen={open} />
      ) : (
        <View style={styles.list}>
          <NativeText accessibilityRole="header" style={styles.sectionTitle}>
            {t(`planes.categories.${category}`)}
          </NativeText>
          {plans.length === 0 ? (
            <NativeText style={styles.empty}>{t("planes.discover.empty")}</NativeText>
          ) : (
            plans.map((plan) => (
              <PlanCard
                key={plan.id}
                plan={plan}
                variant="row"
                onPress={() => {
                  open(plan);
                }}
              />
            ))
          )}
          {inCategory.hasNextPage ? (
            <Button
              variant="secondary"
              label={t("planes.search.loadMore")}
              loading={inCategory.isFetchingNextPage}
              onPress={() => {
                void inCategory.fetchNextPage();
              }}
            />
          ) : null}
        </View>
      )}
    </ScrollView>
  );
}

/** «Planes destacados» y una fila por cada categoría con planes. */
function Everything({
  featured,
  plans,
  width,
  onOpen,
}: {
  featured: PlanSummary[];
  plans: PlanSummary[];
  width: number;
  onOpen: (plan: PlanSummary) => void;
}) {
  const { t } = useTranslation();
  // Dos fichas por pantalla, como el boceto.
  const tile = (width - 2 * SIDE - TILE_GAP) / 2;
  return (
    <>
      {featured.length === 0 ? null : (
        <>
          <NativeText accessibilityRole="header" style={styles.sectionTitle}>
            {t("planes.discover.featured")}
          </NativeText>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.rowScroll}
            contentContainerStyle={styles.rowContent}
          >
            {featured.map((plan) => (
              <View key={plan.id} style={{ width: width - 2 * SIDE }}>
                <PlanCard
                  plan={plan}
                  variant="featured"
                  onPress={() => {
                    onOpen(plan);
                  }}
                />
              </View>
            ))}
          </ScrollView>
        </>
      )}
      {CATEGORIES.map((id) => {
        const inRow = plans.filter((plan) => plan.categories.includes(id));
        if (inRow.length === 0) return null;
        return (
          <View key={id}>
            <NativeText accessibilityRole="header" style={styles.sectionTitle}>
              {t(`planes.discover.rows.${id}`)}
            </NativeText>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={styles.rowScroll}
              contentContainerStyle={styles.rowContent}
            >
              {inRow.map((plan) => (
                <PlanCard
                  key={plan.id}
                  plan={plan}
                  variant="tile"
                  width={tile}
                  onPress={() => {
                    onOpen(plan);
                  }}
                />
              ))}
            </ScrollView>
          </View>
        );
      })}
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { paddingHorizontal: SIDE, paddingTop: spacing.lg3 },
  state: { minHeight: 320 },
  search: {
    minHeight: controlHeight.default,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm2,
    backgroundColor: colors.white,
    borderColor: colors.border,
    borderWidth: borderWidth.thin,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.lg,
    marginBottom: spacing.md2,
  },
  searchText: { ...typography.body, flex: 1, color: colors.textSecondary },
  chipsScroll: { flexGrow: 0, marginBottom: spacing.lg, marginHorizontal: -SIDE },
  chips: { gap: spacing.sm, paddingHorizontal: SIDE },
  order: { alignItems: "flex-end", marginTop: -spacing.xs, marginBottom: spacing.md },
  sectionTitle: { ...typography.stat, color: colors.text, marginBottom: spacing.sm2 },
  rowScroll: { flexGrow: 0, marginHorizontal: -SIDE, marginBottom: spacing.lg2 },
  rowContent: { gap: TILE_GAP, paddingHorizontal: SIDE },
  list: { gap: spacing.sm },
  empty: { ...typography.secondary, color: colors.textSecondary },
});
