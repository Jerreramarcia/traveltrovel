import type { ReactNode } from "react";
import { formatMoney, type Money } from "@app/shared";
import {
  Button,
  colors,
  controlHeight,
  Icon,
  iconSize,
  radius,
  spacing,
  typography,
  useTabBarClearance,
} from "@app/ui";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text as NativeText, View } from "react-native";
import { QueryErrorCard } from "../../ui";
import { useTravelers } from "../grupo";
import { useIsOnline } from "../sinconexion";
import { canEditExpenses, isOrganizer, type Trip, TripScreen, WithTrip } from "../viajes";
import type { ExpensesSummary } from "./api";
import type { LocalExpense } from "./offline/applyPending";
import { useReviewEntries } from "./offline/useOutbox";
import { categoryLabel, bold, ProvisionalNote, Rich, SectionLabel } from "./parts";
import { expensesSummaryKey, useExpensesSummary } from "./useExpenses";

/**
 * «Gastos» (boceto 4): lo gastado, lo de hoy, cómo estás tú, el reparto por categoría y los
 * últimos gastos. El presupuesto y «el plan estimaba» del boceto son de otra fase y no se pintan.
 */
export function ExpensesScreen({
  tripId,
  addButton,
}: {
  tripId: string;
  /** La cámara de «Añadir», junto al título (la pone la ruta). */
  addButton?: ReactNode;
}) {
  const queryClient = useQueryClient();
  return (
    <WithTrip
      tripId={tripId}
      refreshable
      tabs
      alsoRefresh={[
        async () => {
          await queryClient.refetchQueries({ queryKey: expensesSummaryKey(tripId) });
        },
      ]}
    >
      {(trip) => <Expenses trip={trip} addButton={addButton} />}
    </WithTrip>
  );
}

