import { Button, Card, Text } from "@app/ui";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { AuthScreen } from "./AuthScreen";

/** Muestra «Términos de uso» o «Política de privacidad» (`/legal/:doc`). */
export function LegalDocumentScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { doc } = useLocalSearchParams<{ doc?: string }>();
  const privacy = doc === "privacidad";
  const keys = privacy
    ? ([
        ["legal.privacy.s1Title", "legal.privacy.s1Body"],
        ["legal.privacy.s2Title", "legal.privacy.s2Body"],
        ["legal.privacy.s3Title", "legal.privacy.s3Body"],
      ] as const)
    : ([
        ["legal.terms.s1Title", "legal.terms.s1Body"],
        ["legal.terms.s2Title", "legal.terms.s2Body"],
        ["legal.terms.s3Title", "legal.terms.s3Body"],
      ] as const);
  return (
    <AuthScreen title={privacy ? t("legal.privacy.title") : t("legal.terms.title")}>
      <Card>
        <Text variant="heading">{t("legal.provisional")}</Text>
      </Card>
      {keys.map(([title, body]) => (
        <Text key={title}>
          {t(title)}
          {"\n"}
          {t(body)}
        </Text>
      ))}
      <Button
        label={t("legal.back")}
        variant="secondary"
        onPress={() => {
          router.back();
        }}
      />
    </AuthScreen>
  );
}
