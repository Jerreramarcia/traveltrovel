import { CURRENCIES, CURRENCY_SYMBOLS } from "@app/shared";
import { useTranslation } from "react-i18next";
import { authErrorKey } from "../identidad";
import { useGoBack } from "../../navigation/useGoBack";
import { ChoiceForm, WithProfile } from "./ui";
import { useSaveProfile } from "./useProfile";

/** El símbolo tras el código (`EUR €`), o nada si la divisa solo tiene código. */
const symbolOf = (code: (typeof CURRENCIES)[number]) =>
  CURRENCY_SYMBOLS[code] === undefined ? "" : ` ${CURRENCY_SYMBOLS[code]}`;

export function CurrencyScreen() {
  const { t } = useTranslation();
  const goBack = useGoBack("/ajustes");
  const save = useSaveProfile();
  const options = CURRENCIES.map((value) => ({
    value,
    label: `${value}${symbolOf(value)} · ${t(`currencyScreen.${value}`)}`,
  }));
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
