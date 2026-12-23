import { formatMoney, type Money } from "@app/shared";
import { Button, colors, radius, spacing, typography } from "@app/ui";
import type { TFunction } from "i18next";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text as NativeText, View } from "react-native";
import { TripScreen, WithTrip } from "../../viajes";
import type { Expense, Settlement } from "../api";
import { useSavedExpenseData } from "../useExpenses";
import type { OutboxEntry } from "./outbox";
import { type ReviewActions, useReviewActions } from "./reviewActions";
import { useReviewEntries } from "./useOutbox";

/**
 * «Cambios por revisar» (spec §2.5): lo hecho sin conexión que el servidor no aceptó tal cual. Cada
 * cambio dice por qué espera y deja elegir; nunca se resuelve a escondidas. Sin boceto: sigue el
 * aspecto de las pantallas de gastos.
 */
export function ReviewChangesScreen({ tripId }: { tripId: string }) {
  return (
    <WithTrip tripId={tripId}>
      {(trip) => <Review tripId={trip.id} tripName={trip.name} />}
    </WithTrip>
  );
}

function Review({ tripId, tripName }: { tripId: string; tripName: string }) {
  const { t } = useTranslation();
  const entries = useReviewEntries(tripId);
  const actions = useReviewActions();
  const saved = useSavedExpenseData(tripId);
  return (
    <TripScreen
      label={tripName}
      title={t("gastos.review.title")}
      {...(entries.length > 0 ? { subtitle: t("gastos.review.lead") } : {})}
      gap={spacing.md}
    >
      {entries.length === 0 ? (
        <NativeText style={styles.empty}>{t("gastos.review.empty")}</NativeText>
      ) : (
        entries.map((entry) => (
          <ReviewCard
            key={entry.seq}
            entry={entry}
            actions={actions}
            expenses={saved.expenses ?? []}
            settlements={saved.settlements ?? []}
          />
        ))
      )}
    </TripScreen>
  );
}

type Payload = { description?: string; amount?: Money; amountMinor?: number };
const payloadOf = (entry: OutboxEntry): Payload => entry.payload ?? {};

const money = (expense: { amount: Money }) => formatMoney(expense.amount);

function entryTitle(t: TFunction, entry: OutboxEntry, expenses: Expense[]): string {
  const payload = payloadOf(entry);
  const known = expenses.find((expense) => expense.id === entry.targetId)?.description;
  const description = payload.description ?? known ?? t("gastos.review.entry.unknownExpense");
  switch (entry.kind) {
    case "createExpense":
      return t("gastos.review.entry.createExpense", {
        description,
        amount: payload.amount === undefined ? "" : formatMoney(payload.amount),
      });
    case "recordSettlement": {
      const currency = expenses[0]?.converted.currency ?? "EUR";
      return t("gastos.review.entry.recordSettlement", {
        amount: formatMoney({ amountMinor: payload.amountMinor ?? 0, currency }),
      });
    }
    default:
      return t(`gastos.review.entry.${entry.kind}`, { description });
  }
}

