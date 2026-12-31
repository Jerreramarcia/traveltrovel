import { Button, colors, radius, spacing, typography } from "@app/ui";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, StyleSheet, Text as NativeText, View } from "react-native";
import { useToast } from "../../lib/toast";
import { useGoBack } from "../../navigation/useGoBack";
import { AuthScreen, QueryErrorCard } from "../../ui";
import { getNetwork } from "../sinconexion";
import type { HiddenCreator } from "./api";
import { useHiddenCreators, useToggleHiddenCreator } from "./hooks";

/**
 * Ajustes › Privacidad › «Creadores ocultos» (spec §2.3.6, sin boceto: las piezas de Ajustes): a
 * quién he dejado de ver, con «Volver a ver» en cada fila. La otra persona no lo sabe.
 */
export function HiddenCreatorsScreen() {
  const { t } = useTranslation();
  const goBack = useGoBack("/ajustes/privacidad");
  const query = useHiddenCreators();
  return (
    <AuthScreen
      title={t("comunidad.hiddenCreators.title")}
      label={t("comunidad.hiddenCreators.label")}
      subtitle={t("comunidad.hiddenCreators.hint")}
      titleSize="largeTitle"
      onBack={goBack}
      gap={spacing.sm2}
    >
      {query.data !== undefined ? (
        query.data.length === 0 ? (
          <NativeText style={styles.empty}>{t("comunidad.hiddenCreators.empty")}</NativeText>
        ) : (
          query.data.map((creator) => <Row key={creator.profileId} creator={creator} />)
        )
      ) : query.isError ? (
        <QueryErrorCard
          message={t("comunidad.hiddenCreators.loadError")}
          onRetry={() => {
            void query.refetch();
          }}
        />
      ) : (
        <ActivityIndicator color={colors.accent} />
      )}
    </AuthScreen>
  );
}

function Row({ creator }: { creator: HiddenCreator }) {
  const { t } = useTranslation();
  const toast = useToast();
  const toggle = useToggleHiddenCreator();
  const show = async () => {
    try {
      await toggle.mutateAsync({ profileId: creator.profileId, hidden: false });
      toast.show({ message: t("comunidad.hiddenCreators.shown", { name: creator.name }) });
    } catch {
      toast.show({
        message: t(
          getNetwork().online ? "comunidad.hiddenCreators.error" : "sinconexion.needsNetwork",
        ),
      });
    }
  };
  return (
    <View style={styles.row}>
      <View style={styles.initial}>
        <NativeText style={styles.initialText}>{creator.name.slice(0, 1).toUpperCase()}</NativeText>
      </View>
      <NativeText numberOfLines={1} style={styles.name}>
        {creator.name}
      </NativeText>
      <Button
        variant="secondary"
        size="compact"
        label={t("comunidad.hiddenCreators.show")}
        accessibilityLabel={t("comunidad.hiddenCreators.showLabel", { name: creator.name })}
        loading={toggle.isPending}
        onPress={() => void show()}
      />
    </View>
  );
}

const INITIAL = 40;

const styles = StyleSheet.create({
  empty: { ...typography.secondary, color: colors.textSecondary },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    minHeight: 60,
    backgroundColor: colors.white,
    borderRadius: radius.sm,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
  },
  initial: {
    width: INITIAL,
    minHeight: INITIAL,
    borderRadius: INITIAL / 2,
    backgroundColor: colors.accent,
    alignItems: "center",
    justifyContent: "center",
  },
  initialText: { ...typography.label, color: colors.white },
  name: { ...typography.bodyStrong, flex: 1, color: colors.text },
});
