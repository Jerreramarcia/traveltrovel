import { Button } from "@app/ui";
import { useRouter } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { authErrorKey, Checkbox, FieldError } from "../identidad";
import type { Profile } from "./api";
import { SubScreen, WithProfile } from "./ui";
import { useSaveProfile } from "./useProfile";

type Notifications = Profile["preferences"]["notifications"];
const KEYS = [
  "tripExpenses",
  "bookings",
  "salesAndReviews",
  "newsByEmail",
  "weeklySummary",
] as const satisfies readonly (keyof Notifications)[];

export function NotificationsScreen() {
  const { t } = useTranslation();
  return (
    <SubScreen title={t("notificationsScreen.title")}>
      <WithProfile>{(profile) => <Form initial={profile.preferences.notifications} />}</WithProfile>
    </SubScreen>
  );
}

function Form({ initial }: { initial: Notifications }) {
  const { t } = useTranslation();
  const router = useRouter();
  const save = useSaveProfile();
  const [values, setValues] = useState<Notifications>(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      {KEYS.map((key) => (
        <Checkbox
          key={key}
          label={t(`notificationsScreen.${key}`)}
          checked={values[key]}
          onChange={(checked) => {
            setValues((previous) => ({ ...previous, [key]: checked }));
          }}
        />
      ))}
      {error !== null ? <FieldError message={error} /> : null}
      <Button
        label={t("settings.save")}
        disabled={busy}
        onPress={() => {
          setBusy(true);
          setError(null);
          void save({ preferences: { notifications: values } })
            .then((result) => {
              if (result.ok) router.back();
              else setError(t(authErrorKey(result)));
            })
            .finally(() => {
              setBusy(false);
            });
        }}
      />
    </>
  );
}