/** Qué se dice y qué botones salen, según por qué espera el cambio. */
function ReviewCard({
  entry,
  actions,
  expenses,
  settlements,
}: {
  entry: OutboxEntry;
  actions: ReviewActions;
  expenses: Expense[];
  settlements: Settlement[];
}) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const { review } = entry;
  if (review === undefined) return null;
  const act = (run: (entry: OutboxEntry) => Promise<void>) => () => {
    setBusy(true);
    run(entry)
      .catch(() => undefined)
      .finally(() => {
        setBusy(false);
      });
  };
  const button = (
    label: string,
    run: (entry: OutboxEntry) => Promise<void>,
    variant: "primary" | "secondary" = "secondary",
  ) => <Button key={label} label={label} variant={variant} disabled={busy} onPress={act(run)} />;
  const payload = payloadOf(entry);
  let body: string[] = [];
  let buttons: React.ReactNode[] = [];
  switch (review.reason) {
    case "duplicate": {
      body = [duplicateText(t, entry, review.otherIds, expenses, settlements)];
      buttons = [
        button(t("gastos.review.duplicate.deleteMine"), actions.deleteMine, "primary"),
        button(t("gastos.review.duplicate.different"), actions.different),
      ];
      break;
    }
    case "changed": {
      if (entry.kind === "deleteExpense") {
        body = [
          t("gastos.review.changed.delete", {
            description: review.current.description,
            amount: money(review.current),
          }),
        ];
        buttons = [
          button(t("gastos.review.changed.deleteAnyway"), actions.deleteAnyway, "primary"),
          button(t("gastos.review.changed.keep"), actions.discard),
        ];
      } else {
        body = [
          t("gastos.review.changed.update"),
          t("gastos.review.changed.mine", {
            description: payload.description ?? "",
            amount: payload.amount === undefined ? "" : formatMoney(payload.amount),
          }),
          t("gastos.review.changed.theirs", {
            description: review.current.description,
            amount: money(review.current),
          }),
        ];
        buttons = [
          button(t("gastos.review.changed.keepMine"), actions.keepMine, "primary"),
          button(t("gastos.review.changed.keepTheirs"), actions.discard),
        ];
      }
      break;
    }
    case "deleted": {
      const recreate = entry.kind === "updateExpense";
      body = [
        review.deletedBy === ""
          ? t("gastos.review.deleted.byUnknown")
          : t("gastos.review.deleted.by", { name: review.deletedBy }),
        ...(recreate ? [] : [t("gastos.review.deleted.alreadyGone")]),
      ];
      buttons = [
        ...(recreate
          ? [button(t("gastos.review.deleted.recreate"), actions.recreate, "primary")]
          : []),
        button(t("gastos.review.discard"), actions.discard),
      ];
      break;
    }
    case "rejected": {
      body = [rejectedText(t, review.status, review.code)];
      buttons = [
        ...(canRetry(review.status, review.code)
          ? [button(t("gastos.review.retry"), actions.retry, "primary")]
          : []),
        button(t("gastos.review.discard"), actions.discard),
      ];
      break;
    }
  }
  return (
    <View style={styles.card}>
      <NativeText accessibilityRole="header" style={styles.title}>
        {entryTitle(t, entry, expenses)}
      </NativeText>
      {body.map((line) => (
        <NativeText key={line} style={styles.body}>
          {line}
        </NativeText>
      ))}
      <View style={styles.actions}>{buttons}</View>
    </View>
  );
}

/** Fallos pasajeros del servidor (5xx, 429, 408) y la falta de tipo de cambio: pueden arreglarse solos. */
function canRetry(status: number, code: string): boolean {
  return (
    status >= 500 ||
    status === 429 ||
    status === 408 ||
    (status === 503 && code === "RATES_UNAVAILABLE")
  );
}

function rejectedText(t: TFunction, status: number, code: string): string {
  if (status === 503 && code === "RATES_UNAVAILABLE") return t("gastos.review.rejected.rates");
  if (canRetry(status, code)) return t("gastos.review.rejected.transient");
  if (status === 403) return t("gastos.review.rejected.forbidden");
  if (status === 404) return t("gastos.review.rejected.notFound");
  if (status === 409 && code === "ID_CONFLICT") return t("gastos.review.rejected.idConflict");
  return t("gastos.review.rejected.other");
}

function duplicateText(
  t: TFunction,
  entry: OutboxEntry,
  otherIds: string[],
  expenses: Expense[],
  settlements: Settlement[],
): string {
  if (entry.kind === "recordSettlement") {
    const other = settlements.find((settlement) => otherIds.includes(settlement.id));
    return other === undefined
      ? t("gastos.review.duplicate.unknown")
      : t("gastos.review.duplicate.payment", {
          name: other.createdBy.name,
          amount: formatMoney(other.amount),
        });
  }
  const other = expenses.find((expense) => otherIds.includes(expense.id));
  return other === undefined
    ? t("gastos.review.duplicate.unknown")
    : t("gastos.review.duplicate.expense", {
        name: other.createdBy.name,
        description: other.description,
        amount: formatMoney(other.converted),
      });
}

const styles = StyleSheet.create({
  empty: { ...typography.secondary, color: colors.textBody, paddingVertical: spacing.lg },
  card: {
    gap: spacing.sm2,
    padding: spacing.lg,
    borderRadius: radius.chip,
    backgroundColor: colors.white,
  },
  title: { ...typography.rowTitle, color: colors.text },
  body: { ...typography.bodySmall, color: colors.textBody },
  actions: { gap: spacing.sm, marginTop: spacing.xs },
});
