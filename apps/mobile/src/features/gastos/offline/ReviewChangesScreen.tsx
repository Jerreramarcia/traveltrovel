import { type Currency, formatMoney, type Money } from "@app/shared";
import { Button, colors, radius, spacing, typography } from "@app/ui";
import type { TFunction } from "i18next";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text as NativeText, View } from "react-native";
import { FieldError } from "../../../ui";
import { useTravelers } from "../../grupo";
import { TripScreen, WithTrip } from "../../viajes";
import type { Expense, Settlement } from "../api";
import { categoryLabel } from "../parts";
import { useSavedExpenseData } from "../useExpenses";
import type { OutboxEntry } from "./outbox";
import { lastIntentIsDelete, type ReviewActions, useReviewActions } from "./reviewActions";
import { useOutbox, useProfileId, useReviewEntries } from "./useOutbox";

/**
 * «Cambios por revisar» (spec §2.5): lo hecho sin conexión que el servidor no aceptó tal cual. Cada
 * cambio dice por qué espera y deja elegir; nunca se resuelve a escondidas. Sin boceto: sigue el
 * aspecto de las pantallas de gastos.
 */
export function ReviewChangesScreen({ tripId }: { tripId: string }) {
  return (
    <WithTrip tripId={tripId}>
      {(trip) => <Review tripId={trip.id} tripName={trip.name} currency={trip.currency} />}
    </WithTrip>
  );
}

function Review({
  tripId,
  tripName,
  currency,
}: {
  tripId: string;
  tripName: string;
  currency: Currency;
}) {
  const { t } = useTranslation();
  const entries = useReviewEntries(tripId);
  const actions = useReviewActions();
  const saved = useSavedExpenseData(tripId);
  const queue = useOutbox(useProfileId());
  const people = useTravelers(tripId).data?.members ?? [];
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
            currency={currency}
            people={people}
            canRecreate={!lastIntentIsDelete(queue, entry)}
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

function entryTitle(
  t: TFunction,
  entry: OutboxEntry,
  expenses: Expense[],
  currency: Currency,
): string {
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
  currency,
  people,
  canRecreate,
  expenses,
  settlements,
}: {
  entry: OutboxEntry;
  actions: ReviewActions;
  currency: Currency;
  people: { participantId: string; name: string }[];
  canRecreate: boolean;
  expenses: Expense[];
  settlements: Settlement[];
}) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const { review } = entry;
  if (review === undefined) return null;
  const act = (run: (entry: OutboxEntry) => Promise<void>) => () => {
    setBusy(true);
    setFailed(false);
    run(entry)
      .catch(() => {
        // No se pudo guardar la decisión: nada quedó a medias, se puede repetir.
        setFailed(true);
      })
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
            name: whoChanged(t, review.current),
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
          t("gastos.review.changed.update", { name: whoChanged(t, review.current) }),
          ...versionLines(t, payload, review.current, people),
        ];
        buttons = [
          button(t("gastos.review.changed.keepMine"), actions.keepMine, "primary"),
          button(t("gastos.review.changed.keepTheirs"), actions.discard),
        ];
      }
      break;
    }
    case "deleted": {
      const recreate = entry.kind === "updateExpense" && canRecreate;
      body = [
        review.deletedBy === ""
          ? t("gastos.review.deleted.byUnknown")
          : t("gastos.review.deleted.by", { name: review.deletedBy }),
        ...(entry.kind === "updateExpense"
          ? []
          : [
              t(
                entry.kind === "undoSettlement"
                  ? "gastos.review.deleted.alreadyGonePayment"
                  : "gastos.review.deleted.alreadyGone",
              ),
            ]),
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
        {entryTitle(t, entry, expenses, currency)}
      </NativeText>
      {body.map((line) => (
        <NativeText key={line} style={styles.body}>
          {line}
        </NativeText>
      ))}
      {failed ? <FieldError message={t("gastos.review.error")} /> : null}
      <View style={styles.actions}>{buttons}</View>
    </View>
  );
}

/** Quién cambió el gasto, o «Otra persona» si no consta. */
const whoChanged = (t: TFunction, current: Expense): string =>
  current.updatedBy?.name ?? t("gastos.review.changed.someone");

type Facts = Record<"payer" | "split" | "category" | "date", string>;
const FACTS = ["payer", "split", "category", "date"] as const;

type EditPayload = {
  description?: string;
  amount?: Money;
  category?: Expense["category"];
  spentAt?: string;
  paidBy?: string;
  split?: {
    mode: "equal" | "exact";
    participants?: string[];
    shares?: { participantId: string; amountMinor: number }[];
  };
};

/**
 * «Tu versión» y «Su versión»: descripción e importe siempre, y de lo demás (quién pagó, reparto,
 * categoría y día) solo lo que difiere, para que no se lean iguales cuando no lo son.
 */
function versionLines(
  t: TFunction,
  mine: Payload,
  current: Expense,
  people: { participantId: string; name: string }[],
): string[] {
  const edit = mine as EditPayload;
  const known = new Map<string, string>([
    ...people.map((person) => [person.participantId, person.name] as [string, string]),
    [current.paidBy.participantId, current.paidBy.name],
    ...current.shares.map((share) => [share.participantId, share.name] as [string, string]),
  ]);
  const name = (id: string) => known.get(id) ?? id;
  const list = (items: string[]) => [...items].sort((a, b) => a.localeCompare(b)).join(", ");
  const currency = edit.amount?.currency ?? current.amount.currency;
  const mineFacts: Facts = {
    payer: edit.paidBy === undefined ? "" : name(edit.paidBy),
    split:
      edit.split === undefined
        ? ""
        : edit.split.mode === "equal"
          ? list((edit.split.participants ?? []).map(name))
          : list(
              (edit.split.shares ?? []).map(
                (share) =>
                  `${name(share.participantId)} ${formatMoney({ amountMinor: share.amountMinor, currency })}`,
              ),
            ),
    category: edit.category === undefined ? "" : categoryLabel(t, edit.category),
    date: edit.spentAt?.slice(0, 10) ?? "",
  };
  const theirFacts: Facts = {
    payer: current.paidBy.name,
    split:
      current.splitMode === "equal"
        ? list(current.shares.map((share) => share.name))
        : list(current.shares.map((share) => `${share.name} ${formatMoney(share.amount)}`)),
    category: categoryLabel(t, current.category),
    date: current.spentAt.slice(0, 10),
  };
  const differing = FACTS.filter((fact) => mineFacts[fact] !== theirFacts[fact]);
  const line = (key: "mine" | "theirs", description: string, amount: string, facts: Facts) =>
    t(`gastos.review.changed.${key}`, {
      description,
      amount: [
        amount,
        ...differing.map((fact) =>
          t(`gastos.review.changed.field.${fact}`, { value: facts[fact] }),
        ),
      ].join(" · "),
    });
  return [
    line(
      "mine",
      edit.description ?? "",
      edit.amount === undefined ? "" : formatMoney(edit.amount),
      mineFacts,
    ),
    line("theirs", current.description, money(current), theirFacts),
  ];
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
        amount: formatMoney(other.amount),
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
