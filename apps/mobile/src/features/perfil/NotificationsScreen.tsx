import { Button, spacing } from "@app/ui";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { authErrorKey } from "../identidad";
import { Checkbox, FieldError } from "../../ui";
import { useGoBack } from "../../navigation/useGoBack";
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
    <WithProfile title={t("notificationsScreen.title")}>
      {(profile) => <Form initial={profile.preferences.notifications} />}
    </WithProfile>
  );
}

// Los que llevan una segunda línea en el boceto.
const HINTS = {
  tripExpenses: "notificationsScreen.tripExpensesHint",
  bookings: "notificationsScreen.bookingsHint",
  salesAndReviews: "notificationsScreen.salesAndReviewsHint",
} as const;

function Form({ initial }: { initial: Notifications }) {
  const { t } = useTranslation();
  const goBack = useGoBack("/ajustes");
  const save = useSaveProfile();
  const [values, setValues] = useState<Notifications>(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <SubScreen
      title={t("notificationsScreen.title")}
      gap={spacing.sm}
      footer={
        <Button
          label={t("settings.save")}
          disabled={busy}
          onPress={() => {
            setBusy(true);
            setError(null);
            void save({ preferences: { notifications: values } })
              .then((result) => {
                if (result.ok) goBack();
                else setError(t(authErrorKey(result)));
              })
              .finally(() => {
                setBusy(false);
              });
          }}
        />
      }
    >
      {KEYS.map((key) => (
        <Checkbox
          key={key}
          card
          tall
          label={t(`notificationsScreen.${key}`)}
          {...(key in HINTS ? { description: t(HINTS[key as keyof typeof HINTS]) } : {})}
          checked={values[key]}
          onChange={(checked) => {
            setValues((previous) => ({ ...previous, [key]: checked }));
          }}
        />
      ))}
      {error !== null ? <FieldError message={error} /> : null}
    </SubScreen>
  );
}
