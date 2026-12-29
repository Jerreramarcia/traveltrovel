import { formatMoney } from "@app/shared";
import { Button, colors, Icon, radius, spacing, typography, controlHeight } from "@app/ui";
import * as ImagePicker from "expo-image-picker";
import { useRouter } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ActivityIndicator,
  Image,
  Pressable,
  StyleSheet,
  Text as NativeText,
  View,
} from "react-native";
import { useGoBack } from "../../navigation/useGoBack";
import { StateScreen } from "../sistema";
import { canEditExpenses, formatDateRange, WithTrip } from "../viajes";
import { type ReceiptReading, readReceipt } from "./api";
import { prefillToParams } from "./receiptPrefill";
import { prepareReceipt } from "./receiptImage";

type Source = "camera" | "library";
type Failure = "limit" | "unreadable" | "unavailable" | "permission";
type ScanView =
  | { kind: "idle" }
  | { kind: "reading" }
  | { kind: "result"; reading: ReceiptReading }
  | { kind: "error"; failure: Failure };

const PICKER = {
  mediaTypes: ["images"],
  quality: 1,
} as const satisfies ImagePicker.ImagePickerOptions;
const NOT_READ = "—";

/** `14 oct`, y con el año si no es el de este año. */
function receiptDate(date: string | null): string {
  const day = date?.slice(0, 10);
  if (day === undefined || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return NOT_READ;
  const text = formatDateRange(day, day);
  return day.startsWith(String(new Date().getFullYear())) ? text.replace(/ \d{4}$/, "") : text;
}

/**
 * «Escanear ticket» (boceto 144): la foto del ticket (cámara o galería) se reduce, se envía a
 * leer y el resultado se enseña con «Repetir» y «Usar estos datos». Esto último vuelve a «Añadir
 * gasto» con lo leído precargado: no se guarda nada hasta que se pulse «Guardar gasto».
 */
export function ScanReceiptScreen({ tripId }: { tripId: string }) {
  const { t } = useTranslation();
  const goBack = useGoBack(`/viajes/${tripId}/gasto/nuevo`);
  return (
    <WithTrip tripId={tripId}>
      {(trip) =>
        canEditExpenses(trip) ? (
          <Scanner tripId={trip.id} />
        ) : (
          <StateScreen
            kind="error"
            message={t("gastos.form.forbidden")}
            primary={{ label: t("gastos.scan.back"), onPress: goBack }}
          />
        )
      }
    </WithTrip>
  );
}

function Scanner({ tripId }: { tripId: string }) {
  const { t } = useTranslation();
  const router = useRouter();
  const goBack = useGoBack(`/viajes/${tripId}/gasto/nuevo`);
  const [view, setView] = useState<ScanView>({ kind: "idle" });
  // Solo la dirección en memoria de la foto, para enseñarla: nunca se guarda ni se registra.
  const [photo, setPhoto] = useState<string | null>(null);

  async function scan(source: Source) {
    if (view.kind === "reading") return;
    let asset: ImagePicker.ImagePickerAsset | undefined;
    try {
      if (source === "camera") {
        const permission = await ImagePicker.requestCameraPermissionsAsync();
        if (!permission.granted) {
          setView({ kind: "error", failure: "permission" });
          return;
        }
      }
      const picked =
        source === "camera"
          ? await ImagePicker.launchCameraAsync(PICKER)
          : await ImagePicker.launchImageLibraryAsync(PICKER);
      asset = picked.canceled ? undefined : picked.assets[0];
    } catch {
      setView({ kind: "error", failure: "unavailable" });
      return;
    }
    if (asset === undefined) return;
    setPhoto(asset.uri);
    setView({ kind: "reading" });
    const image = await prepareReceipt(asset);
    if (image === null) {
      setView({ kind: "error", failure: "unreadable" });
      return;
    }
    const result = await readReceipt(tripId, image);
    if (result.ok) {
      setView({ kind: "result", reading: result.data });
      return;
    }
    setView({
      kind: "error",
      failure:
        result.code === "RECEIPT_LIMIT"
          ? "limit"
          : result.code === "RECEIPT_UNREADABLE"
            ? "unreadable"
            : "unavailable",
    });
  }

  const repeat = () => {
    setPhoto(null);
    setView({ kind: "idle" });
  };

  return (
    <View style={styles.screen}>
      <View style={styles.top}>
        <RoundButton icon="close" label={t("gastos.scan.close")} onPress={goBack} />
        <NativeText accessibilityRole="header" style={styles.title}>
          {t("gastos.scan.title")}
        </NativeText>
        <RoundButton
          icon="image"
          label={t("gastos.scan.gallery")}
          onPress={() => {
            void scan("library");
          }}
        />
      </View>
      <View style={styles.frameArea}>
        <View style={styles.frame}>
          {photo === null ? (
            <Icon name="ticket" size={56} color={colors.onDarkMuted} />
          ) : (
            <Image
              accessibilityLabel={t("gastos.scan.photo")}
              source={{ uri: photo }}
              resizeMode="contain"
              style={styles.photo}
            />
          )}
        </View>
        <View style={[styles.corner, styles.topLeft]} />
        <View style={[styles.corner, styles.topRight]} />
        <View style={[styles.corner, styles.bottomLeft]} />
        <View style={[styles.corner, styles.bottomRight]} />
      </View>
      <View style={styles.sheet}>
        {view.kind === "idle" ? (
          <>
            <NativeText style={styles.sheetTitle}>{t("gastos.scan.idleTitle")}</NativeText>
            <NativeText style={styles.sheetBody}>{t("gastos.scan.idleBody")}</NativeText>
            <Button
              label={t("gastos.scan.take")}
              icon="camera"
              variant="accent"
              onPress={() => {
                void scan("camera");
              }}
            />
          </>
        ) : null}
        {view.kind === "reading" ? (
          <View style={styles.reading} accessibilityLiveRegion="polite">
            <ActivityIndicator color={colors.accent} />
            <NativeText style={styles.sheetBody}>{t("gastos.scan.reading")}</NativeText>
          </View>
        ) : null}
        {view.kind === "result" ? (
          <Result
            reading={view.reading}
            onRepeat={repeat}
            onUse={() => {
              router.dismissTo({
                pathname: "/viajes/[tripId]/gasto/nuevo",
                params: { tripId, ...prefillToParams(view.reading) },
              });
            }}
          />
        ) : null}
        {view.kind === "error" ? (
          <Failed failure={view.failure} onRepeat={repeat} onByHand={goBack} />
        ) : null}
      </View>
    </View>
  );
}

function RoundButton({
  icon,
  label,
  onPress,
}: {
  icon: "close" | "image";
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={styles.round}
    >
      <Icon name={icon} size={22} color={colors.white} />
    </Pressable>
  );
}

function Result({
  reading,
  onRepeat,
  onUse,
}: {
  reading: ReceiptReading;
  onRepeat: () => void;
  onUse: () => void;
}) {
  const { t } = useTranslation();
  const rows = [
    {
      label: t("gastos.scan.amount"),
      value: reading.amount === null ? NOT_READ : formatMoney(reading.amount),
    },
    { label: t("gastos.scan.merchant"), value: reading.merchant ?? NOT_READ },
    { label: t("gastos.scan.date"), value: receiptDate(reading.date) },
  ];
  return (
    <>
      <View style={styles.okRow} accessibilityLiveRegion="polite">
        <Icon name="check" size={18} color={colors.accent} />
        <NativeText style={styles.okText}>{t("gastos.scan.done")}</NativeText>
      </View>
      <View style={styles.card}>
        {rows.map((row, index) => (
          <View key={row.label} style={[styles.row, index < rows.length - 1 && styles.separator]}>
            <NativeText style={styles.rowLabel}>{row.label}</NativeText>
            <NativeText style={styles.rowValue}>{row.value}</NativeText>
          </View>
        ))}
      </View>
      <NativeText style={styles.hint}>{t("gastos.scan.check")}</NativeText>
      <View style={styles.actions}>
        <View style={styles.actionSmall}>
          <Button label={t("gastos.scan.repeat")} variant="secondary" onPress={onRepeat} />
        </View>
        <View style={styles.actionBig}>
          <Button label={t("gastos.scan.use")} variant="accent" onPress={onUse} />
        </View>
      </View>
    </>
  );
}

function Failed({
  failure,
  onRepeat,
  onByHand,
}: {
  failure: Failure;
  onRepeat: () => void;
  onByHand: () => void;
}) {
  const { t } = useTranslation();
  const canRepeat = failure === "unreadable" || failure === "unavailable";
  return (
    <>
      <View accessibilityLiveRegion="polite" style={styles.failure}>
        <NativeText style={styles.sheetTitle}>{t(`gastos.scan.${failure}Title`)}</NativeText>
        {failure === "limit" ? null : (
          <NativeText style={styles.sheetBody}>{t(`gastos.scan.${failure}Body`)}</NativeText>
        )}
      </View>
      <View style={styles.actions}>
        {canRepeat ? (
          <View style={styles.actionSmall}>
            <Button label={t("gastos.scan.repeat")} variant="secondary" onPress={onRepeat} />
          </View>
        ) : null}
        <View style={styles.actionBig}>
          <Button label={t("gastos.scan.byHand")} variant="accent" onPress={onByHand} />
        </View>
      </View>
    </>
  );
}

const CORNER = 40;
const CORNER_COLOR = "#6FD3BF";
const corner = {
  position: "absolute",
  width: CORNER,
  height: CORNER,
  borderColor: CORNER_COLOR,
} as const;

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.text },
  top: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    paddingHorizontal: spacing.lg3,
    paddingTop: spacing.lg3,
  },
  title: { ...typography.bodyStrong, flex: 1, color: colors.white },
  round: {
    width: controlHeight.min,
    minHeight: controlHeight.min,
    borderRadius: controlHeight.min / 2,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,.16)",
  },
  frameArea: { flex: 1, marginHorizontal: 38, marginVertical: spacing.xl, minHeight: 160 },
  frame: {
    flex: 1,
    margin: spacing.lg2,
    borderRadius: radius.input,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,.08)",
  },
  photo: { width: "100%", height: "100%" },
  corner: { ...corner },
  topLeft: { top: 0, left: 0, borderTopWidth: 3, borderLeftWidth: 3, borderTopLeftRadius: 10 },
  topRight: { top: 0, right: 0, borderTopWidth: 3, borderRightWidth: 3, borderTopRightRadius: 10 },
  bottomLeft: {
    bottom: 0,
    left: 0,
    borderBottomWidth: 3,
    borderLeftWidth: 3,
    borderBottomLeftRadius: 10,
  },
  bottomRight: {
    bottom: 0,
    right: 0,
    borderBottomWidth: 3,
    borderRightWidth: 3,
    borderBottomRightRadius: 10,
  },
  sheet: {
    gap: spacing.md,
    paddingHorizontal: spacing.lg3,
    paddingTop: spacing.lg2,
    paddingBottom: spacing.lg,
    borderTopLeftRadius: radius.pill,
    borderTopRightRadius: radius.pill,
    backgroundColor: colors.background,
  },
  sheetTitle: { ...typography.rowTitle, color: colors.text },
  sheetBody: { ...typography.bodySmall, color: colors.textBody },
  failure: { gap: spacing.xs },
  reading: { flexDirection: "row", alignItems: "center", gap: spacing.md, minHeight: 56 },
  okRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  okText: { ...typography.label, color: colors.accent },
  card: {
    paddingHorizontal: spacing.md2,
    borderRadius: radius.sm,
    backgroundColor: colors.white,
  },
  row: {
    minHeight: controlHeight.min,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md,
  },
  separator: { borderBottomWidth: 1, borderBottomColor: colors.border },
  rowLabel: { ...typography.bodySmall, color: colors.textSecondary },
  rowValue: { ...typography.rowTitle, color: colors.text, flexShrink: 1, textAlign: "right" },
  hint: { ...typography.caption, color: colors.textSecondary },
  actions: { flexDirection: "row", gap: spacing.sm2 },
  actionSmall: { flex: 1 },
  actionBig: { flex: 2 },
});
