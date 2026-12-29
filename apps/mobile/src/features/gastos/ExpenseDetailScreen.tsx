import { CURRENCY_SYMBOLS, type Currency, formatMoney } from "@app/shared";
import { Button, colors, radius, spacing, typography, controlHeight } from "@app/ui";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text as NativeText, View } from "react-native";
import { canEditExpenses, type Trip, TripScreen } from "../viajes";
import type { Expense } from "./api";
import { formatLocalDate, formatLocalTime, formatRate } from "./expenseDraft";
import { categoryLabel, SectionLabel } from "./parts";
import { WithExpense } from "./WithExpense";

const symbolOf = (currency: Currency): string => CURRENCY_SYMBOLS[currency] ?? currency;

/**
 * «Detalle del gasto» (boceto 45): importe, quién pagó, cuándo, cómo se convirtió y cómo se
 * reparte. La foto del ticket y la frase de quién puede editar del boceto son de otra fase y no se
 * pintan. Editar y eliminar no salen a «Solo ver».
 */
export function ExpenseDetailScreen({ tripId, expenseId }: { tripId: string; expenseId: string }) {
  return (
    <WithExpense tripId={tripId} expenseId={expenseId} refreshable>
      {(trip, expense, meId) => <Detail trip={trip} expense={expense} meId={meId} />}
    </WithExpense>
  );
}

