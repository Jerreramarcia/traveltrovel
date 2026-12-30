import {
  CURRENCY_SYMBOLS,
  type Currency,
  formatAmount,
  type Money,
  parseAmount,
} from "@app/shared";
import {
  borderWidth,
  Button,
  colors,
  Icon,
  radius,
  spacing,
  typography,
  controlHeight,
} from "@app/ui";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text as NativeText, TextInput, View } from "react-native";
import { CurrencyPicker, FieldError, TextField } from "../../ui";
import { getNetwork } from "../sinconexion";
import { StateScreen } from "../sistema";
import { type Traveler, useTravelers } from "../grupo";
import { canEditExpenses, type Trip, TripScreen, WithTrip } from "../viajes";
import type {
  Expense,
  ExpenseCategory,
  ExpenseInput,
  ExpenseList,
  ReceiptReading,
  TripRates,
} from "./api";
import { ChargedAmountField } from "./ChargedAmountField";
import {
  computeSplit,
  estimateConverted,
  formatLocalDate,
  formatLocalTime,
  parseLocalDateTime,
  type SplitMode,
} from "./expenseDraft";
import { categoryLabel } from "./parts";
import { SelectField } from "./SelectField";
import { SplitEditor, type SplitPerson } from "./SplitEditor";
import {
  expensesListKey,
  ratesKey,
  useCreateExpense,
  useExpensesSummary,
  useUpdateExpense,
} from "./useExpenses";
import { WithExpense } from "./WithExpense";

const CATEGORIES: ExpenseCategory[] = ["food", "activities", "transport", "lodging"];
const NO_STOP = "";

/**
 * «Añadir gasto» (boceto) y su edición: importe y moneda, descripción, categoría, quién pagó,
 * entre quién se divide, parada del plan y fecha. En otra moneda se convierte al cambio del día o
 * a lo que cobró el banco (`ChargedAmountField`). `prefill` precarga lo leído de un ticket.
 * «Ticket» abre «Escanear ticket» (solo al añadir, y a quien puede apuntar gastos).
 */
export function ExpenseFormScreen({
  tripId,
  expenseId,
  prefill,
}: {
  tripId: string;
  expenseId?: string;
  prefill?: ReceiptReading;
}) {
  if (expenseId !== undefined) {
    return (
      <WithExpense tripId={tripId} expenseId={expenseId}>
        {(trip, expense, meId) => (
          <WithMembers trip={trip}>
            {(members) => <Form trip={trip} members={members} meId={meId} expense={expense} />}
          </WithMembers>
        )}
      </WithExpense>
    );
  }
  return (
    <WithTrip tripId={tripId}>
      {(trip) => (
        <WithMembers trip={trip}>
          {(members, meId) => (
            <Form
              trip={trip}
              members={members}
              meId={meId}
              {...(prefill === undefined ? {} : { prefill })}
            />
          )}
        </WithMembers>
      )}
    </WithTrip>
  );
}

/** Espera a los viajeros del viaje: dan los nombres y el orden del reparto. */
function WithMembers({
  trip,
  children,
}: {
  trip: Trip;
  children: (members: Traveler[], meId: string | undefined) => React.ReactNode;
}) {
  const { t } = useTranslation();
  const travelers = useTravelers(trip.id);
  if (travelers.data === undefined) {
    return travelers.isError ? (
      <StateScreen
        kind="error"
        message={t("grupo.section.error")}
        primary={{
          label: t("state.retry"),
          onPress: () => {
            void travelers.refetch();
          },
        }}
      />
    ) : (
      <StateScreen kind="loading" />
    );
  }
  const meId = travelers.data.members.find((member) => member.isMe)?.participantId;
  return <>{children(travelers.data.members, meId)}</>;
}

/** `YYYY-MM-DD` de un ticket a ese día con la hora de ahora; `null` si no se entiende. */
function receiptDay(date: string | null): Date | null {
  const match = date === null ? null : /^(\d{4})-(\d{2})-(\d{2})/.exec(date);
  if (match === null) return null;
  const now = new Date();
  const day = new Date(
    Number(match[1]),
    Number(match[2]) - 1,
    Number(match[3]),
    now.getHours(),
    now.getMinutes(),
  );
  return Number.isNaN(day.getTime()) ? null : day;
}

