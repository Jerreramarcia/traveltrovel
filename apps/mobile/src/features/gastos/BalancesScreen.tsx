import { formatMoney, type Money } from "@app/shared";
import { Button, colors, controlHeight, radius, spacing, typography } from "@app/ui";
import { useRouter } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Share, StyleSheet, Text as NativeText, View } from "react-native";
import { TextAction } from "../../ui";
import { canEditExpenses, TripScreen, type Trip } from "../viajes";
import type { BalancePerson, Balances, Settlement, Transfer } from "./api";
import { debtView, nameOf, bold, ProvisionalNote, Rich, SectionLabel } from "./parts";
import { useDeleteSettlement, useExpensesText, useRemindDebt } from "./useExpenses";
import { WithBalances } from "./WithBalances";

/**
 * «Saldos del grupo» (boceto 23): total, tu parte y tu saldo, cómo liquidar, el balance de cada
 * persona y los pagos registrados. Quien solo ve no marca pagos, ni recuerda, ni exporta.
 */
export function BalancesScreen({ tripId }: { tripId: string }) {
  return (
    <WithBalances tripId={tripId}>
      {(trip, balances, meId, pendingCount) => (
        <Saldos trip={trip} balances={balances} meId={meId} pendingCount={pendingCount} />
      )}
    </WithBalances>
  );
}

const money = (amountMinor: number, like: Money): Money => ({
  amountMinor,
  currency: like.currency,
});

/** Lo que te deben o debes, según el signo de tu saldo. */
function BalanceBanner({ balance }: { balance: Money }) {
  const { t } = useTranslation();
  const owed = balance.amountMinor > 0;
  const owes = balance.amountMinor < 0;
  const amount = formatMoney(money(Math.abs(balance.amountMinor), balance));
  return (
    <View style={[styles.banner, owes && styles.bannerOwe, !owed && !owes && styles.bannerEven]}>
      <NativeText style={[styles.bannerText, owes && styles.owe, !owed && !owes && styles.even]}>
        {owed
          ? t("gastos.balances.owed", { amount })
          : owes
            ? t("gastos.balances.owe", { amount })
            : t("gastos.balances.even")}
      </NativeText>
    </View>
  );
}