function Detail({
  trip,
  expense,
  meId,
}: {
  trip: Trip;
  expense: Expense;
  meId: string | undefined;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const canWrite = canEditExpenses(trip);
  const base = `/viajes/${trip.id}/gasto/${expense.id}`;
  const you = t("gastos.detail.you");
  const nameOf = (participantId: string, name: string) => (participantId === meId ? you : name);
  const payerId = expense.paidBy.participantId;
  const stop = trip.days
    .flatMap((day) => day.stops)
    .find((candidate) => candidate.id === expense.stopId);
  const caption = [stop?.place.name, categoryLabel(t, expense.category)]
    .filter((part) => part !== undefined)
    .join(" · ");
  const foreign = expense.amount.currency !== expense.converted.currency;
  const conversion = foreign
    ? expense.rateSource === "manual" || expense.rate === null
      ? t("gastos.detail.manualRate", {
          amount: formatMoney(expense.amount),
          converted: formatMoney(expense.converted),
        })
      : t("gastos.detail.providerRate", {
          amount: formatMoney(expense.amount),
          converted: formatMoney(expense.converted),
          from: symbolOf(expense.amount.currency),
          rate: formatRate(expense.rate),
          to: symbolOf(expense.converted.currency),
        })
    : null;
  const spentAt = new Date(expense.spentAt);
  const now = new Date();
  const today = formatLocalDate(spentAt) === formatLocalDate(now);
  const when = today
    ? t("gastos.detail.today", { time: formatLocalTime(spentAt) })
    : t("gastos.detail.at", { date: formatLocalDate(spentAt), time: formatLocalTime(spentAt) });

  return (
    <TripScreen
      label={t("gastos.detail.label")}
      gap={spacing.md}
      {...(canWrite
        ? {
            action: {
              icon: "pencil" as const,
              label: t("gastos.detail.edit"),
              onPress: () => {
                router.push(`${base}/editar`);
              },
            },
          }
        : {})}
      footer={
        canWrite ? (
          <Button
            label={t("gastos.detail.delete")}
            variant="danger"
            onPress={() => {
              router.push(`${base}/eliminar`);
            }}
          />
        ) : undefined
      }
    >
      <View style={styles.head}>
        <NativeText style={styles.caption}>{caption}</NativeText>
        <NativeText accessibilityRole="header" style={styles.title}>
          {expense.description}
        </NativeText>
        <NativeText style={styles.amount}>{formatMoney(expense.converted)}</NativeText>
        {conversion === null ? null : (
          <NativeText style={styles.conversion}>{conversion}</NativeText>
        )}
      </View>
      <View style={styles.card}>
        <Row label={t("gastos.detail.paid")} value={nameOf(payerId, expense.paidBy.name)} />
        <Row label={t("gastos.detail.date")} value={when} />
        <Row label={t("gastos.detail.category")} value={categoryLabel(t, expense.category)} />
      </View>
      <SectionLabel
        text={t("gastos.detail.splitBetween", { count: expense.shares.length }).toUpperCase()}
      />
      <View style={styles.card}>
        {expense.shares.map((share, index) => {
          const isPayer = share.participantId === payerId;
          const iOwe = !isPayer && share.participantId === meId;
          const owedToMe = !isPayer && payerId === meId;
          const amount = formatMoney(share.amount);
          const note = isPayer
            ? t("gastos.detail.paidTotal")
            : owedToMe
              ? t("gastos.detail.owesYou", { amount })
              : iOwe
                ? t("gastos.detail.youOwe", { amount })
                : t("gastos.detail.owes", { amount });
          return (
            <View key={share.participantId}>
              {index > 0 ? <View style={styles.rule} /> : null}
              <View style={styles.person}>
                <View style={styles.avatar}>
                  <NativeText style={styles.initial}>
                    {share.name.trim().charAt(0).toLocaleUpperCase("es") || "?"}
                  </NativeText>
                </View>
                <View style={styles.personText}>
                  <NativeText style={styles.personName}>
                    {nameOf(share.participantId, share.name)}
                    {share.active ? "" : ` ${t("gastos.balances.gone")}`}
                  </NativeText>
                  <NativeText style={[styles.note, owedToMe && styles.owes]}>{note}</NativeText>
                </View>
                {owedToMe && canWrite ? (
                  <Button
                    label={t("gastos.detail.markPaid")}
                    size="compact"
                    variant="dark"
                    onPress={() => {
                      router.push(
                        `/viajes/${trip.id}/liquidar?from=${share.participantId}&to=${meId}`,
                      );
                    }}
                  />
                ) : (
                  <NativeText style={styles.shareAmount}>{amount}</NativeText>
                )}
              </View>
            </View>
          );
        })}
      </View>
      <NativeText style={styles.footnote}>
        {expense.updatedBy === null
          ? t("gastos.detail.addedBy", { name: expense.createdBy.name })
          : t("gastos.detail.editedBy", {
              name: expense.createdBy.name,
              editor: expense.updatedBy.name,
            })}
      </NativeText>
    </TripScreen>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row}>
      <NativeText style={styles.rowLabel}>{label}</NativeText>
      <NativeText style={styles.rowValue}>{value}</NativeText>
    </View>
  );
}

const styles = StyleSheet.create({
  head: { gap: spacing.xs },
  caption: { ...typography.caption, color: colors.textSecondary },
  title: { ...typography.title, color: colors.text },
  amount: { ...typography.display, fontSize: 40, lineHeight: 44, color: colors.text },
  conversion: { ...typography.caption, color: colors.textBody },
  card: {
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: radius.chip,
    backgroundColor: colors.white,
  },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: spacing.md,
    minHeight: controlHeight.min,
  },
  rowLabel: { ...typography.secondary, color: colors.textSecondary },
  rowValue: { ...typography.rowTitle, color: colors.text, flexShrink: 1, textAlign: "right" },
  rule: { height: 1, backgroundColor: colors.border, marginVertical: spacing.xs },
  person: { flexDirection: "row", alignItems: "center", gap: spacing.md, minHeight: 56 },
  avatar: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.accent,
  },
  initial: { ...typography.labelSmall, color: colors.white },
  personText: { flex: 1 },
  personName: { ...typography.rowTitle, color: colors.text },
  note: { ...typography.captionSmall, color: colors.textSecondary },
  owes: { color: colors.danger },
  shareAmount: { ...typography.rowTitle, color: colors.text },
  footnote: { ...typography.captionSmall, color: colors.textSecondary },
});
