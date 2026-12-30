import { daysBetween } from "@app/shared";
import {
  borderWidth,
  CircleIconButton,
  colors,
  controlHeight,
  Icon,
  iconSize,
  opacity,
  radius,
  spacing,
  typography,
} from "@app/ui";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text as NativeText, View } from "react-native";
import { FieldError } from "../../ui";
import {
  isIsoDate,
  longDate,
  monthOf,
  monthTitle,
  monthWeeks,
  shiftMonth,
  shortDate,
  todayIso,
  WEEKDAY_INITIALS,
  type MonthView,
} from "./calendar";

type DateRangeFieldProps = {
  /** `YYYY-MM-DD` o vacío. */
  start: string;
  /** `YYYY-MM-DD` o vacío. */
  end: string;
  onChange: (start: string, end: string) => void;
  /** Mes que se abre si aún no hay ida (por defecto, el actual). */
  initialMonth?: string;
  /** Mensajes de error ya traducidos (se muestran una vez cada uno). */
  errors?: (string | undefined)[];
};

// Cada casilla del calendario mide 44 (zona táctil mínima); el borde redondeado, la mitad.
const CELL = controlHeight.min;
// Relleno horizontal del calendario: pequeño para que, con el margen de 20 de la pantalla, cada
// columna mida 44 desde los 360 de ancho. Las zonas táctiles no se solapan (sin hitSlop).
export const CALENDAR_PADDING_X = spacing.xs2;

/** Un solo calendario para elegir el día de ida y el de vuelta: dos toques. */
export function DateRangeField({
  start,
  end,
  onChange,
  initialMonth,
  errors = [],
}: DateRangeFieldProps) {
  const { t } = useTranslation();
  const hasStart = isIsoDate(start);
  const hasEnd = hasStart && isIsoDate(end);
  const [view, setView] = useState<MonthView>(() =>
    monthOf(hasStart ? start : (initialMonth ?? todayIso())),
  );

  const pick = (iso: string) => {
    // Sin ida, con ida y vuelta ya elegidas o con un día anterior a la ida: empieza de nuevo.
    if (!hasStart || hasEnd || iso < start) onChange(iso, "");
    else onChange(start, iso);
  };
  const nights = hasEnd ? daysBetween(start, end) : null;
  const shown = [...new Set(errors.filter((error): error is string => error !== undefined))];

  return (
    <View style={styles.field}>
      <NativeText style={styles.hint}>{t("viajes.range.hint")}</NativeText>
      <View style={styles.summary}>
        <SummaryCard
          label={t("viajes.range.departure")}
          value={hasStart ? shortDate(start) : t("viajes.form.pickDate")}
          filled={hasStart}
          active={!hasStart || hasEnd}
        />
        <SummaryCard
          label={t("viajes.range.return")}
          value={hasEnd ? shortDate(end) : t("viajes.form.pickDate")}
          filled={hasEnd}
          active={hasStart && !hasEnd}
        />
      </View>
      <MonthCalendar
        start={hasStart ? start : ""}
        end={hasEnd ? end : ""}
        view={view}
        setView={setView}
        onPick={pick}
      />
      {nights !== null ? (
        <View style={styles.nights}>
          <Icon name="check" size={iconSize.row} color={colors.accentDark} />
          <NativeText style={styles.nightsText}>
            {nights === 0
              ? t("viajes.range.sameDay")
              : t("viajes.details.nights", { count: nights })}
          </NativeText>
        </View>
      ) : null}
      {shown.map((message) => (
        <FieldError key={message} message={message} />
      ))}
    </View>
  );
}

/**
 * Un solo día (la llegada de un viaje nuevo): la misma rejilla que la de rango, con la fecha
 * elegida arriba.
 */
export function DateField({
  label,
  value,
  onChange,
  min,
}: {
  label: string;
  /** `YYYY-MM-DD` o vacío. */
  value: string;
  onChange: (value: string) => void;
  /** El primer día que se puede elegir. */
  min?: string;
}) {
  const { t } = useTranslation();
  const chosen = isIsoDate(value);
  const [view, setView] = useState<MonthView>(() => monthOf(chosen ? value : todayIso()));
  return (
    <View style={styles.field}>
      <View style={styles.summary}>
        <SummaryCard
          label={label}
          value={chosen ? shortDate(value) : t("viajes.form.pickDate")}
          filled={chosen}
          active={!chosen}
        />
      </View>
      <MonthCalendar
        start={chosen ? value : ""}
        end={chosen ? value : ""}
        single
        {...(min === undefined ? {} : { min })}
        view={view}
        setView={setView}
        onPick={onChange}
      />
    </View>
  );
}

