import { borderWidth, colors, radius, spacing, typography } from "@app/ui";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text as NativeText, View } from "react-native";
import { TextField } from "../../../ui";
import { FilterChip } from "../parts";
import { formatMinutes } from "../planMedia";
import type { BadgeEvidence, ReviewPlan } from "./api";

/**
 * Lo que la revisora decide de la insignia: sin decidir (`null`), concederla o no, y por qué. Si
 * el plan ya la tiene y esta versión no la pide, `null` es mantenerla y `false`, quitarla.
 */
export type BadgeDecision = { grant: boolean | null; reason: string };

/** Lo que falta para poder aprobar el plan: la decisión, o el motivo si se niega. */
export function badgeBlockKey(
  badge: ReviewPlan["badge"],
  decision: BadgeDecision,
):
  | "planes.review.badge.needDecision"
  | "planes.review.badge.needReason"
  | "planes.review.badge.needRemoveReason"
  | null {
  if (!badge.requested) {
    return badge.current && decision.grant === false && decision.reason.trim() === ""
      ? "planes.review.badge.needRemoveReason"
      : null;
  }
  if (decision.grant === null) return "planes.review.badge.needDecision";
  return !decision.grant && decision.reason.trim() === "" ? "planes.review.badge.needReason" : null;
}

/**
 * El cuerpo de «Aprobar»: con la insignia pedida, la decisión; con la que ya tiene y quitada, la
 * denegación (spec §2.4.5: una versión nueva la conserva salvo que la revisora la quite); si no,
 * nada.
 */
export function approveInput(badge: ReviewPlan["badge"], decision: BadgeDecision) {
  if (!badge.requested) {
    return badge.current && decision.grant === false
      ? { badge: { grant: false, reason: decision.reason.trim() } }
      : undefined;
  }
  if (decision.grant === null) return undefined;
  return {
    badge: { grant: decision.grant, reason: decision.grant ? null : decision.reason.trim() },
  };
}

// Ancho de las columnas de cifras de las tablas.
const NUMBER_COLUMN = 64;
const TIME_COLUMN = 84;

/**
 * «Plan probado» en la revisión (spec §2.4.2), si el autor la pide: el resumen («8 de 10 paradas
 * con fotos del viaje con fecha y lugar»), la tabla por parada (fotos del viaje, con fecha dentro
 * del viaje y colocadas por la ubicación), la tabla por día (lo planeado frente a las horas del
 * día) y la decisión, aparte del plan: «Conceder» o «No conceder», con un motivo obligatorio.
 * Si el plan ya la tiene y esta versión no la pide, «Mantener la insignia» (lo de partida) o
 * «Quitar la insignia», también con motivo.
 */
export function BadgeSection({
  badge,
  decision,
  onChange,
}: {
  badge: ReviewPlan["badge"];
  decision: BadgeDecision;
  onChange: (decision: BadgeDecision) => void;
}) {
  const { t } = useTranslation();
  if (!badge.requested) {
    return badge.current ? <KeepBadge decision={decision} onChange={onChange} /> : null;
  }
  return (
    <View style={styles.section}>
      <NativeText accessibilityRole="header" style={styles.title}>
        {t("planes.review.badge.title")}
      </NativeText>
      <NativeText style={styles.note}>
        {t("planes.review.badge.requested")}
        {badge.current ? ` ${t("planes.review.badge.current")}` : ""}
      </NativeText>
      {badge.evidence === null ? (
        <NativeText style={styles.summary}>{t("planes.review.badge.noEvidence")}</NativeText>
      ) : (
        <Evidence evidence={badge.evidence} />
      )}
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel={t("planes.review.badge.decision")}
        style={styles.chips}
      >
        <FilterChip
          radio
          label={t("planes.review.badge.grant")}
          selected={decision.grant === true}
          onPress={() => {
            onChange({ ...decision, grant: true });
          }}
        />
        <FilterChip
          radio
          label={t("planes.review.badge.deny")}
          selected={decision.grant === false}
          onPress={() => {
            onChange({ ...decision, grant: false });
          }}
        />
      </View>
      {decision.grant === false ? (
        <TextField
          label={t("planes.review.badge.reason")}
          value={decision.reason}
          maxLength={500}
          multiline
          onChangeText={(reason) => {
            onChange({ ...decision, reason });
          }}
        />
      ) : null}
    </View>
  );
}

/** La insignia que el plan ya tiene, sin pedirla otra vez: mantenerla o quitarla. */
function KeepBadge({
  decision,
  onChange,
}: {
  decision: BadgeDecision;
  onChange: (decision: BadgeDecision) => void;
}) {
  const { t } = useTranslation();
  const removing = decision.grant === false;
  return (
    <View style={styles.section}>
      <NativeText accessibilityRole="header" style={styles.title}>
        {t("planes.review.badge.title")}
      </NativeText>
      <NativeText style={styles.note}>{t("planes.review.badge.notRequested")}</NativeText>
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel={t("planes.review.badge.decision")}
        style={styles.chips}
      >
        <FilterChip
          radio
          label={t("planes.review.badge.keep")}
          selected={!removing}
          onPress={() => {
            onChange({ ...decision, grant: null });
          }}
        />
        <FilterChip
          radio
          label={t("planes.review.badge.remove")}
          selected={removing}
          onPress={() => {
            onChange({ ...decision, grant: false });
          }}
        />
      </View>
      {removing ? (
        <TextField
          label={t("planes.review.badge.reason")}
          value={decision.reason}
          maxLength={500}
          multiline
          onChangeText={(reason) => {
            onChange({ ...decision, reason });
          }}
        />
      ) : null}
    </View>
  );
}