function Form({
  trip,
  members,
  meId,
  expense,
  prefill,
}: {
  trip: Trip;
  members: Traveler[];
  meId: string | undefined;
  expense?: Expense;
  prefill?: ReceiptReading;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const create = useCreateExpense(trip.id);
  const update = useUpdateExpense(trip.id, expense?.id ?? "", expense?.version ?? 1);
  const queryClient = useQueryClient();
  const summary = useExpensesSummary(trip.id);
  const tripCurrency = trip.currency;

  // Quien ya salió del viaje sigue en este gasto (si estaba) y no se ofrece en ningún otro.
  const people: SplitPerson[] = [
    ...members.map((member) => ({ id: member.participantId, name: member.name, active: true })),
    ...(expense === undefined
      ? []
      : [
          ...expense.shares.map((share) => ({
            id: share.participantId,
            name: share.name,
            active: share.active,
          })),
          {
            id: expense.paidBy.participantId,
            name: expense.paidBy.name,
            active: expense.paidBy.active,
          },
        ].filter(
          (person, index, all) =>
            !members.some((member) => member.participantId === person.id) &&
            all.findIndex((other) => other.id === person.id) === index,
        )),
  ];
  const order = people.map((person) => person.id);

  const [amountText, setAmountText] = useState(() =>
    expense !== undefined
      ? formatAmount(expense.amount)
      : prefill?.amount != null
        ? formatAmount(prefill.amount)
        : "",
  );
  const [currency, setCurrency] = useState<Currency>(
    expense?.amount.currency ?? prefill?.amount?.currency ?? tripCurrency,
  );
  const [description, setDescription] = useState(expense?.description ?? prefill?.merchant ?? "");
  const [category, setCategory] = useState<ExpenseCategory>(expense?.category ?? "food");
  const [paidBy, setPaidBy] = useState(
    expense?.paidBy.participantId ?? meId ?? members[0]?.participantId ?? "",
  );
  const [mode, setMode] = useState<SplitMode>(expense?.splitMode ?? "equal");
  const [included, setIncluded] = useState<string[]>(
    expense === undefined
      ? members.map((member) => member.participantId)
      : expense.shares.map((share) => share.participantId),
  );
  const [exact, setExact] = useState<Record<string, string>>(() =>
    expense?.splitMode === "exact"
      ? Object.fromEntries(
          expense.shares.map((share) => [share.participantId, formatAmount(share.amount)]),
        )
      : {},
  );
  const [stopId, setStopId] = useState(expense?.stopId ?? NO_STOP);
  const [spentAt] = useState(() =>
    expense !== undefined
      ? new Date(expense.spentAt)
      : (receiptDay(prefill?.date ?? null) ?? new Date()),
  );
  const [dateText, setDateText] = useState(formatLocalDate(spentAt));
  const [timeText, setTimeText] = useState(formatLocalTime(spentAt));
  const [charged, setCharged] = useState<string | null>(
    expense?.rateSource === "manual" && expense.amount.currency !== tripCurrency
      ? formatAmount(expense.converted)
      : null,
  );
  const [chargedReset, setChargedReset] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{
    description?: string;
    date?: string;
    charged?: string;
  }>({});

  const amountMinor = parseAmount(amountText, currency);
  const split = computeSplit({
    mode,
    order,
    included,
    exact,
    totalMinor: amountMinor,
    currency,
  });
  const foreign = currency !== tripCurrency;

  // Cambiar el importe, la moneda o la fecha invalida lo que cobró el banco.
  const dropCharged = () => {
    if (charged === null) return;
    setCharged(null);
    setChargedReset(true);
  };

  const lastRated = summary.data?.recent.find(
    (item) => item.amount.currency === currency && item.rate !== null,
  );
  const estimated =
    foreign && amountMinor !== null && lastRated?.rate != null
      ? estimateConverted(amountMinor, currency, lastRated.rate, lastRated.converted.currency)
      : null;
  const estimate: Money | null =
    estimated === null || lastRated === undefined
      ? null
      : { amountMinor: estimated, currency: lastRated.converted.currency };

  const payerOptions = people
    .filter((person) => person.active || person.id === expense?.paidBy.participantId)
    .map((person) => ({
      value: person.id,
      label:
        person.id === meId
          ? t("gastos.form.paidByMe", { name: person.name })
          : person.active
            ? person.name
            : `${person.name} ${t("gastos.form.gone")}`,
    }));
  const stopOptions = [
    { value: NO_STOP, label: t("gastos.form.noStop") },
    ...trip.days.flatMap((day) =>
      day.stops.map((stop) => ({
        value: stop.id,
        label: t("gastos.form.stopOption", { name: stop.place.name, day: day.dayNumber }),
      })),
    ),
  ];

  /** ¿Hay un tipo guardado para `code` (los tipos del viaje o un gasto guardado en esa moneda)? */
  function hasSavedRate(code: Currency): boolean {
    const rates = queryClient.getQueryData<TripRates>(ratesKey(trip.id));
    if (rates?.currency === tripCurrency && rates.rates[code] !== undefined) return true;
    const saved = [
      ...(queryClient.getQueryData<ExpenseList>(expensesListKey(trip.id))?.expenses ?? []),
      ...(summary.data?.recent ?? []),
    ];
    return saved.some((item) => item.amount.currency === code && item.rate !== null);
  }

  async function submit() {
    if (amountMinor === null || !split.valid) return;
    const errors: typeof fieldErrors = {};
    if (description.trim() === "") errors.description = t("gastos.form.descriptionRequired");
    const when = parseLocalDateTime(dateText, timeText);
    if (when === null) errors.date = t("gastos.form.dateInvalid");
    const chargedMinor =
      foreign && charged !== null ? parseAmount(charged, tripCurrency) : undefined;
    if (chargedMinor === null) errors.charged = t("gastos.form.charged.invalid");
    // Sin red, en otra moneda, el gasto se calcula con el último tipo guardado: si no hay ninguno,
    // hace falta lo que cobraron.
    if (foreign && chargedMinor === undefined && !getNetwork().online && !hasSavedRate(currency)) {
      errors.charged = t("gastos.form.charged.offline", { currency });
    }
    setFieldErrors(errors);
    if (
      when === null ||
      chargedMinor === null ||
      errors.description !== undefined ||
      errors.charged !== undefined
    ) {
      return;
    }

    const body: ExpenseInput = {
      description: description.trim(),
      category,
      amount: { amountMinor, currency },
      // Sin tocar fecha ni hora se conserva el instante original (segundos y la hora repetida del
      // cambio horario se perderían al releerlo de lo escrito).
      spentAt:
        expense !== undefined &&
        dateText === formatLocalDate(spentAt) &&
        timeText === formatLocalTime(spentAt)
          ? expense.spentAt
          : when.toISOString(),
      paidBy,
      stopId: stopId === NO_STOP ? null : stopId,
      split:
        mode === "equal"
          ? { mode: "equal", participants: split.shares.map((share) => share.participantId) }
          : { mode: "exact", shares: split.shares },
      ...(chargedMinor === undefined ? {} : { chargedMinor }),
    };
    setBusy(true);
    setError(null);
    const result = await (expense === undefined ? create(body) : update(body));
    if (!result.ok) {
      setError(
        result.code === "EXPENSE_CHANGED"
          ? t("gastos.form.changed")
          : result.code === "EXPENSE_DELETED"
            ? t("gastos.form.deleted")
            : result.code === "RATES_UNAVAILABLE"
              ? t("gastos.form.ratesUnavailable")
              : result.code === "SPLIT_MISMATCH"
                ? t("gastos.form.splitMismatch")
                : result.code === "PARTICIPANT_NOT_ACTIVE"
                  ? t("gastos.form.notActive")
                  : result.status === 403
                    ? t("gastos.form.forbidden")
                    : t("gastos.form.saveError"),
      );
      setBusy(false);
      return;
    }
    router.dismissTo(
      expense === undefined
        ? `/viajes/${trip.id}/gastos`
        : `/viajes/${trip.id}/gasto/${expense.id}`,
    );
  }

  return (
    <TripScreen
      label={expense === undefined ? t("gastos.form.labelNew") : t("gastos.form.labelEdit")}
      gap={spacing.md}
      footer={
        <>
          {error !== null ? <FieldError message={error} /> : null}
          <Button
            label={t("gastos.form.save")}
            loading={busy}
            disabled={amountMinor === null || !split.valid}
            disabledReason={
              amountMinor === null
                ? t("gastos.form.needAmount")
                : split.valid
                  ? undefined
                  : t("gastos.form.checkSplit")
            }
            onPress={() => {
              void submit();
            }}
          />
        </>
      }
    >
      <View style={styles.amountCard}>
        <View style={styles.amountRow}>
          <TextInput
            accessibilityLabel={t("gastos.form.amount")}
            value={amountText}
            onChangeText={(text) => {
              setAmountText(text);
              dropCharged();
            }}
            keyboardType="decimal-pad"
            placeholder="0,00"
            placeholderTextColor={colors.textSecondary}
            style={styles.amountInput}
          />
          <NativeText style={styles.amountSymbol}>
            {CURRENCY_SYMBOLS[currency] ?? currency}
          </NativeText>
          {expense === undefined && canEditExpenses(trip) ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("gastos.form.ticket")}
              onPress={() => {
                router.push(`/viajes/${trip.id}/escanear`);
              }}
              hitSlop={{ top: 2, bottom: 2 }}
              style={styles.ticket}
            >
              <Icon name="camera" size={16} color={colors.text} />
              <NativeText style={styles.ticketText}>{t("gastos.form.ticket")}</NativeText>
            </Pressable>
          ) : null}
        </View>
        <NativeText style={styles.amountHint}>{t("gastos.form.amountHint")}</NativeText>
      </View>
      {amountText.trim() !== "" && amountMinor === null ? (
        <FieldError message={t("gastos.form.amountInvalid")} />
      ) : null}
      <CurrencyPicker
        label={t("gastos.form.currency")}
        value={currency}
        pinned={tripCurrency}
        onChange={(next) => {
          setCurrency(next);
          dropCharged();
        }}
      />
      {foreign ? (
        <ChargedAmountField
          tripCurrency={tripCurrency}
          estimate={estimate}
          value={charged}
          onChange={(value) => {
            setCharged(value);
            setChargedReset(false);
          }}
          notice={chargedReset}
          error={fieldErrors.charged}
        />
      ) : null}
      <TextField
        label={t("gastos.form.description")}
        value={description}
        onChangeText={setDescription}
        error={fieldErrors.description}
      />
      <View accessibilityRole="radiogroup" style={styles.chips}>
        {CATEGORIES.map((option) => (
          <Pressable
            key={option}
            accessibilityRole="radio"
            accessibilityLabel={categoryLabel(t, option)}
            accessibilityState={{ checked: category === option, selected: category === option }}
            onPress={() => {
              setCategory(option);
            }}
            style={[styles.chip, category === option && styles.chipSelected]}
          >
            <NativeText style={[styles.chipText, category === option && styles.chipTextSelected]}>
              {categoryLabel(t, option)}
            </NativeText>
          </Pressable>
        ))}
      </View>
      <SelectField
        label={t("gastos.form.paidBy")}
        value={paidBy}
        options={payerOptions}
        onChange={setPaidBy}
      />
      <SplitEditor
        people={people}
        currency={currency}
        mode={mode}
        onModeChange={setMode}
        included={included}
        onToggle={(id) => {
          setIncluded((current) =>
            current.includes(id) ? current.filter((other) => other !== id) : [...current, id],
          );
        }}
        exact={exact}
        onExactChange={(id, text) => {
          setExact((current) => ({ ...current, [id]: text }));
        }}
        result={split}
      />
      {mode === "equal" && included.length === 0 ? (
        <FieldError message={t("gastos.form.nobody")} />
      ) : null}
      {stopOptions.length > 1 ? (
        <SelectField
          label={t("gastos.form.stop")}
          value={stopId}
          options={stopOptions}
          onChange={setStopId}
        />
      ) : null}
      <View style={styles.when}>
        <View style={styles.whenField}>
          <TextField
            label={t("gastos.form.date")}
            value={dateText}
            onChangeText={(text) => {
              setDateText(text);
              dropCharged();
            }}
            placeholder={t("gastos.form.dateHint")}
            keyboardType="numbers-and-punctuation"
          />
        </View>
        <View style={styles.whenField}>
          <TextField
            label={t("gastos.form.time")}
            value={timeText}
            onChangeText={setTimeText}
            placeholder={t("gastos.form.timeHint")}
            keyboardType="numbers-and-punctuation"
          />
        </View>
      </View>
      {fieldErrors.date !== undefined ? <FieldError message={fieldErrors.date} /> : null}
    </TripScreen>
  );
}