function Saldos({
  trip,
  balances,
  meId,
  pendingCount,
}: {
  trip: Trip;
  balances: Balances;
  meId: string | undefined;
  /** Cambios sin enviar: los saldos los calculó el móvil (provisionales). */
  pendingCount: number;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const loadText = useExpensesText(trip.id);
  const remind = useRemindDebt(trip.id);
  const undo = useDeleteSettlement(trip.id);
  const canWrite = canEditExpenses(trip);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { people, transfers, settlements } = balances;
  const mine = people.find((person) => person.participantId === meId);
  // Tú primero, como en el boceto; el resto en el orden de la API.
  const ordered = [...people].sort(
    (a, b) => Number(b.participantId === meId) - Number(a.participantId === meId),
  );
  const strongest = Math.max(1, ...people.map((person) => Math.abs(person.balance.amountMinor)));
  const guests = people.filter((person) => person.kind === "guest" && person.active);

  async function exportSummary() {
    setBusy(true);
    setNotice(null);
    try {
      const result = await loadText();
      if (result.ok) await Share.share({ message: result.data.text });
      else setNotice(t("gastos.balances.exportError"));
    } catch {
      // El menú de compartir falló o se cerró con error: no hay nada que enseñar.
    } finally {
      setBusy(false);
    }
  }

  async function remindDebtor(transfer: Transfer) {
    setNotice(null);
    const result = await remind({ from: transfer.from, to: transfer.to });
    setNotice(
      result.ok
        ? t("gastos.balances.reminded")
        : result.code === "REMINDER_TOO_SOON"
          ? t("gastos.balances.remindTooSoon")
          : t("gastos.balances.remindError"),
    );
  }

  async function undoSettlement(settlement: Settlement) {
    setNotice(null);
    setBusy(true);
    const result = await undo(settlement.id);
    if (!result.ok) setNotice(t("gastos.balances.undoError"));
    setBusy(false);
  }

  return (
    <TripScreen
      label={t("gastos.tripLabel", { trip: trip.name, count: people.length })}
      title={t("gastos.balances.title")}
      gap={spacing.sm}
      {...(canWrite
        ? {
            footer: (
              <Button
                label={t("gastos.balances.export")}
                variant="secondary"
                disabled={busy}
                onPress={() => {
                  void exportSummary();
                }}
              />
            ),
          }
        : {})}
    >
      <View style={styles.totals}>
        <View style={styles.totalsRow}>
          <View>
            <NativeText style={styles.totalsLabel}>{t("gastos.balances.total")}</NativeText>
            <NativeText style={styles.totalsValue}>{formatMoney(balances.total)}</NativeText>
          </View>
          <View style={styles.right}>
            <NativeText style={styles.totalsLabel}>{t("gastos.balances.myShare")}</NativeText>
            <NativeText style={styles.totalsValue}>{formatMoney(balances.myShare)}</NativeText>
          </View>
        </View>
        {mine !== undefined ? <BalanceBanner balance={mine.balance} /> : null}
        <ProvisionalNote count={pendingCount} />
      </View>

      <SectionLabel text={t("gastos.balances.howToSettle")} />
      {transfers.length === 0 ? (
        <NativeText style={styles.note}>{t("gastos.balances.allSettled")}</NativeText>
      ) : (
        transfers.map((transfer) => (
          <TransferRow
            key={`${transfer.from}-${transfer.to}`}
            transfer={transfer}
            people={people}
            meId={meId}
            canWrite={canWrite}
            onSettle={() => {
              router.push(`/viajes/${trip.id}/liquidar?from=${transfer.from}&to=${transfer.to}`);
            }}
            onRemind={() => {
              void remindDebtor(transfer);
            }}
          />
        ))
      )}
      {notice !== null ? (
        <NativeText accessibilityLiveRegion="polite" style={styles.note}>
          {notice}
        </NativeText>
      ) : null}

      <SectionLabel text={t("gastos.balances.byPerson")} />
      <View style={styles.card}>
        {ordered.map((person) => (
          <PersonBar
            key={person.participantId}
            person={person}
            isMe={person.participantId === meId}
            strongest={strongest}
          />
        ))}
      </View>
      {guests.map((guest) => (
        <NativeText key={guest.participantId} style={styles.note}>
          {t("gastos.balances.guestNote", { name: guest.name })}
        </NativeText>
      ))}

      {settlements.length > 0 ? (
        <>
          <SectionLabel text={t("gastos.balances.settlements")} />
          {settlements.map((settlement) => (
            <SettlementRow
              key={settlement.id}
              settlement={settlement}
              people={people}
              meId={meId}
              canWrite={canWrite}
              busy={busy}
              onUndo={() => {
                void undoSettlement(settlement);
              }}
            />
          ))}
        </>
      ) : null}
    </TripScreen>
  );
}

function TransferRow({
  transfer,
  people,
  meId,
  canWrite,
  onSettle,
  onRemind,
}: {
  transfer: Transfer;
  people: BalancePerson[];
  meId: string | undefined;
  canWrite: boolean;
  onSettle: () => void;
  onRemind: () => void;
}) {
  const { t } = useTranslation();
  const view = debtView(meId, transfer.from, transfer.to);
  const from = nameOf(people, transfer.from);
  const to = nameOf(people, transfer.to);
  const debtor = people.find((person) => person.participantId === transfer.from);
  // El aviso llega a la campana: solo a quien tiene cuenta, y nunca a ti mismo.
  const canRemind = canWrite && debtor?.kind === "member" && view !== "payer";
  const text =
    view === "payee"
      ? t("gastos.balances.youPayee", {
          name: bold(from),
          you: bold(t("gastos.balances.youLower")),
        })
      : view === "payer"
        ? t("gastos.balances.youPayer", {
            name: bold(to),
            you: bold(t("gastos.balances.youUpper")),
          })
        : t("gastos.balances.thirdParty", { from: bold(from), to: bold(to) });
  return (
    <View style={styles.transfer}>
      <View style={styles.transferRow}>
        <View style={styles.transferText}>
          <Rich style={styles.transferName} text={text} />
          <NativeText style={styles.transferAmount}>{formatMoney(transfer.amount)}</NativeText>
        </View>
        {canWrite ? (
          <Button
            label={t("gastos.balances.markPaid")}
            variant="accent"
            size="compact"
            onPress={onSettle}
          />
        ) : null}
      </View>
      {canRemind ? (
        <View style={styles.remind}>
          <TextAction size="small" label={t("gastos.balances.remind")} onPress={onRemind} />
        </View>
      ) : null}
    </View>
  );
}

/** Barra con el cero en el centro: a la derecha lo que te deben, a la izquierda lo que debes. */
function PersonBar({
  person,
  isMe,
  strongest,
}: {
  person: BalancePerson;
  isMe: boolean;
  strongest: number;
}) {
  const { t } = useTranslation();
  const amount = person.balance.amountMinor;
  const share = `${String(Math.round((Math.abs(amount) / strongest) * 50))}%` as const;
  const sign = amount > 0 ? "+" : amount < 0 ? "\u2212" : "";
  const name = isMe ? t("gastos.balances.you") : person.name;
  const color = amount > 0 ? colors.accent : amount < 0 ? colors.danger : colors.textSecondary;
  return (
    <View style={styles.person}>
      <View style={styles.personName}>
        <NativeText numberOfLines={1} style={styles.personNameText}>
          {name}
        </NativeText>
        {person.active ? null : (
          <NativeText style={styles.gone}>{t("gastos.balances.gone")}</NativeText>
        )}
      </View>
      <View style={styles.track}>
        {amount === 0 ? null : (
          <View
            style={[
              styles.bar,
              amount > 0
                ? { left: "50%", width: share, backgroundColor: colors.accent }
                : { right: "50%", width: share, backgroundColor: colors.danger },
            ]}
          />
        )}
      </View>
      <NativeText style={[styles.personAmount, { color }]}>
        {`${sign}${formatMoney(money(Math.abs(amount), person.balance))}`}
      </NativeText>
    </View>
  );
}

function SettlementRow({
  settlement,
  people,
  meId,
  canWrite,
  busy,
  onUndo,
}: {
  settlement: Settlement;
  people: BalancePerson[];
  meId: string | undefined;
  canWrite: boolean;
  busy: boolean;
  onUndo: () => void;
}) {
  const { t } = useTranslation();
  const view = debtView(meId, settlement.from, settlement.to);
  const amount = formatMoney(settlement.amount);
  const from = nameOf(people, settlement.from);
  const to = nameOf(people, settlement.to);
  const text =
    view === "payee"
      ? t("gastos.balances.settlementPaidYou", { from, amount })
      : view === "payer"
        ? t("gastos.balances.settlementYouPaid", { to, amount })
        : t("gastos.balances.settlementThird", { from, to, amount });
  return (
    <View style={styles.settlement}>
      <View style={styles.transferText}>
        <NativeText style={styles.settlementText}>{text}</NativeText>
        <NativeText style={styles.transferAmount}>
          {t(`gastos.methods.${settlement.method}`)}
        </NativeText>
      </View>
      {canWrite ? (
        <TextAction
          size="small"
          label={t("gastos.balances.undo")}
          disabled={busy}
          onPress={onUndo}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  totals: {
    gap: spacing.sm2,
    padding: spacing.lg,
    borderRadius: radius.sm,
    backgroundColor: colors.white,
  },
  totalsRow: { flexDirection: "row", justifyContent: "space-between", gap: spacing.md },
  right: { alignItems: "flex-end" },
  totalsLabel: { ...typography.captionSmall, color: colors.textSecondary },
  totalsValue: { ...typography.title, color: colors.text },
  banner: {
    paddingVertical: spacing.sm2 - 1,
    paddingHorizontal: spacing.md,
    borderRadius: spacing.sm2,
    backgroundColor: colors.accentLight,
  },
  bannerOwe: { backgroundColor: colors.dangerLight },
  bannerEven: { backgroundColor: colors.neutralLight },
  bannerText: { ...typography.label, color: colors.accent },
  owe: { color: colors.danger },
  even: { color: colors.textSecondary },
  note: { ...typography.captionTiny, color: colors.textSecondary, lineHeight: 17 },
  transfer: {
    gap: spacing.xs,
    padding: spacing.md,
    borderRadius: radius.sm,
    backgroundColor: colors.white,
  },
  transferRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm2 },
  transferText: { flex: 1 },
  transferName: { ...typography.bodyText, color: colors.text },
  transferAmount: { ...typography.captionSmall, color: colors.textSecondary },
  remind: { alignItems: "flex-start" },
  card: {
    padding: spacing.md,
    borderRadius: radius.sm,
    backgroundColor: colors.white,
  },
  person: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm2,
    minHeight: 34,
  },
  personName: { width: 64 },
  personNameText: { ...typography.bodySmall, color: colors.text },
  gone: { ...typography.footnote, color: colors.textSecondary },
  track: {
    flex: 1,
    height: spacing.sm2,
    borderRadius: spacing.xs + 1,
    backgroundColor: colors.neutralLight,
  },
  bar: { position: "absolute", top: 0, bottom: 0, borderRadius: spacing.xs + 1 },
  personAmount: { ...typography.labelSmall, minWidth: 70, textAlign: "right" },
  settlement: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm2,
    minHeight: controlHeight.min,
    paddingVertical: spacing.sm2,
    paddingHorizontal: spacing.md,
    borderRadius: radius.sm,
    backgroundColor: colors.white,
  },
  settlementText: { ...typography.bodySmall, color: colors.text },
});
