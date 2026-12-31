import { borderWidth, Button, CircleIconButton, colors, spacing, typography } from "@app/ui";
import { useTranslation } from "react-i18next";
import { Pressable, ScrollView, StyleSheet, Text as NativeText, View } from "react-native";
import { useGoBack } from "../../navigation/useGoBack";
import { Checkbox } from "../../ui";
import type { PlanCategory, PlanDuration } from "./api";
import { usePlans } from "./hooks";
import { FilterChip } from "./parts";
import { useEffect } from "react";
import { clearFilters, type SearchState, setSearch, toQuery, useSearch } from "./searchFilters";

const DURATIONS: readonly PlanDuration[] = ["1", "2", "3", "4+"];
// El orden del boceto Filtros; «Escapadas» (que el boceto no tiene) cierra la lista.
const STYLES: readonly PlanCategory[] = [
  "gastronomia",
  "cultura",
  "naturaleza",
  "familia",
  "a-pie",
  "escapadas",
];

/**
 * Filtros (boceto Filtros): duración, estilo de viaje y «Confianza» («Solo Plan probado» y
 * «Valoración de 4,5 o más»); tocar una ficha o casilla marcada la quita. Los de precio y «Encaja
 * con mis fechas» son de otras fases y no se pintan. Los cambios valen al momento y «Ver N planes»
 * vuelve a los resultados.
 */
export function FiltersScreen({ initial }: { initial?: Partial<SearchState> }) {
  const { t } = useTranslation();
  // Un enlace con `?duracion=…` abre los filtros ya elegidos.
  useEffect(() => {
    if (initial !== undefined) setSearch(initial);
    // Solo al abrir la pantalla.
  }, []);
  const goBack = useGoBack("/buscar");
  const search = useSearch();
  const results = usePlans(toQuery(search));
  const count = results.plans?.length;
  const show =
    count === undefined || results.hasNextPage
      ? t("planes.filters.showAny")
      : t("planes.filters.show", { count });
  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <CircleIconButton
            icon="close"
            accessibilityLabel={t("planes.filters.close")}
            onPress={goBack}
          />
          <NativeText accessibilityRole="header" style={styles.title}>
            {t("planes.filters.title")}
          </NativeText>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("planes.filters.clearAll")}
            onPress={clearFilters}
            style={styles.clear}
          >
            <NativeText style={styles.clearText}>{t("planes.filters.clearAll")}</NativeText>
          </Pressable>
        </View>

        <NativeText style={styles.section}>{t("planes.filters.duration")}</NativeText>
        <View style={styles.chips}>
          {DURATIONS.map((id) => (
            <FilterChip
              key={id}
              size="tall"
              label={t(`planes.filters.durations.${id}`)}
              selected={search.duracion === id}
              onPress={() => {
                setSearch({ duracion: search.duracion === id ? null : id });
              }}
            />
          ))}
        </View>

        <NativeText style={styles.section}>{t("planes.filters.style")}</NativeText>
        <View style={styles.chips}>
          {STYLES.map((id) => (
            <FilterChip
              key={id}
              size="tall"
              label={t(`planes.categories.${id}`)}
              selected={search.categoria === id}
              onPress={() => {
                setSearch({ categoria: search.categoria === id ? null : id });
              }}
            />
          ))}
        </View>

        <NativeText style={styles.section}>{t("planes.filters.trust")}</NativeText>
        <View style={styles.checks}>
          <Checkbox
            panel
            label={t("planes.filters.verified")}
            checked={search.verified}
            onChange={(verified) => {
              setSearch({ verified });
            }}
          />
          <Checkbox
            panel
            label={t("planes.filters.minRating")}
            checked={search.minRating}
            onChange={(minRating) => {
              setSearch({ minRating });
            }}
          />
        </View>
      </ScrollView>
      <View style={styles.footer}>
        <Button variant="accent" label={show} onPress={goBack} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg3, paddingBottom: spacing.xl },
  header: { flexDirection: "row", alignItems: "center", gap: spacing.md, marginBottom: spacing.lg },
  title: { ...typography.heading, flex: 1, color: colors.text },
  clear: { minHeight: 44, justifyContent: "center" },
  clearText: { ...typography.label, color: colors.accent },
  section: { ...typography.labelSmall, color: colors.text, marginBottom: spacing.sm },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm, marginBottom: spacing.lg2 },
  checks: { gap: spacing.sm },
  footer: {
    backgroundColor: colors.white,
    borderTopColor: colors.border,
    borderTopWidth: borderWidth.thin,
    paddingTop: spacing.md,
    paddingHorizontal: spacing.lg3,
    paddingBottom: spacing.lg,
  },
});
