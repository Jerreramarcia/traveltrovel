import { CURRENCIES } from "@app/contracts/schemas";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { authErrorKey } from "../identidad";
import { ChoiceForm, SubScreen, WithProfile } from "./ui";
import { useSaveProfile } from "./useProfile";

const SYMBOLS = { EUR: "€", USD: "$", GBP: "£", JPY: "¥" } as const;

export function CurrencyScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const save = useSaveProfile();
  const options = CURRENCIES.map((value) => ({
    value,
    label: `${value} ${SYMBOLS[value]} · ${t(`currencyScreen.${value}`)}`,
  }));
  return (
    <SubScreen title={t("currencyScreen.title")} subtitle={t("currencyScreen.subtitle")}>
      <WithProfile>
        {(profile) => (
          <ChoiceForm
            options={options}
            initial={profile.currency}
            onSave={async (currency) => {
              const result = await save({ currency });
              if (!result.ok) return t(authErrorKey(result));
              router.back();
              return null;
            }}
          />
        )}
      </WithProfile>
    </SubScreen>
  );
}
