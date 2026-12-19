import { Button, spacing, Text } from "@app/ui";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ScrollView, StyleSheet } from "react-native";
import { Checkbox, FieldError, TextField } from "../identidad";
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
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Text variant="heading">{t("onboarding.title")}</Text>
      <Text variant="secondary">{t("onboarding.subtitle")}</Text>
      <TextField label={t("onboarding.city")} value={city} onChangeText={setCity} />
      <Text>{t("onboarding.interests")}</Text>
      {INTERESTS.map((id) => (
        <Checkbox
          key={id}
          label={t(`onboarding.interest.${id}`)}
          checked={interests.includes(id)}
          onChange={() => {
            setInterests((current) => toggle(current, id));
          }}
        />
      ))}
      <TextField
        label={t("onboarding.budget")}
        value={budget}
        onChangeText={setBudget}
        keyboardType="numeric"
      />
      {budgetInvalid ? <FieldError message={t("onboarding.budgetInvalid")} /> : null}
      <Text>{t("onboarding.intent")}</Text>
      {INTENTS.map((id) => (
        <Checkbox
          key={id}
          label={t(`onboarding.${id}`)}
          checked={intent.includes(id)}
          onChange={() => {
            setIntent((current) => toggle(current, id));
          }}
        />
      ))}
      <Button label={t("onboarding.start")} disabled={busy} onPress={start} />
      <Button
        label={t("onboarding.skip")}
        variant="secondary"
        disabled={busy}
        onPress={() => {
          void finish({});
        }}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.xl, gap: spacing.lg },
});
