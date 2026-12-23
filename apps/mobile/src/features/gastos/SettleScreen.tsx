import { formatAmount, formatMoney, parseAmount } from "@app/shared";
import {
  borderWidth,
  Button,
  colors,
  controlHeight,
  Icon,
  type IconName,
  iconSize,
  radius,
  spacing,
  typography,
} from "@app/ui";
import { useRouter } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text as NativeText, View } from "react-native";
import { FieldError, TextField } from "../../ui";
import { TripScreen, type Trip } from "../viajes";
import type { Balances, SettlementMethod } from "./api";
import { BigAvatar, canWriteExpenses, debtView, nameOf, bold, Rich } from "./parts";
import { useCreateSettlement, useRemindDebt } from "./useExpenses";
import { WithBalances } from "./WithBalances";

/**
 * «Liquidar deuda» (boceto 46): cómo se pagó y cuánto, para registrar el pago de `from` a `to`.
 * Solo registra: la app no mueve dinero. Los textos cambian según seas quien cobra, quien debe o
 * un tercero.
 */
export function SettleScreen({ tripId, from, to }: { tripId: string; from: string; to: string }) {
  return (
    <WithBalances tripId={tripId}>
      {(trip, balances, meId) => (
        <Settle trip={trip} balances={balances} meId={meId} from={from} to={to} />
      )}
    </WithBalances>
  );
}

const METHODS: { method: SettlementMethod; icon: IconName }[] = [
  { method: "cash", icon: "wallet" },
  { method: "transfer", icon: "card" },
  { method: "other", icon: "euro" },
];

