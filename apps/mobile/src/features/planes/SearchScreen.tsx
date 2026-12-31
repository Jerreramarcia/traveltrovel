import {
  borderWidth,
  Button,
  CircleIconButton,
  colors,
  controlHeight,
  fonts,
  Icon,
  iconSize,
  radius,
  spacing,
  StateView,
  typography,
} from "@app/ui";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { ScrollView, StyleSheet, Text as NativeText, TextInput, View } from "react-native";
import { useGoBack } from "../../navigation/useGoBack";
import { QueryErrorCard } from "../../ui";
import { useIsOnline } from "../sinconexion";
import { StateScreen } from "../sistema";
import { usePlans } from "./hooks";
import { OrderToggle } from "./OrderToggle";
import { FilterChip, nearEnd } from "./parts";
import { PlanCard } from "./PlanCard";
import {
  clearFilters,
  hasFilters,
  type SearchState,
  setSearch,
  toQuery,
  useSearch,
} from "./searchFilters";

/** Lo que tarda en pedirse la búsqueda tras la última tecla. */
const TYPING_DELAY_MS = 300;

/**
 * Buscar (bocetos Buscar y SinResultados): el campo, las fichas de filtro activas (también «Plan
 * probado» y la nota), cuántos planes hay con el orden al lado («Recomendados» o «Mejor
 * valorados») y una fila por plan; sin resultados, «Quitar filtros» y «Crear mi propio
 * itinerario». Los filtros de precio y «Encaja» son de otras fases y no se pintan. Necesita
 * conexión.
 */