/** La rejilla de un mes con el tramo `start`–`end` marcado (vacíos si no hay). */
function MonthCalendar({
  start,
  end,
  single = false,
  min,
  view,
  setView,
  onPick,
}: {
  start: string;
  end: string;
  /** Un solo día: el lector no dice «ida» ni «vuelta». */
  single?: boolean;
  /** Los días anteriores salen apagados. */
  min?: string;
  view: MonthView;
  setView: (view: MonthView) => void;
  onPick: (iso: string) => void;
}) {
  const { t } = useTranslation();
  const hasStart = start !== "";
  const hasEnd = end !== "";
  const today = todayIso();
  return (
    <View style={styles.calendar}>
      <View style={styles.monthRow}>
        <MonthButton
          icon="chevron-left"
          label={t("viajes.range.prevMonth")}
          onPress={() => {
            setView(shiftMonth(view, -1));
          }}
        />
        <NativeText testID="range-month" style={styles.monthTitle}>
          {monthTitle(view)}
        </NativeText>
        <MonthButton
          icon="chevron-right"
          label={t("viajes.range.nextMonth")}
          onPress={() => {
            setView(shiftMonth(view, 1));
          }}
        />
      </View>
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={styles.week}
      >
        {WEEKDAY_INITIALS.map((initial, index) => (
          <NativeText key={index} style={styles.weekday}>
            {initial}
          </NativeText>
        ))}
      </View>
      {monthWeeks(view).map((week, row) => (
        <View key={row} style={styles.week}>
          {week.map((iso, column) => {
            if (iso === null) return <View key={column} style={styles.cell} />;
            const isStart = hasStart && iso === start;
            const isEnd = hasEnd && iso === end;
            const within = hasEnd && iso > start && iso < end;
            const state = single
              ? []
              : [
                  isStart ? t("viajes.range.stateStart") : null,
                  isEnd ? t("viajes.range.stateEnd") : null,
                  within ? t("viajes.range.stateWithin") : null,
                ].filter(Boolean);
            const marked = isStart || isEnd || within;
            // Las puntas del tramo y los bordes de la semana van redondeados.
            const lone = isStart && (!hasEnd || start === end);
            const leftRound = lone || isStart || column === 0;
            const rightRound = lone || isEnd || column === 6 || (isStart && !hasEnd);
            const tooEarly = min !== undefined && iso < min;
            return (
              <Pressable
                key={column}
                accessibilityRole="button"
                accessibilityLabel={[longDate(iso), ...state].join(", ")}
                accessibilityState={{ selected: marked, disabled: tooEarly }}
                disabled={tooEarly}
                onPress={() => {
                  onPick(iso);
                }}
                style={[
                  styles.cell,
                  within && styles.within,
                  (isStart || isEnd) && styles.edge,
                  marked && leftRound && styles.roundLeft,
                  marked && rightRound && styles.roundRight,
                  !marked && iso === today && styles.today,
                ]}
              >
                <NativeText
                  style={[
                    styles.day,
                    marked && styles.dayMarked,
                    (isStart || isEnd) && styles.dayEdge,
                    tooEarly && styles.dayDisabled,
                  ]}
                >
                  {String(Number(iso.slice(8)))}
                </NativeText>
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}

function SummaryCard({
  label,
  value,
  filled,
  active,
}: {
  label: string;
  value: string;
  filled: boolean;
  active: boolean;
}) {
  return (
    <View
      accessible
      accessibilityLabel={`${label}, ${value}`}
      style={[styles.card, active && styles.cardActive]}
    >
      <NativeText style={styles.cardLabel}>{label}</NativeText>
      <NativeText style={[styles.cardValue, !filled && styles.cardPlaceholder]}>{value}</NativeText>
    </View>
  );
}

function MonthButton({
  icon,
  label,
  onPress,
}: {
  icon: "chevron-left" | "chevron-right";
  label: string;
  onPress: () => void;
}) {
  return (
    <CircleIconButton
      icon={icon}
      accessibilityLabel={label}
      onPress={onPress}
      size={CELL}
      variant="onDark"
      glyphSize={iconSize.row}
      noHitSlop
    />
  );
}

export const styles = StyleSheet.create({
  field: { gap: spacing.md },
  hint: { ...typography.secondary, color: colors.textSecondary },
  summary: { flexDirection: "row", gap: spacing.sm },
  card: {
    flex: 1,
    minWidth: 0,
    backgroundColor: colors.white,
    borderWidth: borderWidth.thin,
    borderColor: colors.border,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm2,
  },
  cardActive: { borderWidth: borderWidth.strong, borderColor: colors.accent },
  cardLabel: { ...typography.captionSmall, color: colors.textSecondary },
  cardValue: { ...typography.bodyStrong, color: colors.text },
  cardPlaceholder: { ...typography.body, color: colors.textSecondary },
  calendar: {
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    paddingHorizontal: CALENDAR_PADDING_X,
    paddingVertical: spacing.md,
  },
  monthRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: spacing.xs2,
  },
  monthTitle: { ...typography.monthTitle, color: colors.text },
  week: { flexDirection: "row", marginBottom: spacing.xs },
  weekday: {
    ...typography.captionStrong,
    flex: 1,
    textAlign: "center",
    color: colors.textSecondary,
  },
  // Excepción documentada: por debajo de 360 de ancho la columna baja de 44 (a 320, unos 40);
  // no se solapan zonas táctiles con hitSlop.
  cell: { flex: 1, minHeight: CELL, alignItems: "center", justifyContent: "center" },
  within: { backgroundColor: colors.accentLight },
  edge: { backgroundColor: colors.accent },
  roundLeft: { borderTopLeftRadius: CELL / 2, borderBottomLeftRadius: CELL / 2 },
  roundRight: { borderTopRightRadius: CELL / 2, borderBottomRightRadius: CELL / 2 },
  today: {
    borderWidth: borderWidth.thin,
    borderColor: colors.accent,
    borderRadius: CELL / 2,
  },
  day: { ...typography.bodyText, color: colors.text },
  dayMarked: { ...typography.rowTitle, color: colors.accent },
  dayEdge: { color: colors.white },
  dayDisabled: { opacity: opacity.disabled },
  nights: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm2,
    backgroundColor: colors.accentLight,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.md2,
    paddingVertical: spacing.md,
  },
  nightsText: { ...typography.bodySmall, color: colors.accentDark },
});
