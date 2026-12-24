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
import { FilterChip } from "./parts";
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
 * Buscar (bocetos Buscar y SinResultados): el campo, las fichas de filtro activas, cuántos planes
 * hay y una fila por plan; sin resultados, «Quitar filtros» y «Crear mi propio itinerario». Los
 * filtros de precio, «Plan probado», «Mejor valorados» y «Encaja» son de otras fases y no se
 * pintan. Necesita conexión.
 */
export function SearchScreen({ initial }: { initial?: Partial<SearchState> }) {
  const { t } = useTranslation();
  // Un enlace con `?q=…` abre la búsqueda ya hecha: se aplica antes del primer pintado.
  useState(() => {
    if (initial !== undefined) setSearch(initial);
    return null;
  });
  const router = useRouter();
  const goBack = useGoBack("/descubrir");
  const online = useIsOnline();
  const search = useSearch();
  const [text, setText] = useState(search.q);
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

  const header = (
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
  );

  if (plans === undefined) {
    return (
      <View style={styles.screen}>
        <View style={styles.padded}>{header}</View>
        {!online ? (
          <StateView
            icon="alert-triangle"
            tone="neutral"
            title={t("planes.search.needsNetworkTitle")}
            body={t("planes.search.needsNetworkBody")}
          />
        ) : results.isError ? (
          <View style={styles.padded}>
            <QueryErrorCard
              message={t("planes.search.error")}
              onRetry={() => {
                void results.refetch();
              }}
            />
          </View>
        ) : (
          <StateScreen kind="loading" />
        )}
      </View>
    );
  }

  const chips = (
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
    </ScrollView>
  );

  if (plans.length === 0) {
    const query = search.q.trim();
    return (
      <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
        {header}
        <View style={styles.empty}>
          <View style={styles.emptyBadge}>
            <Icon name="search" size={iconSize.state} color={colors.accent} />
          </View>
          <NativeText accessibilityRole="header" style={styles.emptyTitle}>
            {query === ""
              ? t("planes.search.noResultsTitleFilters")
              : t("planes.search.noResultsTitle", { query })}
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
      </ScrollView>
    );
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      {header}
      {chips}
      <NativeText style={styles.count}>
        {t("planes.search.count", { count: plans.length })}
      </NativeText>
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
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg3, paddingBottom: spacing.xl, gap: spacing.sm },
  padded: { paddingHorizontal: spacing.lg3, paddingTop: spacing.lg3 },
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
  count: { ...typography.caption, color: colors.textSecondary },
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
    ...typography.headline,
    fontSize: 22,
    lineHeight: 24,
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
