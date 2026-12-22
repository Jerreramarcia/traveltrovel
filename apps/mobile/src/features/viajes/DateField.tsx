import DateTimePicker, { DateTimePickerAndroid } from "@react-native-community/datetimepicker";
import { borderWidth, colors, controlHeight, radius, spacing, typography } from "@app/ui";
import { useState } from "react";
import { Platform, Pressable, StyleSheet, Text as NativeText, View } from "react-native";
import { FieldError } from "../identidad";
import { formatDateRange } from "./tripDates";

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** `YYYY-MM-DD` → fecha local a mediodía (sin saltos de día por la zona del teléfono). */
function toDate(value: string): Date {
  const [y, m, d] = value.split("-").map(Number) as [number, number, number];
  return new Date(y, m - 1, d, 12);
}

/** Fecha local elegida en el selector → `YYYY-MM-DD`. */
function toIso(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${String(date.getFullYear())}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

type DateFieldProps = {
  label: string;
  placeholder: string;
  /** `YYYY-MM-DD` o vacío. */
  value: string;
  onChange: (value: string) => void;
  /** `YYYY-MM-DD`: no se puede elegir una fecha anterior. */
  minimum?: string;
  error?: string | undefined;
};

/** Fecha con el selector nativo; el valor sigue siendo `YYYY-MM-DD`. */
export function DateField({ label, placeholder, value, onChange, minimum, error }: DateFieldProps) {
  const [open, setOpen] = useState(false);
  const valid = DATE.test(value);
  const minimumValid = minimum !== undefined && DATE.test(minimum);
  const minimumDate = minimumValid ? toDate(minimum) : undefined;
  const current = valid ? toDate(value) : (minimumDate ?? new Date());
  const shown = valid ? formatDateRange(value, value) : placeholder;

  const pick = (date: Date) => {
    onChange(toIso(date));
  };
  return (
    <View style={styles.field}>
      <NativeText style={styles.label}>{label}</NativeText>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}, ${shown}`}
        onPress={() => {
          if (Platform.OS === "android") {
            DateTimePickerAndroid.open({
              value: current,
              mode: "date",
              ...(minimumDate === undefined ? {} : { minimumDate }),
              onValueChange: (_event, date) => {
                pick(date);
              },
            });
          } else {
            setOpen((previous) => !previous);
          }
        }}
        style={[styles.input, error !== undefined && styles.inputError]}
      >
        <NativeText style={[styles.value, !valid && styles.placeholder]}>{shown}</NativeText>
      </Pressable>
      {open && Platform.OS !== "android" ? (
        <DateTimePicker
          testID="date-picker"
          value={current}
          mode="date"
          display="inline"
          locale="es-ES"
          {...(minimumDate === undefined ? {} : { minimumDate })}
          onValueChange={(_event, date) => {
            pick(date);
          }}
        />
      ) : null}
      {error !== undefined ? <FieldError message={error} /> : null}
    </View>
  );
}

// Mismo aspecto que `TextField` de @app/ui.
const styles = StyleSheet.create({
  field: { gap: spacing.xs2 },
  label: { ...typography.labelSmall, color: colors.text },
  input: {
    minHeight: controlHeight.default,
    justifyContent: "center",
    borderRadius: radius.input,
    borderWidth: borderWidth.thin,
    borderColor: colors.border,
    backgroundColor: colors.white,
    paddingHorizontal: spacing.md2,
  },
  inputError: { borderColor: colors.danger },
  value: { ...typography.body, color: colors.text },
  placeholder: { color: colors.textSecondary },
});
