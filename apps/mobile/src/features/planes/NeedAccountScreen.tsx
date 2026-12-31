import { Button, CircleIconButton, colors, IconBadge, radius, spacing, typography } from "@app/ui";
import { type Href, useRouter } from "expo-router";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text as NativeText, View } from "react-native";
import { useGoBack } from "../../navigation/useGoBack";
import { setPostLoginTarget } from "../identidad";
import { usePlan } from "./hooks";
import { PlanThumb } from "./parts";

export type NeedAccountAction =
  "guardar" | "usar" | "lugar" | "publicar" | "valorar" | "denunciar" | "ocultar";
const HERO_TOP = 171;
const ACTIONS: readonly NeedAccountAction[] = [
  "guardar",
  "usar",
  "lugar",
  "publicar",
  "valorar",
  "denunciar",
  "ocultar",
];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * A donde volver tras entrar o crear la cuenta: la pantalla que guarda el plan (o la parada como
 * lugar) la que lo usa en un viaje, la tarjeta de la parada (que abre «Añadir a mi día») o las
 * reseñas del plan (para escribir una). Publicar, denunciar y dejar de ver no vuelven a su acción:
 * la persona la vuelve a pedir. Los ids
 * vienen de la dirección: solo se aceptan con forma de UUID, para no armar rutas con otra cosa.
 */
function resumeHref(
  planId: string | undefined,
  action: NeedAccountAction,
  stopId: string | undefined,
): Href | null {
  if (planId === undefined || !UUID.test(planId)) return null;
  if (action === "guardar") return `/planes/${planId}/guardado`;
  // Tras entrar se vuelve a las reseñas: la API dirá entonces si se puede escribir una.
  if (action === "valorar") return `/planes/${planId}/resenas` as Href;
  const stop = stopId !== undefined && UUID.test(stopId) ? stopId : undefined;
  if (action === "lugar" && stop !== undefined) {
    return `/planes/${planId}/guardado?parada=${stop}` as Href;
  }
  if (action === "usar") {
    // Añadir a mi día es una hoja sobre la tarjeta: se vuelve a la tarjeta, que la abre.
    return stop === undefined
      ? `/planes/${planId}/usar`
      : (`/planes/${planId}/parada/${stop}?anadir=1` as Href);
  }
  return null;
}

/**
 * «Cuenta para guardar» (boceto NecesitasCuentaGratis): leer los planes es libre, pero guardarlos,
 * usarlos en un viaje, publicar, reseñar, denunciar o dejar de ver a alguien necesita cuenta.
 * `action` es lo que se quería hacer (`guardar`, `usar`, `lugar`, `publicar`, `valorar`, `denunciar` u
 * `ocultar`; otra cosa cuenta como `guardar`), `planId`, el plan que se miraba y
 * `stopId`, la parada de la que se pedía. Al entrar o crear la cuenta se vuelve a lo que se quería
 * hacer (`setPostLoginTarget`).
 * El «Gratis» del boceto es de otra fase y no se pinta.
 */
export function NeedAccountScreen({
  planId,
  action,
  stopId,
}: {
  planId: string | undefined;
  action: string | undefined;
  stopId?: string | undefined;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const goBack = useGoBack("/descubrir");
  const known = ACTIONS.find((candidate) => candidate === action) ?? "guardar";
  const plan = usePlan(planId ?? "", planId !== undefined);
  // Se apunta a donde volver al pasar a entrar; si se sale de esta pantalla sin haber entrado (el
  // botón, el gesto de volver…), se olvida. Entrar lo recoge antes (`takePostLoginTarget`).
  const pending = useRef(false);
  useEffect(
    () => () => {
      if (pending.current) setPostLoginTarget(null);
    },
    [],
  );
  const toAccount = (href: Href) => {
    const target = resumeHref(planId, known, stopId);
    setPostLoginTarget(target);
    pending.current = target !== null;
    router.push(href);
  };
  return (
    <View style={styles.screen}>
      <View style={styles.body}>
        <View style={styles.top}>
          <CircleIconButton
            icon="chevron-left"
            accessibilityLabel={t("planes.needAccount.back")}
            onPress={() => {
              setPostLoginTarget(null);
              goBack();
            }}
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
            toAccount("/crear-cuenta");
          }}
        />
        <Button
          variant="secondary"
          label={t("planes.needAccount.haveAccount")}
          onPress={() => {
            toAccount("/entrar");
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
