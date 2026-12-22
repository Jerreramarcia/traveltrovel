import { Button, spacing } from "@app/ui";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import { GoogleMark } from "./BrandMarks";
import { FieldError } from "./fields";
import { useGoogleSignIn } from "./useGoogleSignIn";

export function GoogleButton() {
  const { t } = useTranslation();
  const { busy, errorKey, start } = useGoogleSignIn();
  return (
    <View style={styles.box}>
      <Button
        label={t("auth.login.google")}
        variant="light"
        leading={<GoogleMark />}
        disabled={busy}
        onPress={() => {
          void start();
        }}
      />
      {errorKey !== null ? <FieldError message={t(errorKey)} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({ box: { gap: spacing.sm } });