function Settle({
  trip,
  balances,
  meId,
  from,
  to,
}: {
  trip: Trip;
  balances: Balances;
  meId: string | undefined;
  from: string;
  to: string;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const create = useCreateSettlement(trip.id);
  const remind = useRemindDebt(trip.id);
  // La deuda se fija al abrir: al pagarla entera los saldos se recargan sin ella y, si se leyera
  // de ahí, «Esa deuda ya no existe» parpadearía antes de pasar a «Pago registrado».
  const [debt] = useState(() =>
    balances.transfers.find((transfer) => transfer.from === from && transfer.to === to),
  );
  const [method, setMethod] = useState<SettlementMethod>("cash");
  const [text, setText] = useState(debt === undefined ? "" : formatAmount(debt.amount));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const view = debtView(meId, from, to);
  const fromName = nameOf(balances.people, from);
  const toName = nameOf(balances.people, to);
  const debtor = balances.people.find((person) => person.participantId === from);
  // «Cómo te ha pagado» solo se cuenta bien desde quien cobra; el avatar es la otra persona.
  const other = view === "payee" ? fromName : view === "payer" ? toName : fromName;

  if (debt === undefined || !canWriteExpenses(trip)) {
    // La deuda se saldó o cambió mientras tanto (o te enviaron aquí sin permiso).
    return (
      <TripScreen
        label={t("gastos.settle.label")}
        title={t("gastos.settle.label")}
        subtitle={t("gastos.settle.gone")}
        footer={
          <Button
            label={t("gastos.settled.back")}
            onPress={() => {
              router.dismissTo(`/viajes/${trip.id}/saldos`);
            }}
          />
        }
      />
    );
  }

  const amount = formatMoney(debt.amount);
  const title =
    view === "payee"
      ? t("gastos.settle.titlePayee", { name: fromName, amount })
      : view === "payer"
        ? t("gastos.settle.titlePayer", { to: toName, amount })
        : t("gastos.settle.titleThird", { from: fromName, to: toName, amount });
  const ask =
    view === "payee"
      ? t("gastos.settle.askPayee")
      : view === "payer"
        ? t("gastos.settle.askPayer")
        : t("gastos.settle.askThird", { name: fromName });

  async function submit() {
    if (debt === undefined) return;
    const amountMinor = parseAmount(text, debt.amount.currency);
    if (amountMinor === null || amountMinor > debt.amount.amountMinor) {
      setError(t("gastos.settle.amountInvalid"));
      return;
    }
    setBusy(true);
    setError(null);
    const result = await create({ from, to, amountMinor, method });
    if (!result.ok) {
      setError(t("gastos.settle.error"));
      setBusy(false);
      return;
    }
    router.replace(`/viajes/${trip.id}/pagado?from=${from}&to=${to}`);
  }

  async function sendReminder() {
    setNotice(null);
    const result = await remind({ from, to });
    setNotice(
      result.ok
        ? t("gastos.balances.reminded")
        : result.code === "REMINDER_TOO_SOON"
          ? t("gastos.balances.remindTooSoon")
          : t("gastos.balances.remindError"),
    );
  }

  return (
    <TripScreen
      label={t("gastos.settle.label")}
      title={title}
      subtitle={view === "payer" ? t("gastos.settle.leadPayer") : t("gastos.settle.lead")}
      gap={spacing.sm}
      footer={
        <>
          <Button
            label={t("gastos.settle.submit")}
            loading={busy}
            onPress={() => {
              void submit();
            }}
          />
          {debtor?.kind === "member" && view !== "payer" ? (
            <Button
              label={t("gastos.settle.remind", { name: fromName })}
              variant="secondary"
              disabled={busy}
              onPress={() => {
                void sendReminder();
              }}
            />
          ) : null}
        </>
      }
    >
      <View style={styles.who}>
        <BigAvatar name={other} />
        <NativeText style={styles.whoText}>{`${other} · ${trip.name}`}</NativeText>
      </View>
      <NativeText accessibilityRole="header" style={styles.ask}>
        {ask}
      </NativeText>
      {METHODS.map(({ method: option, icon }) => (
        <MethodRow
          key={option}
          icon={icon}
          title={t(`gastos.methods.${option}`)}
          hint={t(`gastos.methods.${option}Hint`)}
          selected={method === option}
          onPress={() => {
            setMethod(option);
          }}
        />
      ))}
      <TextField
        label={view === "payee" ? t("gastos.settle.amountPayee") : t("gastos.settle.amountPayer")}
        value={text}
        onChangeText={setText}
        icon="euro"
        keyboardType="numeric"
        hint={view === "payer" ? t("gastos.settle.amountHintPayer") : t("gastos.settle.amountHint")}
      />
      {error !== null ? <FieldError message={error} /> : null}
      {notice !== null ? (
        <NativeText accessibilityLiveRegion="polite" style={styles.notice}>
          {notice}
        </NativeText>
      ) : null}
      <View style={styles.infoCard}>
        <Icon name="shield" size={iconSize.row} color={colors.accent} />
        <Rich
          style={styles.info}
          text={t("gastos.settle.note", { registers: bold(t("gastos.settle.noteRegisters")) })}
        />
      </View>
    </TripScreen>
  );
}

function MethodRow({
  icon,
  title,
  hint,
  selected,
  onPress,
}: {
  icon: IconName;
  title: string;
  hint: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={`${title}, ${hint}`}
      accessibilityState={{ checked: selected, selected }}
      onPress={onPress}
      style={[styles.method, selected && styles.methodSelected]}
    >
      <View style={[styles.radio, selected && styles.radioSelected]}>
        {selected ? <View style={styles.radioDot} /> : null}
      </View>
      <Icon
        name={icon}
        size={iconSize.back}
        color={selected ? colors.accent : colors.textSecondary}
      />
      <View style={styles.methodText}>
        <NativeText style={styles.methodTitle}>{title}</NativeText>
        <NativeText style={styles.methodHint}>{hint}</NativeText>
      </View>
    </Pressable>
  );
}

const RADIO = 22;

const styles = StyleSheet.create({
  who: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  whoText: { ...typography.caption, color: colors.textSecondary },
  ask: { ...typography.labelSmall, color: colors.text },
  method: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    minHeight: 56,
    paddingVertical: spacing.sm2,
    paddingHorizontal: spacing.md2,
    borderRadius: radius.sm,
    borderWidth: borderWidth.thin,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  methodSelected: {
    borderWidth: borderWidth.mark,
    borderColor: colors.accent,
    backgroundColor: colors.accentTint,
  },
  radio: {
    width: RADIO,
    height: RADIO,
    borderRadius: RADIO / 2,
    borderWidth: borderWidth.mark,
    borderColor: colors.borderInput,
    alignItems: "center",
    justifyContent: "center",
  },
  radioSelected: { borderColor: colors.accent },
  radioDot: { width: 12, height: 12, borderRadius: 6, backgroundColor: colors.accent },
  methodText: { flex: 1 },
  methodTitle: { ...typography.bodyStrong, color: colors.text },
  methodHint: { ...typography.captionSmall, color: colors.textSecondary },
  notice: { ...typography.caption, color: colors.textBody },
  infoCard: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.sm2,
    padding: spacing.md,
    minHeight: controlHeight.min,
    borderRadius: radius.sm,
    backgroundColor: colors.white,
  },
  info: { flex: 1, ...typography.bodySmall, color: colors.textBody },
});