const styles = StyleSheet.create({
  amountCard: {
    gap: spacing.xs,
    padding: spacing.md,
    borderRadius: radius.chip,
    backgroundColor: colors.white,
  },
  amountRow: { flexDirection: "row", alignItems: "baseline", gap: spacing.sm },
  amountInput: {
    ...typography.display,
    fontSize: 40,
    lineHeight: 44,
    minWidth: 120,
    padding: 0,
    color: colors.text,
  },
  amountSymbol: { ...typography.display, fontSize: 28, lineHeight: 32, color: colors.text },
  ticket: {
    marginLeft: "auto",
    alignSelf: "center",
    minHeight: 40,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs2,
    paddingHorizontal: spacing.md2,
    borderRadius: radius.chip,
    borderWidth: borderWidth.strong,
    borderColor: colors.text,
  },
  ticketText: { ...typography.captionStrong, color: colors.text },
  amountHint: { ...typography.caption, color: colors.textSecondary },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  chip: {
    minHeight: controlHeight.min,
    justifyContent: "center",
    paddingHorizontal: spacing.lg,
    borderRadius: radius.pill,
    borderWidth: borderWidth.thin,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  chipSelected: { backgroundColor: colors.text, borderColor: colors.text },
  chipText: { ...typography.bodyStrong, color: colors.text },
  chipTextSelected: { color: colors.white },
  when: { flexDirection: "row", gap: spacing.md },
  whenField: { flex: 1 },
});
