import { spacing } from "@app/ui";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import { FieldError, TextField } from "../../../ui";

type Pair = { date: string; time: string };

/** Fecha y hora de la reserva y, aparte, las de fin (opcionales), con su error debajo de cada par. */
export function WhenFields({
  start,
  end,
  onStartChange,
  onEndChange,
  startError,
  endError,
}: {
  start: Pair;
  end: Pair;
  onStartChange: (next: Pair) => void;
  onEndChange: (next: Pair) => void;
  startError: string | undefined;
  endError: string | undefined;
}) {
  const { t } = useTranslation();
  return (
    <>
      <View style={styles.pair}>
        <View style={styles.pairField}>
          <TextField
            label={t("cartera.form.date")}
            value={start.date}
            onChangeText={(date) => {
              onStartChange({ ...start, date });
            }}
            placeholder={t("cartera.form.dateHint")}
            keyboardType="numbers-and-punctuation"
          />
        </View>
        <View style={styles.pairField}>
          <TextField
            label={t("cartera.form.time")}
            value={start.time}
            onChangeText={(time) => {
              onStartChange({ ...start, time });
            }}
            placeholder={t("cartera.form.timeHint")}
            keyboardType="numbers-and-punctuation"
          />
        </View>
      </View>
      {startError === undefined ? null : <FieldError message={startError} />}
      <View style={styles.pair}>
        <View style={styles.pairField}>
          <TextField
            label={t("cartera.form.endDate")}
            value={end.date}
            onChangeText={(date) => {
              onEndChange({ ...end, date });
            }}
            placeholder={t("cartera.form.optional")}
            keyboardType="numbers-and-punctuation"
          />
        </View>
        <View style={styles.pairField}>
          <TextField
            label={t("cartera.form.endTime")}
            value={end.time}
            onChangeText={(time) => {
              onEndChange({ ...end, time });
            }}
            placeholder={t("cartera.form.optional")}
            keyboardType="numbers-and-punctuation"
          />
        </View>
      </View>
      {endError === undefined ? null : <FieldError message={endError} />}
    </>
  );
}

const styles = StyleSheet.create({
  pair: { flexDirection: "row", gap: spacing.md },
  pairField: { flex: 1 },
});