function Expenses({ trip, addButton }: { trip: Trip; addButton: ReactNode }) {
  const summary = useExpensesSummary(trip.id);
  const { t } = useTranslation();
  const router = useRouter();
  const online = useIsOnline();
  const clearance = useTabBarClearance();
  const travelers = useTravelers(trip.id);
  const reviewCount = useReviewEntries(trip.id).length;
  const count = travelers.data?.members.length;
  const canWrite = canEditExpenses(trip);
  const data = summary.data;
  const isEmpty = data !== undefined && data.recent.length === 0;
  const add = () => {
    router.push(`/viajes/${trip.id}/gasto/nuevo`);
  };
  return (
    <View style={styles.flex}>
      <TripScreen
        titleAccessory={addButton}
        tabs
        label={count === undefined ? trip.name : t("gastos.tripLabel", { trip: trip.name, count })}
        title={t("gastos.title")}
        titleSize="largeTitle"
        gap={spacing.md}
        {...(isOrganizer(trip)
          ? {
              action: {
                icon: "plus" as const,
                label: t("grupo.section.invite"),
                onPress: () => {
                  router.push(`/viajes/${trip.id}/viajeros`);
                },
                // Invitar necesita red.
                disabled: !online,
                ...(online ? {} : { hint: t("sinconexion.needsNetwork") }),
              },
            }
          : {})}
      >
        {reviewCount > 0 ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("gastos.review.row", { count: reviewCount })}
            onPress={() => {
              router.push(`/viajes/${trip.id}/cambios`);
            }}
            style={styles.reviewRow}
          >
            <NativeText style={styles.reviewText}>
              {t("gastos.review.row", { count: reviewCount })}
            </NativeText>
            <Icon name="chevron-right" size={iconSize.row} color={colors.accent} />
          </Pressable>
        ) : null}
        {data === undefined ? (
          summary.isError ? (
            <QueryErrorCard
              message={t("gastos.summary.error")}
              onRetry={() => {
                void summary.refetch();
              }}
            />
          ) : null
        ) : isEmpty ? (
          <Empty canWrite={canWrite} onAdd={add} />
        ) : (
          <Summary trip={trip} summary={data} pendingCount={summary.pendingCount} />
        )}
        {/* Hueco bajo el último gasto para que el botón flotante no lo tape. */}
        {canWrite && !isEmpty ? <View style={styles.fabSpace} /> : null}
      </TripScreen>
      {canWrite && data !== undefined && !isEmpty ? (
        <View pointerEvents="box-none" style={[styles.fabLayer, { bottom: clearance }]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("gastos.summary.add")}
            onPress={add}
            style={styles.fab}
          >
            <Icon name="plus" size={iconSize.row} color={colors.white} />
            <NativeText style={styles.fabLabel}>{t("gastos.summary.add")}</NativeText>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

function Empty({ canWrite, onAdd }: { canWrite: boolean; onAdd: () => void }) {
  const { t } = useTranslation();
  return (
    <View style={styles.empty}>
      <NativeText accessibilityRole="header" style={styles.emptyTitle}>
        {t("gastos.summary.emptyTitle")}
      </NativeText>
      <NativeText style={styles.emptyBody}>
        {canWrite ? t("gastos.summary.emptyBody") : t("gastos.summary.emptyViewer")}
      </NativeText>
      {canWrite ? <Button label={t("gastos.summary.add")} icon="plus" onPress={onAdd} /> : null}
    </View>
  );
}

function Summary({
  trip,
  summary,
  pendingCount,
}: {
  trip: Trip;
  summary: ExpensesSummary;
  /** Cambios sin enviar: el resumen lo calculó el móvil (provisional). */
  pendingCount: number;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const balance = summary.myBalance.amountMinor;
  const balanceMoney: Money = {
    amountMinor: Math.abs(balance),
    currency: summary.myBalance.currency,
  };
  const balanceText =
    balance > 0
      ? t("gastos.summary.owed", { amount: formatMoney(balanceMoney) })
      : balance < 0
        ? t("gastos.summary.owe", { amount: formatMoney(balanceMoney) })
        : t("gastos.summary.even");
  const total = summary.total.amountMinor;
  return (
    <>
      <View style={styles.hero}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("gastos.summary.help")}
          onPress={() => {
            router.push(`/viajes/${trip.id}/ayuda-gastos`);
          }}
          style={styles.help}
        >
          <Icon name="help" size={iconSize.row} color={colors.textSecondary} />
        </Pressable>
        <NativeText style={styles.total}>{formatMoney(summary.total)}</NativeText>
        <Rich
          style={styles.today}
          text={t("gastos.summary.today", { amount: bold(formatMoney(summary.today)) })}
        />
        <ProvisionalNote count={pendingCount} />
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={balanceText}
          onPress={() => {
            router.push(`/viajes/${trip.id}/saldos`);
          }}
          style={styles.balanceLink}
        >
          <NativeText style={styles.balanceText}>{balanceText}</NativeText>
        </Pressable>
      </View>
      {summary.byCategory.length > 0 ? (
        <View style={styles.card}>
          <NativeText accessibilityRole="header" style={styles.cardTitle}>
            {t("gastos.summary.byCategory")}
          </NativeText>
          {summary.byCategory.map(({ category, total: amount }) => (
            <View key={category} style={styles.categoryRow}>
              <NativeText style={styles.categoryName}>{categoryLabel(t, category)}</NativeText>
              <View style={styles.track}>
                <View
                  style={[
                    styles.fill,
                    {
                      width: `${String(total > 0 ? Math.round((amount.amountMinor / total) * 100) : 0)}%`,
                    },
                  ]}
                />
              </View>
              <NativeText style={styles.categoryAmount}>{formatMoney(amount)}</NativeText>
            </View>
          ))}
        </View>
      ) : null}
      <SectionLabel text={t("gastos.summary.recent")} />
      {summary.recent.map((expense) => (
        <ExpenseRow
          key={expense.id}
          expense={expense}
          tripCurrency={summary.currency}
          onPress={() => {
            router.push(`/viajes/${trip.id}/gasto/${expense.id}`);
          }}
        />
      ))}
    </>
  );
}

function ExpenseRow({
  expense,
  tripCurrency,
  onPress,
}: {
  expense: LocalExpense;
  tripCurrency: string;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  // En otra moneda se ve el importe original; en la del viaje, entre cuántos se dividió.
  const detail =
    expense.amount.currency === tripCurrency
      ? t("gastos.summary.splitBetween", { count: expense.shares.length })
      : formatMoney(expense.amount);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${expense.description}, ${formatMoney(expense.converted)}`}
      onPress={onPress}
      style={styles.expense}
    >
      <View style={styles.expenseText}>
        <NativeText numberOfLines={2} style={styles.expenseTitle}>
          {expense.description}
        </NativeText>
        <NativeText numberOfLines={1} style={styles.expenseDetail}>
          {[
            categoryLabel(t, expense.category),
            detail,
            ...(expense.provisional === true ? [t("gastos.summary.unsent")] : []),
          ].join(" · ")}
        </NativeText>
      </View>
      <NativeText style={styles.expenseAmount}>{formatMoney(expense.converted)}</NativeText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  hero: {
    gap: spacing.sm2,
    padding: spacing.lg,
    borderRadius: radius.chip,
    backgroundColor: colors.white,
  },
  help: {
    position: "absolute",
    top: spacing.xs,
    right: spacing.xs,
    width: controlHeight.min,
    height: controlHeight.min,
    alignItems: "center",
    justifyContent: "center",
  },
  total: { ...typography.display, fontSize: 34, lineHeight: 37, color: colors.text },
  today: { ...typography.caption, color: colors.textBody },
  balanceLink: {
    minHeight: controlHeight.min,
    justifyContent: "center",
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  balanceText: { ...typography.label, color: colors.accent },
  card: {
    gap: spacing.xs,
    paddingVertical: spacing.md2,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.chip,
    backgroundColor: colors.white,
  },
  cardTitle: { ...typography.label, color: colors.text, marginBottom: spacing.xs },
  categoryRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm2,
    minHeight: 30,
  },
  categoryName: { ...typography.caption, color: colors.text, width: 84 },
  track: {
    flex: 1,
    height: spacing.sm,
    borderRadius: spacing.xs,
    backgroundColor: colors.neutralLight,
  },
  fill: { height: spacing.sm, borderRadius: spacing.xs, backgroundColor: colors.accent },
  categoryAmount: { ...typography.labelSmall, color: colors.text, textAlign: "right" },
  reviewRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    minHeight: controlHeight.min,
    paddingHorizontal: spacing.md2,
    borderRadius: radius.sm,
    backgroundColor: colors.white,
  },
  reviewText: { ...typography.label, color: colors.accent },
  expense: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    minHeight: controlHeight.min,
    paddingVertical: spacing.sm2,
    paddingHorizontal: spacing.md2,
    borderRadius: radius.sm,
    backgroundColor: colors.white,
  },
  expenseText: { flex: 1 },
  expenseTitle: { ...typography.rowTitle, color: colors.text },
  expenseDetail: { ...typography.captionSmall, color: colors.textSecondary },
  expenseAmount: { ...typography.rowTitle, color: colors.text },
  empty: { gap: spacing.md, alignItems: "stretch", paddingVertical: spacing.lg },
  emptyTitle: { ...typography.headline, color: colors.text },
  emptyBody: { ...typography.secondary, color: colors.textBody },
  fabSpace: { minHeight: controlHeight.default },
  fabLayer: {
    position: "absolute",
    right: spacing.lg3,
    left: spacing.lg3,
    alignItems: "flex-end",
  },
  fab: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    minHeight: controlHeight.default,
    paddingHorizontal: spacing.lg3,
    borderRadius: radius.pill,
    backgroundColor: colors.cta,
  },
  fabLabel: { ...typography.bodyStrong, color: colors.white },
});
