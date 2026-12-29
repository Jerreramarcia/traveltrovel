import {
  borderWidth,
  Button,
  CircleIconButton,
  colors,
  radius,
  spacing,
  TextField,
  typography,
} from "@app/ui";
import { useRouter } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text as NativeText,
  View,
  type ViewStyle,
} from "react-native";
import { useGoBack } from "../../navigation/useGoBack";
import { RadioRow } from "../../ui";
import { useTrips } from "../viajes";
import type { ListVisibility } from "./api";
import { useCreateList } from "./hooks";

const NAME_MAX = 60;

/**
 * «Nueva lista» (boceto NuevaLista): nombre y quién la ve, «Solo yo» o «Con mi grupo de viaje»
 * (se elige el viaje; su grupo puede añadir y quitar planes y lugares). «Pública en mi perfil» y
 * la portada a elegir del boceto no se pintan: son de otra fase y la portada sale del primer
 * elemento.
 */
export function NewListScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const goBack = useGoBack("/guardados?pestana=listas");
  const create = useCreateList();
  const trips = useTrips();
  const [name, setName] = useState("");
  const [visibility, setVisibility] = useState<ListVisibility>("private");
  const [tripId, setTripId] = useState<string | null>(null);
  const [failed, setFailed] = useState<"error" | "trip" | null>(null);
  const clean = name.trim();
  const ready = clean !== "" && (visibility === "private" || tripId !== null);
  const openTrips = (trips.data ?? []).filter((trip) => !trip.archived);

  const submit = () => {
    if (!ready || create.isPending) return;
    setFailed(null);
    create.mutate(
      { name: clean, visibility, tripId: visibility === "trip" ? tripId : null },
      {
        onSuccess: () => {
          router.dismissTo("/guardados?pestana=listas");
        },
        onError: (error) => {
          setFailed(error.status === 404 ? "trip" : "error");
        },
      },
    );
  };

  return (
    <View style={styles.screen}>
      <ScrollView style={styles.flex} contentContainerStyle={styles.content}>
        <View style={styles.crumb}>
          <CircleIconButton
            icon="chevron-left"
            accessibilityLabel={t("guardados.newListScreen.back")}
            onPress={goBack}
          />
          <NativeText style={styles.crumbText}>{t("guardados.newListScreen.crumb")}</NativeText>
        </View>
        <NativeText accessibilityRole="header" style={styles.title}>
          {t("guardados.newListScreen.title")}
        </NativeText>
        <TextField
          label={t("guardados.newListScreen.name")}
          value={name}
          onChangeText={setName}
          maxLength={NAME_MAX}
          autoCapitalize="sentences"
          returnKeyType="done"
        />
        <NativeText style={styles.label}>{t("guardados.newListScreen.visibility")}</NativeText>
        <View accessibilityRole="radiogroup" style={styles.options}>
          <Option
            label={t("guardados.newListScreen.private.label")}
            hint={t("guardados.newListScreen.private.hint")}
            checked={visibility === "private"}
            onPress={() => {
              setVisibility("private");
              setTripId(null);
            }}
          />
          <Option
            label={t("guardados.newListScreen.trip.label")}
            hint={t("guardados.newListScreen.trip.hint")}
            checked={visibility === "trip"}
            onPress={() => {
              setVisibility("trip");
            }}
          />
        </View>
        {visibility === "trip" ? (
          <View style={styles.trips}>
            <NativeText style={styles.label}>{t("guardados.newListScreen.pickTrip")}</NativeText>
            {trips.isError ? (
              <NativeText style={styles.note}>{t("guardados.newListScreen.tripsError")}</NativeText>
            ) : openTrips.length === 0 && trips.data !== undefined ? (
              <NativeText style={styles.note}>{t("guardados.newListScreen.noTrips")}</NativeText>
            ) : (
              <View accessibilityRole="radiogroup" style={styles.tripList}>
                {openTrips.map((trip) => (
                  <RadioRow
                    key={trip.id}
                    label={trip.name}
                    checked={tripId === trip.id}
                    onPress={() => {
                      setTripId(trip.id);
                    }}
                  />
                ))}
              </View>
            )}
          </View>
        ) : null}
        {failed === null ? null : (
          <NativeText accessibilityRole="alert" style={styles.error}>
            {t(
              failed === "trip"
                ? "guardados.newListScreen.tripNotFound"
                : "guardados.newListScreen.error",
            )}
          </NativeText>
        )}
      </ScrollView>
      <View style={styles.footer}>
        <Button
          variant="accent"
          label={t("guardados.newListScreen.create")}
          loading={create.isPending}
          onPress={submit}
        />
      </View>
    </View>
  );
}

/** Opción de «Quién la ve» (boceto NuevaLista): nombre y explicación, con borde verde si está elegida. */
function Option({
  label,
  hint,
  checked,
  onPress,
}: {
  label: string;
  hint: string;
  checked: boolean;
  onPress: () => void;
}) {
  const border: ViewStyle = { borderColor: checked ? colors.accent : colors.border };
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={`${label}. ${hint}`}
      accessibilityState={{ checked, selected: checked }}
      onPress={onPress}
      style={[styles.option, border]}
    >
      <View style={[styles.radio, checked && styles.radioChecked]}>
        {checked ? <View style={styles.dot} /> : null}
      </View>
      <View style={styles.optionTexts}>
        <NativeText style={styles.optionLabel}>{label}</NativeText>
        <NativeText style={styles.optionHint}>{hint}</NativeText>
      </View>
    </Pressable>
  );
}

const RADIO = 22;
const DOT = 12;

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  content: { paddingTop: spacing.lg3, paddingHorizontal: spacing.lg3, paddingBottom: spacing.xl },
  crumb: { flexDirection: "row", alignItems: "center", gap: spacing.md, marginBottom: spacing.md2 },
  crumbText: { ...typography.caption, flex: 1, color: colors.textSecondary },
  title: { ...typography.largeTitle, color: colors.text, marginBottom: spacing.lg },
  label: {
    ...typography.labelSmall,
    color: colors.text,
    marginBottom: spacing.sm,
  },
  options: { gap: spacing.sm },
  option: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    minHeight: 60,
    backgroundColor: colors.white,
    borderWidth: borderWidth.strong,
    borderRadius: radius.sm,
    paddingVertical: spacing.sm2,
    paddingHorizontal: spacing.md2,
  },
  radio: {
    width: RADIO,
    height: RADIO,
    borderRadius: RADIO / 2,
    borderWidth: borderWidth.mark,
    borderColor: colors.borderStrong,
    alignItems: "center",
    justifyContent: "center",
  },
  radioChecked: { borderColor: colors.accent },
  dot: { width: DOT, height: DOT, borderRadius: DOT / 2, backgroundColor: colors.accent },
  optionTexts: { flex: 1 },
  optionLabel: { ...typography.bodyStrong, fontSize: 14.5, color: colors.text },
  optionHint: { ...typography.captionSmall, color: colors.textSecondary },
  trips: { marginTop: spacing.lg },
  tripList: { gap: spacing.sm },
  note: { ...typography.caption, color: colors.textSecondary },
  error: { ...typography.caption, color: colors.danger, marginTop: spacing.md },
  footer: {
    backgroundColor: colors.white,
    borderTopColor: colors.border,
    borderTopWidth: borderWidth.thin,
    paddingTop: spacing.md,
    paddingHorizontal: spacing.lg3,
    paddingBottom: spacing.lg,
  },
});
