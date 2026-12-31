import { colors, radius, spacing, typography } from "@app/ui";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text as NativeText, View } from "react-native";
import { TextAction } from "../../../ui";
import type { MyPlan } from "../publish/api";
import { removedLine } from "./state";

/** Por qué retiró la moderación mi plan, con las normas. Sin retirada no pinta nada. */
export function RemovalNotice({ removal }: { removal: MyPlan["removal"] }) {
  const { t } = useTranslation();
  const router = useRouter();
  if (removal === null) return null;
  return (
    <View style={styles.card}>
      <NativeText style={styles.reason}>{removedLine(t, removal.reason)}</NativeText>
      <TextAction
        block
        size="label"
        label={t("planes.mine.rejected.rules")}
        onPress={() => {
          router.push("/mis-planes/normas");
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.white,
    borderRadius: radius.chip,
    padding: spacing.md,
    gap: spacing.xs2,
  },
  reason: { ...typography.label, color: colors.text },
});
