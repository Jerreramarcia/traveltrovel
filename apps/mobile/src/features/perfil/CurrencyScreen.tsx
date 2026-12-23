import { CURRENCIES } from "@app/shared";
import { useTranslation } from "react-i18next";
import { authErrorKey } from "../identidad";
import { useCurrencyLabel } from "../../ui";
import { useGoBack } from "../../navigation/useGoBack";
import { ChoiceForm, WithProfile } from "./ui";
import { useSaveProfile } from "./useProfile";

export function CurrencyScreen() {
  const { t } = useTranslation();
  const goBack = useGoBack("/ajustes");
  const save = useSaveProfile();
  const labelOf = useCurrencyLabel();
  const options = CURRENCIES.map((value) => ({ value, label: labelOf(value) }));
  const frame = { title: t("currencyScreen.title"), subtitle: t("currencyScreen.subtitle") };
  return (
    <WithProfile {...frame}>
      {(profile) => (
        <ChoiceForm
          {...frame}
          options={options}
          initial={profile.currency}
          onSave={async (currency) => {
            const result = await save({ currency });
            if (!result.ok) return t(authErrorKey(result));
            goBack();
            return null;
          }}
        />
      )}
    </WithProfile>
  );
}
