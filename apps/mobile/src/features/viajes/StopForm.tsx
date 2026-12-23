import { formatAmount, type Currency } from "@app/shared";
import { borderWidth, Button, colors, controlHeight, radius, spacing, typography } from "@app/ui";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text as NativeText, View } from "react-native";
import { FieldError, TextField } from "../../ui";
import { useProfile } from "../perfil";
import type { Place, Stop, StopPatch, Trip } from "./api";
import { DayTabs } from "./ItineraryParts";
import { parseStopFields, type StopFieldName } from "./stopFields";
import { useAddStop, useUpdateStop } from "./useTrips";
import { uuidv7 } from "./uuid";

const QUICK_CURRENCIES: readonly Currency[] = ["EUR", "USD", "GBP", "JPY"];

type StopFormProps = { trip: Trip; onSaved: () => void } & (
  | { place: Place; initialDay: number; stop?: undefined }
  | { stop: Stop; place?: undefined; initialDay?: undefined }
);

/**
 * Día, hora, duración, coste y notas de una parada: para añadir un sitio (`place`) o para editar
 * la parada `stop`. Al editar solo se manda lo que cambió.
 */
export function StopForm(props: StopFormProps) {
  const { trip, onSaved, stop } = props;
  const { t } = useTranslation();
  const add = useAddStop(trip.id);
  const update = useUpdateStop(trip.id);
  // El mismo `id` en cada intento: si el envío se repite, la API no duplica la parada.
  const [newId] = useState(uuidv7);
  const [day, setDay] = useState(props.initialDay ?? 1);
  const [startTime, setStartTime] = useState(stop?.startTime ?? "");
  const [duration, setDuration] = useState(stop?.durationMinutes?.toString() ?? "");
  const [cost, setCost] = useState(
    stop?.estimatedCost === null || stop === undefined ? "" : formatAmount(stop.estimatedCost),
  );
  // Divisa por omisión: la del perfil (si aún no ha cargado, EUR) mientras la persona no elija otra.
  const profile = useProfile();
  const [chosenCurrency, setCurrency] = useState<Currency | null>(
    stop?.estimatedCost?.currency ?? null,
  );
  const currency = chosenCurrency ?? profile.data?.currency ?? "EUR";
  const [notes, setNotes] = useState(stop?.notes ?? "");
  const [errors, setErrors] = useState<Partial<Record<StopFieldName, true>>>({});
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);

  const fieldError = (name: StopFieldName) =>
    errors[name] === true ? t(`viajes.stopForm.errors.${name}`) : undefined;

  const submit = async () => {
    setFailed(false);
    const parsed = parseStopFields({ startTime, duration, cost, currency, notes });
    if (!parsed.ok) {
      setErrors(parsed.errors);
      return;
    }
    setErrors({});
    const fields = parsed.value;
    setBusy(true);
    if (stop === undefined) {
      const result = await add({
        id: newId,
        dayNumber: day,
        place: props.place,
        ...fields,
      });
      setBusy(false);
      if (result.ok) onSaved();
      else setFailed(true);
      return;
    }
    const patch: StopPatch = {};
    if (fields.startTime !== stop.startTime) patch.startTime = fields.startTime;
    if (fields.durationMinutes !== stop.durationMinutes)
      patch.durationMinutes = fields.durationMinutes;
    if (JSON.stringify(fields.estimatedCost) !== JSON.stringify(stop.estimatedCost)) {
      patch.estimatedCost = fields.estimatedCost;
    }
    if (fields.notes !== stop.notes) patch.notes = fields.notes;
    if (Object.keys(patch).length === 0) {
      setBusy(false);
      onSaved();
      return;
    }
    const result = await update(stop.id, patch);
    setBusy(false);
    if (result.ok) onSaved();
    else setFailed(true);
  };

  return (
    <View style={styles.form}>
      {stop === undefined ? (
        <View style={styles.field}>
          <NativeText style={styles.label}>{t("viajes.stopForm.day")}</NativeText>
          <DayTabs variant="pills" dayCount={trip.dayCount} selected={day} onSelect={setDay} />
        </View>
      ) : null}
      <TextField
        label={t("viajes.stopForm.time")}
        hint={t("viajes.stopForm.timeHint")}
        value={startTime}
        onChangeText={setStartTime}
        error={fieldError("startTime")}
      />
      <TextField
        label={t("viajes.stopForm.duration")}
        keyboardType="numeric"
        value={duration}
        onChangeText={setDuration}
        error={fieldError("duration")}
      />
      <View style={styles.field}>
        <TextField
          label={t("viajes.stopForm.cost")}
          keyboardType="numeric"
          value={cost}
          onChangeText={setCost}
          error={fieldError("cost")}
        />
        <View accessibilityRole="radiogroup" style={styles.currencies}>
          {(QUICK_CURRENCIES.includes(currency)
            ? QUICK_CURRENCIES
            : [...QUICK_CURRENCIES, currency]
          ).map((code) => (
            <Pressable
              key={code}
              accessibilityRole="radio"
              accessibilityLabel={code}
              accessibilityState={{ checked: code === currency }}
              onPress={() => {
                setCurrency(code);
              }}
              style={[styles.currency, code === currency && styles.currencySelected]}
            >
              <NativeText
                style={[styles.currencyLabel, code === currency && styles.currencyLabelSelected]}
              >
                {code}
              </NativeText>
            </Pressable>
          ))}
        </View>
      </View>
      <TextField
        label={t("viajes.stopForm.notes")}
        multiline
        value={notes}
        onChangeText={setNotes}
        error={fieldError("notes")}
      />
      {failed ? <FieldError message={t("viajes.stopForm.saveError")} /> : null}
      <Button
        label={t(stop === undefined ? "viajes.stopForm.add" : "viajes.stopForm.save")}
        disabled={busy}
        onPress={() => {
          void submit();
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: spacing.lg },
  field: { gap: spacing.xs },
  label: { ...typography.label, color: colors.text },
  currencies: { flexDirection: "row", gap: spacing.sm },
  currency: {
    minHeight: controlHeight.compact,
    minWidth: controlHeight.min + spacing.md,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.chip,
    borderWidth: borderWidth.thin,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  currencySelected: { backgroundColor: colors.accentLight, borderColor: colors.accent },
  currencyLabel: { ...typography.secondary, color: colors.text },
  currencyLabelSelected: { ...typography.label, color: colors.accent },
});
