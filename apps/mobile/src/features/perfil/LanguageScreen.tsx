import { LANGUAGES } from "@app/contracts/schemas";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { authErrorKey } from "../identidad";
import { setAppLanguage } from "../../lib/language";
import { LANGUAGE_NAMES } from "./languages";
import { ChoiceForm, WithProfile } from "./ui";
import { useSaveProfile } from "./useProfile";

const OPTIONS = LANGUAGES.map((value) => ({ value, label: LANGUAGE_NAMES[value] }));

export function LanguageScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const save = useSaveProfile();
  return (
    <WithProfile title={t("languageScreen.title")}>
      {(profile) => (
        <ChoiceForm
          title={t("languageScreen.title")}
          note={t("languageScreen.note")}
          options={OPTIONS}
          initial={profile.language}
          onSave={async (language) => {
            const result = await save({ language });
            if (!result.ok) return t(authErrorKey(result));
            await setAppLanguage(language);
            router.back();
            return null;
          }}
        />
      )}
    </WithProfile>
  );
}