export function SearchScreen({ initial }: { initial?: Partial<SearchState> }) {
  const { t } = useTranslation();
  const router = useRouter();
  const goBack = useGoBack("/descubrir");
  const online = useIsOnline();
  const search = useSearch();
  const [text, setText] = useState(search.q);
  // Un enlace con `?q=…` abre la búsqueda ya hecha (tras el primer pintado: el almacén avisa a
  // quien lo escucha y no se puede hacer a media pintada).
  useEffect(() => {
    if (initial !== undefined) setSearch(initial);
    // Solo al abrir la pantalla.
  }, []);
  // La búsqueda se pide un momento después de dejar de teclear.
  useEffect(() => {
    if (text === search.q) return undefined;
    const timer = setTimeout(() => {
      setSearch({ q: text });
    }, TYPING_DELAY_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [text, search.q]);
  // Quitar filtros o texto desde fuera (Filtros, «Quitar filtros») pone el campo al día.
  useEffect(() => {
    setText(search.q);
  }, [search.q]);
  const results = usePlans(toQuery(search));
  const plans = results.plans;
  const filtered = hasFilters(search);
  const empty = plans !== undefined && plans.length === 0;

  // Un solo árbol: el campo no se desmonta al cambiar la lista (el teclado sigue abierto).
  return (
    <ScrollView
      testID="search-scroll"
      style={styles.screen}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      scrollEventThrottle={200}
      onScroll={(event) => {
        if (nearEnd(event) && results.hasNextPage && !results.isFetchingNextPage) {
          void results.fetchNextPage();
        }
      }}
    >
      <View style={styles.headerRow}>
        <CircleIconButton
          icon="chevron-left"
          accessibilityLabel={t("planes.needAccount.back")}
          onPress={goBack}
        />
        <View style={styles.field}>
          <Icon name="search" size={iconSize.row} color={colors.textSecondary} />
          <TextInput
            accessibilityLabel={t("planes.search.inputLabel")}
            value={text}
            onChangeText={setText}
            autoFocus={search.q === ""}
            returnKeyType="search"
            style={styles.input}
          />
        </View>
      </View>
      {plans === undefined ? (
        !online ? (
          <View style={styles.state}>
            <StateView
              icon="alert-triangle"
              tone="neutral"
              title={t("planes.search.needsNetworkTitle")}
              body={t("planes.search.needsNetworkBody")}
            />
          </View>
        ) : results.isError ? (
          <QueryErrorCard
            message={t("planes.search.error")}
            onRetry={() => {
              void results.refetch();
            }}
          />
        ) : (
          <View style={styles.state}>
            <StateScreen kind="loading" />
          </View>
        )
      ) : empty ? (
        <>
          <View style={styles.empty}>
            <View style={styles.emptyBadge}>
              <Icon name="search" size={iconSize.state} color={colors.accent} />
            </View>
            <NativeText accessibilityRole="header" style={styles.emptyTitle}>
              {search.q.trim() === ""
                ? t("planes.search.noResultsTitleFilters")
                : t("planes.search.noResultsTitle", { query: search.q.trim() })}
            </NativeText>
            <NativeText style={styles.emptyBody}>{t("planes.search.noResultsBody")}</NativeText>
          </View>
          <View style={styles.emptyActions}>
            <Button
              variant="ink"
              label={t("planes.search.clearFilters")}
              onPress={() => {
                if (filtered) clearFilters();
                else setSearch({ q: "" });
              }}
            />
            <Button
              variant="secondary"
              label={t("planes.search.createOwn")}
              onPress={() => {
                router.push("/viajes/nuevo");
              }}
            />
          </View>
          <View style={styles.tip}>
            <Icon name="cloud-off" size={iconSize.row} color={colors.textBody} />
            <NativeText style={styles.tipText}>
              <NativeText style={styles.tipStrong}>{t("planes.search.offlineTipTitle")}</NativeText>{" "}
              {t("planes.search.offlineTipBody")}
            </NativeText>
          </View>
        </>
      ) : (
        <>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.chipsScroll}
            contentContainerStyle={styles.chips}
          >
            <FilterChip
              icon="sliders"
              label={t("planes.search.filters")}
              onPress={() => {
                router.push("/filtros");
              }}
            />
            {search.duracion === null ? null : (
              <FilterChip
                selected
                label={t(`planes.filters.durations.${search.duracion}`)}
                onPress={() => {
                  setSearch({ duracion: null });
                }}
              />
            )}
            {search.categoria === null ? null : (
              <FilterChip
                selected
                label={t(`planes.categories.${search.categoria}`)}
                onPress={() => {
                  setSearch({ categoria: null });
                }}
              />
            )}
            {search.verified ? (
              <FilterChip
                selected
                label={t("comunidad.verified.tag")}
                onPress={() => {
                  setSearch({ verified: false });
                }}
              />
            ) : null}
            {search.minRating ? (
              <FilterChip
                selected
                label={t("planes.filters.minRating")}
                onPress={() => {
                  setSearch({ minRating: false });
                }}
              />
            ) : null}
          </ScrollView>
          <View style={styles.countRow}>
            <NativeText style={styles.count}>
              {t("planes.search.count", { count: plans.length })}
            </NativeText>
            <OrderToggle
              order={search.order}
              onChange={(order) => {
                setSearch({ order });
              }}
            />
          </View>
          <View style={styles.list}>
            {plans.map((plan) => (
              <PlanCard
                key={plan.id}
                plan={plan}
                variant="row"
                onPress={() => {
                  router.push(`/planes/${plan.id}`);
                }}
              />
            ))}
          </View>
          {results.hasNextPage ? (
            <Button
              variant="secondary"
              label={t("planes.search.loadMore")}
              loading={results.isFetchingNextPage}
              onPress={() => {
                void results.fetchNextPage();
              }}
            />
          ) : null}
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg3, paddingBottom: spacing.xl, gap: spacing.sm },
  state: { minHeight: 360 },
  headerRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  field: {
    flex: 1,
    minHeight: controlHeight.default,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    backgroundColor: colors.white,
    borderColor: colors.text,
    borderWidth: borderWidth.strong,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md2,
  },
  input: { ...typography.body, flex: 1, minWidth: 0, color: colors.text, padding: 0 },
  chipsScroll: { flexGrow: 0, marginHorizontal: -spacing.lg3 },
  chips: { gap: spacing.sm, paddingHorizontal: spacing.lg3 },
  countRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  count: { ...typography.caption, flexShrink: 1, color: colors.textSecondary },
  list: { gap: spacing.sm2 - 1 },
  empty: { alignItems: "center", marginTop: spacing.xl * 2 + spacing.sm },
  emptyBadge: {
    width: 84,
    minHeight: 84,
    borderRadius: 42,
    backgroundColor: colors.accentLight,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: spacing.lg2,
  },
  emptyTitle: {
    ...typography.stat,
    color: colors.text,
    textAlign: "center",
    marginBottom: spacing.sm,
  },
  emptyBody: {
    ...typography.bodyText,
    color: colors.textSecondary,
    textAlign: "center",
    maxWidth: 290,
    marginBottom: spacing.lg3,
  },
  emptyActions: { gap: spacing.sm2, marginBottom: spacing.xl + spacing.xs2 },
  tip: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    backgroundColor: colors.white,
    borderRadius: radius.sm,
    padding: spacing.md,
  },
  tipText: { ...typography.caption, flex: 1, color: colors.textBody, lineHeight: 18 },
  tipStrong: { fontFamily: fonts.bodyBold },
});
