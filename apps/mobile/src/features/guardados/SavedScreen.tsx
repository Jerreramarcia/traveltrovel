import {
  Button,
  CircleIconButton,
  colors,
  spacing,
  StateView,
  typography,
  useTabBarClearance,
} from "@app/ui";
import { useRouter } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ScrollView, StyleSheet, Text as NativeText, View } from "react-native";
import { usePullToRefresh } from "../../lib/refresh";
import { AppRefreshControl, QueryErrorCard } from "../../ui";
import { FilterChip, PlanCard, type PlanSummary } from "../planes";
import { StateScreen } from "../sistema";
import {
  useDeleteSavedPlace,
  useLists,
  useSavedPlaces,
  useSavedPlans,
  useToggleSavedPlan,
} from "./hooks";
import type { SavedListSummary, SavedPlace } from "./api";
import { ListRow, PlaceRow } from "./SavedParts";

export type SavedTab = "planes" | "lugares" | "listas";
const TABS: readonly SavedTab[] = ["planes", "lugares", "listas"];

/** La pestaña pedida en la ruta (`?pestana=`), o `planes` si no vale. */
export const savedTabFrom = (value: string | undefined): SavedTab =>
  TABS.find((tab) => tab === value) ?? "planes";

const LABEL: Record<SavedTab, "plans" | "places" | "lists"> = {
  planes: "plans",
  lugares: "places",
  listas: "lists",
};

/**
 * Guardados (bocetos Guardados, GuardadosLugares y GuardadosListas): tres pestañas, Planes (en
 * cuadrícula, con el marcador que los quita), Lugares y Listas. En Lugares y Listas hay «Volver» a
 * Planes, como en los bocetos. Lo guardado se ve sin conexión. Los precios del boceto son de otra
 * fase y no se pintan.
 */
export function SavedScreen({ initialTab = "planes" }: { initialTab?: SavedTab }) {
  const { t } = useTranslation();
  const [tab, setTab] = useState<SavedTab>(initialTab);
  const [unsaveFailed, setUnsaveFailed] = useState(false);
  const clearance = useTabBarClearance();
  const plans = useSavedPlans();
  const places = useSavedPlaces();
  const lists = useLists();
  const { refetch: refetchPlans } = plans;
  const { refetch: refetchPlaces } = places;
  const { refetch: refetchLists } = lists;
  const refresh = usePullToRefresh([refetchPlans, refetchPlaces, refetchLists]);
  const planes = tab === "planes";
  return (
    <ScrollView
      testID="saved-scroll"
      style={styles.screen}
      contentContainerStyle={[styles.content, { paddingBottom: clearance }]}
      refreshControl={<AppRefreshControl {...refresh} />}
    >
      {planes ? null : (
        <View style={styles.crumb}>
          <CircleIconButton
            icon="chevron-left"
            accessibilityLabel={t("guardados.back")}
            onPress={() => {
              setTab("planes");
            }}
          />
          <NativeText style={styles.crumbText}>{t("guardados.title")}</NativeText>
        </View>
      )}
      <NativeText accessibilityRole="header" style={planes ? styles.titleBig : styles.title}>
        {t("guardados.title")}
      </NativeText>
      <View style={styles.chips}>
        {TABS.map((id) => (
          <FilterChip
            key={id}
            label={t(`guardados.tabs.${LABEL[id]}`)}
            selected={tab === id}
            onPress={() => {
              setTab(id);
            }}
          />
        ))}
      </View>
      {unsaveFailed ? (
        <NativeText accessibilityRole="alert" style={styles.error}>
          {t("guardados.unsaveError")}
        </NativeText>
      ) : null}
      {tab === "planes" ? <PlansTab query={plans} onUnsaveResult={setUnsaveFailed} /> : null}
      {tab === "lugares" ? <PlacesTab query={places} onUnsaveResult={setUnsaveFailed} /> : null}
      {tab === "listas" ? <ListsTab query={lists} /> : null}
    </ScrollView>
  );
}

type Query<T> = {
  data: T | undefined;
  isError: boolean;
  refetch: () => Promise<unknown>;
};

function Loading<T>({
  query,
  children,
}: {
  query: Query<T>;
  children: (data: T) => React.ReactNode;
}) {
  const { t } = useTranslation();
  if (query.data !== undefined) return <>{children(query.data)}</>;
  if (query.isError) {
    return (
      <QueryErrorCard
        message={t("guardados.error")}
        onRetry={() => {
          void query.refetch();
        }}
      />
    );
  }
  return (
    <View style={styles.state}>
      <StateScreen kind="loading" />
    </View>
  );
}

/** `true` si quitar de guardados falló, `false` si salió bien (se borra el aviso). */
type UnsaveResult = (failed: boolean) => void;

