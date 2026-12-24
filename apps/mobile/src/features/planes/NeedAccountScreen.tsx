import { Button, CircleIconButton, colors, IconBadge, radius, spacing, typography } from "@app/ui";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text as NativeText, View } from "react-native";
import { useGoBack } from "../../navigation/useGoBack";
import { usePlan } from "./hooks";
import { PlanThumb } from "./parts";

export type NeedAccountAction = "guardar" | "usar" | "lugar" | "publicar";
const HERO_TOP = 171;
const ACTIONS: readonly NeedAccountAction[] = ["guardar", "usar", "lugar", "publicar"];

/**
 * «Cuenta para guardar» (boceto NecesitasCuentaGratis): leer los planes es libre, pero guardarlos,
 * usarlos en un viaje o publicar necesita cuenta. `action` es lo que se quería hacer (`guardar`,
 * `usar`, `lugar` o `publicar`; otra cosa cuenta como `guardar`) y `planId`, el plan que se miraba.
 * El «Gratis» del boceto es de otra fase y no se pinta.
 */
export function NeedAccountScreen({
  planId,
  action,
}: {
  planId: string | undefined;
  action: string | undefined;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const goBack = useGoBack("/descubrir");
  const known = ACTIONS.find((candidate) => candidate === action) ?? "guardar";
  const plan = usePlan(planId ?? "", planId !== undefined);
  return (
    <View style={styles.screen}>
      <View style={styles.body}>
        <View style={styles.top}>
          <CircleIconButton
            icon="chevron-left"
            accessibilityLabel={t("planes.needAccount.back")}
            onPress={goBack}
          />
          <NativeText style={styles.label}>
            {t(`planes.needAccount.actions.${known}.label`)}
          </NativeText>
        </View>
        <View style={styles.hero}>
          <IconBadge icon="user" tone="accent" />
        </View>
        <NativeText accessibilityRole="header" style={styles.title}>
          {t(`planes.needAccount.actions.${known}.title`)}
        </NativeText>
        <NativeText style={styles.text}>{t(`planes.needAccount.actions.${known}.body`)}</NativeText>
        {plan.data === undefined ? null : (
          <View style={styles.card}>
            <PlanThumb plan={plan.data} />
            <View style={styles.cardText}>
              <NativeText numberOfLines={2} style={styles.cardTitle}>
                {plan.data.title}
              </NativeText>
              <NativeText numberOfLines={1} style={styles.cardBy}>
                {t("planes.needAccount.planBy", { name: plan.data.author.name })}
              </NativeText>
            </View>
          </View>
        )}
      </View>
      <View style={styles.footer}>
        <Button
          label={t("planes.needAccount.createAccount")}
          onPress={() => {
            router.push("/crear-cuenta");
          }}
        />
        <Button
          variant="secondary"
          label={t("planes.needAccount.haveAccount")}
          onPress={() => {
            router.push("/entrar");
          }}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  body: { flex: 1, padding: spacing.lg3 },
  top: { flexDirection: "row", alignItems: "center", gap: spacing.md, marginBottom: spacing.md2 },
  label: { ...typography.caption, flex: 1, color: colors.textSecondary },
  // El hueco de arriba de la maqueta del boceto (171 bajo la fila de volver).
  hero: { alignItems: "center", marginTop: HERO_TOP, marginBottom: spacing.lg2 },
  title: { ...typography.title, color: colors.text, textAlign: "center", marginBottom: spacing.sm },
  text: {
    ...typography.bodyText,
    color: colors.textBody,
    textAlign: "center",
    marginBottom: spacing.md2,
  },
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    backgroundColor: colors.white,
    borderRadius: radius.sm,
    padding: spacing.sm2,
  },
  cardText: { flex: 1 },
  cardTitle: { ...typography.bodyStrong, color: colors.text },
  cardBy: { ...typography.captionSmall, color: colors.textSecondary },
  footer: {
    backgroundColor: colors.white,
    borderTopColor: colors.border,
    borderTopWidth: 1,
    paddingTop: spacing.md,
    paddingHorizontal: spacing.lg3,
    paddingBottom: spacing.lg,
    gap: spacing.sm,
  },
});