function Evidence({ evidence }: { evidence: BadgeEvidence }) {
  const { t } = useTranslation();
  const c = "planes.review.badge.columns";
  return (
    <>
      <NativeText style={styles.summary}>
        {t("planes.review.badge.summary", {
          stops: evidence.summary.stopsWithEvidence,
          count: evidence.summary.totalStops,
        })}
      </NativeText>
      <NativeText style={styles.tableTitle}>{t("planes.review.badge.byStop")}</NativeText>
      <View style={styles.table}>
        <View
          style={[styles.row, styles.head]}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          <NativeText style={[styles.headText, styles.name]}>{t(`${c}.stop`)}</NativeText>
          <NativeText style={[styles.headText, styles.number]}>{t(`${c}.photos`)}</NativeText>
          <NativeText style={[styles.headText, styles.number]}>{t(`${c}.dated`)}</NativeText>
          <NativeText style={[styles.headText, styles.number]}>{t(`${c}.gps`)}</NativeText>
        </View>
        {evidence.stops.map((stop) => (
          <View
            key={stop.stopId}
            accessible
            accessibilityLabel={t("planes.review.badge.stopRow", {
              name: stop.name,
              photos: t("planes.review.badge.tripPhotos", { count: stop.tripPhotos }),
              dated: stop.datedInTrip,
              gps: stop.placedByGps,
            })}
            style={styles.row}
          >
            <NativeText style={[styles.cell, styles.name]}>{stop.name}</NativeText>
            <NativeText style={[styles.cell, styles.number]}>{String(stop.tripPhotos)}</NativeText>
            <NativeText style={[styles.cell, styles.number]}>{String(stop.datedInTrip)}</NativeText>
            <NativeText style={[styles.cell, styles.number]}>{String(stop.placedByGps)}</NativeText>
          </View>
        ))}
      </View>
      <NativeText style={styles.tableTitle}>{t("planes.review.badge.byDay")}</NativeText>
      <View style={styles.table}>
        <View
          style={[styles.row, styles.head]}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          <NativeText style={[styles.headText, styles.name]}>{t(`${c}.day`)}</NativeText>
          <NativeText style={[styles.headText, styles.time]}>{t(`${c}.planned`)}</NativeText>
          <NativeText style={[styles.headText, styles.time]}>{t(`${c}.available`)}</NativeText>
        </View>
        {evidence.days.map((day) => {
          const over = day.plannedMinutes > day.availableMinutes;
          const values = {
            day: day.dayNumber,
            planned: formatMinutes(day.plannedMinutes),
            available: formatMinutes(day.availableMinutes),
          };
          return (
            <View
              key={day.dayNumber}
              accessible
              accessibilityLabel={t(
                over ? "planes.review.badge.dayRowOver" : "planes.review.badge.dayRow",
                values,
              )}
              style={styles.row}
            >
              <View style={styles.name}>
                <NativeText style={styles.cell}>
                  {t("planes.review.badge.day", { day: day.dayNumber })}
                </NativeText>
                {over ? (
                  <NativeText style={styles.over}>{t("planes.review.badge.over")}</NativeText>
                ) : null}
              </View>
              <NativeText style={[styles.cell, styles.time, over && styles.overValue]}>
                {values.planned}
              </NativeText>
              <NativeText style={[styles.cell, styles.time]}>{values.available}</NativeText>
            </View>
          );
        })}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  section: {
    backgroundColor: colors.white,
    borderRadius: radius.sm,
    padding: spacing.md,
    gap: spacing.sm,
  },
  title: { ...typography.headline, fontSize: 18, lineHeight: 20, color: colors.text },
  note: { ...typography.caption, color: colors.textSecondary },
  summary: { ...typography.label, color: colors.accent },
  tableTitle: { ...typography.labelSmall, color: colors.text, marginTop: spacing.xs },
  table: {
    borderColor: colors.border,
    borderWidth: borderWidth.thin,
    borderRadius: radius.input,
    overflow: "hidden",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    minHeight: 36,
    paddingHorizontal: spacing.sm2,
    paddingVertical: spacing.xs,
    borderTopColor: colors.border,
    borderTopWidth: borderWidth.thin,
  },
  head: { backgroundColor: colors.background, borderTopWidth: 0 },
  headText: { ...typography.captionTinyStrong, color: colors.textSecondary },
  cell: { ...typography.caption, color: colors.text },
  name: { flex: 1 },
  number: { width: NUMBER_COLUMN, textAlign: "center" },
  time: { width: TIME_COLUMN, textAlign: "right" },
  over: { ...typography.captionTinyStrong, color: colors.danger },
  overValue: { color: colors.danger },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
});