function PlansTab({
  query,
  onUnsaveResult,
}: {
  query: Query<PlanSummary[]>;
  onUnsaveResult: UnsaveResult;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  return (
    <Loading query={query}>
      {(plans) =>
        plans.length === 0 ? (
          <View style={styles.state}>
            <StateView
              icon="bookmark"
              tone="neutral"
              title={t("guardados.empty.plansTitle")}
              body={t("guardados.empty.plansBody")}
            />
            <Button
              variant="secondary"
              label={t("guardados.empty.discover")}
              onPress={() => {
                router.dismissTo("/descubrir");
              }}
            />
          </View>
        ) : (
          <>
            <NativeText style={styles.count}>
              {t("guardados.planCount", { count: plans.length })}
            </NativeText>
            <Grid plans={plans} onUnsaveResult={onUnsaveResult} />
          </>
        )
      }
    </Loading>
  );
}

/** Las fichas de dos en dos; si sobra una, el hueco de la otra queda vacío. */
function Grid({ plans, onUnsaveResult }: { plans: PlanSummary[]; onUnsaveResult: UnsaveResult }) {
  const rows: PlanSummary[][] = [];
  for (let i = 0; i < plans.length; i += 2) rows.push(plans.slice(i, i + 2));
  return (
    <View style={styles.grid}>
      {rows.map((row) => (
        <View key={row[0]?.id} style={styles.gridRow}>
          {row.map((plan) => (
            <SavedPlanCard key={plan.id} plan={plan} onUnsaveResult={onUnsaveResult} />
          ))}
          {row.length === 1 ? <View style={styles.gridSpacer} /> : null}
        </View>
      ))}
    </View>
  );
}

function SavedPlanCard({
  plan,
  onUnsaveResult,
}: {
  plan: PlanSummary;
  onUnsaveResult: UnsaveResult;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const toggle = useToggleSavedPlan(plan.id);
  return (
    <PlanCard
      plan={plan}
      variant="saved"
      onPress={() => {
        router.push(`/planes/${plan.id}`);
      }}
      onUnsave={() => {
        toggle.mutate(false, {
          onSuccess: () => {
            onUnsaveResult(false);
          },
          onError: () => {
            onUnsaveResult(true);
          },
        });
      }}
      unsaveLabel={t("guardados.unsavePlan", { title: plan.title })}
    />
  );
}

function PlacesTab({
  query,
  onUnsaveResult,
}: {
  query: Query<SavedPlace[]>;
  onUnsaveResult: UnsaveResult;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const remove = useDeleteSavedPlace();
  return (
    <Loading query={query}>
      {(places) =>
        places.length === 0 ? (
          <View style={styles.state}>
            <StateView
              icon="map-pin"
              tone="neutral"
              title={t("guardados.empty.placesTitle")}
              body={t("guardados.empty.placesBody")}
            />
          </View>
        ) : (
          <View>
            {places.map((place) => (
              <PlaceRow
                key={place.id}
                place={place}
                onPress={() => {
                  router.push(`/planes/${place.planId}`);
                }}
                onUnsave={() => {
                  remove.mutate(place.id, {
                    onSuccess: () => {
                      onUnsaveResult(false);
                    },
                    onError: () => {
                      onUnsaveResult(true);
                    },
                  });
                }}
              />
            ))}
          </View>
        )
      }
    </Loading>
  );
}

function ListsTab({ query }: { query: Query<SavedListSummary[]> }) {
  const { t } = useTranslation();
  const router = useRouter();
  return (
    <Loading query={query}>
      {(lists) => (
        <View>
          {lists.length === 0 ? (
            <View style={styles.state}>
              <StateView
                icon="list"
                tone="neutral"
                title={t("guardados.empty.listsTitle")}
                body={t("guardados.empty.listsBody")}
              />
            </View>
          ) : (
            lists.map((list) => (
              <ListRow
                key={list.id}
                list={list}
                onPress={() => {
                  router.push(`/guardados/listas/${list.id}`);
                }}
              />
            ))
          )}
          <View style={styles.newList}>
            <Button
              variant="light"
              icon="plus"
              label={t("guardados.newList")}
              onPress={() => {
                router.push("/guardados/listas/nueva");
              }}
            />
          </View>
        </View>
      )}
    </Loading>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { paddingTop: spacing.lg3, paddingHorizontal: spacing.lg3 },
  crumb: { flexDirection: "row", alignItems: "center", gap: spacing.md, marginBottom: spacing.md2 },
  crumbText: { ...typography.caption, flex: 1, color: colors.textSecondary },
  titleBig: { ...typography.largeTitle, color: colors.text, marginBottom: spacing.sm2 },
  title: { ...typography.title, color: colors.text, marginBottom: spacing.sm2 },
  chips: { flexDirection: "row", gap: spacing.sm, marginBottom: spacing.md },
  count: { ...typography.caption, color: colors.textSecondary, marginBottom: spacing.sm2 },
  grid: { gap: spacing.lg3 },
  gridRow: { flexDirection: "row", gap: spacing.sm2 },
  gridSpacer: { flex: 1 },
  error: { ...typography.caption, color: colors.danger, marginBottom: spacing.sm },
  state: { paddingVertical: spacing.xl, gap: spacing.md },
  newList: { marginTop: spacing.xs2 },
});
