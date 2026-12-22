import {
  borderWidth,
  Button,
  colors,
  coverGradientPoints,
  coverGradients,
  Icon,
  layout,
  radius,
  spacing,
  typography,
} from "@app/ui";
import { LinearGradient } from "expo-linear-gradient";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text as NativeText, View } from "react-native";
import { AuthScreen, Checkbox, FieldError, TextAction, TextField } from "../identidad";
import type { ProfilePatch } from "./api";
import { useSaveProfile } from "./useProfile";

const INTERESTS = [
  "gastronomia",
  "cultura",
  "naturaleza",
  "playa",
  "ciudades",
  "aventura",
] as const;
// Degradado de cada tarjeta de interés, como en el boceto (índices de `coverGradients`).
const INTEREST_GRADIENT = {
  gastronomia: 5,
  cultura: 0,
  naturaleza: 1,
  playa: 3,
  ciudades: 2,
  aventura: 4,
} as const;
// Marca de selección de la tarjeta (22) y su icono (12).
const TICK_BOX = 22;
const TICK_ICON = 12;
const INTENTS = ["plan", "publish"] as const;

function toggle<T>(list: readonly T[], value: T): T[] {
  return list.includes(value) ? list.filter((item) => item !== value) : [...list, value];
}

/**
 * Primeros pasos. «Empezar» guarda las respuestas y «Ahora no» solo marca el paso como hecho.
 * Si el guardado falla no se retiene a la persona: `onDone` se llama igual y la pantalla
 * volverá a salir en el próximo arranque.
 */
export function OnboardingScreen({ onDone }: { onDone: () => void }) {
  const { t } = useTranslation();
  const save = useSaveProfile();
  const [city, setCity] = useState("");
  const [interests, setInterests] = useState<string[]>([]);
  const [budget, setBudget] = useState("");
  const [intent, setIntent] = useState<(typeof INTENTS)[number][]>([]);
  const [budgetInvalid, setBudgetInvalid] = useState(false);
  const [busy, setBusy] = useState(false);

  async function finish(patch: ProfilePatch) {
    setBusy(true);
    try {
      await save({ ...patch, onboardingCompleted: true });
    } finally {
      onDone();
    }
  }

  function start() {
    const amount = budget.trim() === "" ? null : Number(budget.replace(",", "."));
    if (amount !== null && (!Number.isFinite(amount) || amount < 0)) {
      setBudgetInvalid(true);
      return;
    }
    setBudgetInvalid(false);
    const preferences: NonNullable<ProfilePatch["preferences"]> = {};
    if (interests.length > 0) preferences.interests = interests;
    if (amount !== null) preferences.budgetPerTrip = amount;
    if (intent.length > 0) preferences.intent = intent;
    const patch: ProfilePatch = {};
    if (city.trim() !== "") patch.city = city.trim();
    if (Object.keys(preferences).length > 0) patch.preferences = preferences;
    void finish(patch);
  }

  return (
    <AuthScreen
      title={t("onboarding.title")}
      subtitle={t("onboarding.subtitle")}
      subtitleTone="muted"
      titleSize="display"
      gap={spacing.lg4}
      footer={
        <>
          <Button label={t("onboarding.start")} disabled={busy} onPress={start} />
          <TextAction
            label={t("onboarding.skip")}
            size="label"
            tone="muted"
            block
            disabled={busy}
            onPress={() => {
              void finish({});
            }}
          />
        </>
      }
    >
      <TextField label={t("onboarding.city")} icon="map-pin" value={city} onChangeText={setCity} />
      <View style={styles.group}>
        <View style={styles.groupHeader}>
          <NativeText style={styles.groupTitle}>{t("onboarding.interests")}</NativeText>
          <NativeText style={styles.count}>
            {t("onboarding.chosen", { count: interests.length })}
          </NativeText>
        </View>
        <View style={styles.grid}>
          {INTERESTS.map((id) => (
            <InterestTile
              key={id}
              label={t(`onboarding.interest.${id}`)}
              gradient={coverGradients[INTEREST_GRADIENT[id]] as readonly [string, string]}
              checked={interests.includes(id)}
              onPress={() => {
                setInterests((current) => toggle(current, id));
              }}
            />
          ))}
        </View>
      </View>
      <View>
        <TextField
          label={t("onboarding.budget")}
          value={budget}
          onChangeText={setBudget}
          keyboardType="numeric"
        />
        {budgetInvalid ? <FieldError message={t("onboarding.budgetInvalid")} /> : null}
      </View>
      <View style={styles.group}>
        <NativeText style={styles.groupTitle}>{t("onboarding.intent")}</NativeText>
        <View style={styles.intents}>
          {INTENTS.map((id) => (
            <Checkbox
              key={id}
              card
              label={t(`onboarding.${id}`)}
              checked={intent.includes(id)}
              onChange={() => {
                setIntent((current) => toggle(current, id));
              }}
            />
          ))}
        </View>
      </View>
    </AuthScreen>
  );
}

type InterestTileProps = {
  label: string;
  gradient: readonly [string, string];
  checked: boolean;
  onPress: () => void;
};

/** Tarjeta de interés: portada con degradado, nombre abajo y marca de selección arriba. */
function InterestTile({ label, gradient, checked, onPress }: InterestTileProps) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={label}
      accessibilityState={{ checked }}
      onPress={onPress}
      style={[styles.tile, checked && styles.tileChecked]}
    >
      <LinearGradient
        colors={[...gradient]}
        {...coverGradientPoints}
        style={StyleSheet.absoluteFill}
      />
      <LinearGradient
        colors={[colors.overlay, colors.overlayClear]}
        start={{ x: 0, y: 1 }}
        end={{ x: 0, y: 0.3 }}
        style={StyleSheet.absoluteFill}
      />
      <NativeText style={styles.tileLabel}>{label}</NativeText>
      <View style={[styles.tick, checked && styles.tickChecked]}>
        {checked ? (
          <Icon name="check" size={TICK_ICON} color={colors.white} strokeWidth={3} />
        ) : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  group: { gap: spacing.sm },
  groupHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" },
  groupTitle: { ...typography.labelSmall, color: colors.text },
  count: { ...typography.captionSmall, color: colors.textSecondary },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  tile: {
    width: "48.5%",
    flexGrow: 1,
    minHeight: layout.interestTile,
    borderRadius: radius.sm,
    borderWidth: borderWidth.tile,
    borderColor: "transparent",
    overflow: "hidden",
    justifyContent: "flex-end",
    paddingHorizontal: spacing.sm2,
    paddingBottom: spacing.xs2,
  },
  tileChecked: { borderColor: colors.accent },
  tileLabel: { ...typography.label, color: colors.white },
  tick: {
    position: "absolute",
    top: spacing.xs2,
    right: spacing.xs2,
    width: TICK_BOX,
    height: TICK_BOX,
    borderRadius: TICK_BOX / 2,
    borderWidth: borderWidth.mark,
    borderColor: colors.white,
    backgroundColor: colors.overlayLight,
    alignItems: "center",
    justifyContent: "center",
  },
  tickChecked: { backgroundColor: colors.accent },
  intents: { gap: spacing.sm },
});
