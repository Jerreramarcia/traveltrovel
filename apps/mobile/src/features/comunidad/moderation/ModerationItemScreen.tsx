import { Button, colors, radius, spacing, typography } from "@app/ui";
import { type Href, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text as NativeText, View } from "react-native";
import { useToast } from "../../../lib/toast";
import { useGoBack } from "../../../navigation/useGoBack";
import { AuthScreen, FieldError, RadioRow, TextAction } from "../../../ui";
import { usePlan } from "../../planes";
import { StateScreen } from "../../sistema";
import { ApiFailure } from "../../viajes";
import type { ModerationItem } from "../api";
import { useModerate, useModerationQueue } from "../hooks";
import { COMMUNITY_RULES, type CommunityRule } from "../reportOptions";
import { itemFacts, itemPreview, itemReasons } from "./ModerationQueueScreen";

const QUEUE: Href = "/revision/denuncias";
type Action = "hide" | "dismiss" | "revoke_badge";

/** Dónde se ve la cosa: la ficha, el visor de la foto, las reseñas del plan o la lista. */
function placeOf(item: ModerationItem): Href | null {
  switch (item.targetType) {
    case "plan":
      return `/planes/${item.targetId}` as Href;
    case "plan_media":
      return item.planId === null ? null : (`/planes/${item.planId}/foto/${item.targetId}` as Href);
    case "review":
      return item.planId === null ? null : (`/planes/${item.planId}/resenas` as Href);
    case "list":
      return `/listas/${item.targetId}` as Href;
  }
}

/**
 * Lo denunciado de una cosa, para decidir (spec §2.5.7): cuántas denuncias, sus motivos y lo que
 * cuentan, «Ver en su sitio» y las acciones. «Ocultar» pide la norma que incumple (la lee el
 * autor); «Quitar la insignia», solo en planes con «Plan probado», también (Ruling 9);
 * «Descartar» cierra sin tocar nada. Nunca sale quién denunció. La cosa se busca en las páginas de
 * la bandeja; si ya no está, es que se decidió. Si una página falla se deja de buscar y se ofrece
 * reintentar; a quien no revisa, la API le responde 404 y la pantalla dice que no existe.
 */
export function ModerationItemScreen({ targetKey }: { targetKey: string }) {
  const { t } = useTranslation();
  const router = useRouter();
  const query = useModerationQueue();
  // Lo que se está decidiendo sigue en pantalla mientras se sale: la bandeja se vuelve a pedir y
  // ya no lo trae, y no debe asomar «Ya se ha decidido».
  const [deciding, setDeciding] = useState<ModerationItem | null>(null);
  const item = query.items?.find((one) => one.targetKey === targetKey) ?? deciding ?? undefined;
  const { hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage } = query;
  const more =
    item === undefined && query.items !== undefined && hasNextPage && !isFetchNextPageError;
  useEffect(() => {
    if (more && !isFetchingNextPage) void fetchNextPage();
  }, [more, isFetchingNextPage, fetchNextPage]);
  if (item !== undefined) return <Decide item={item} onDecide={setDeciding} />;
  if (
    query.items === undefined &&
    query.error instanceof ApiFailure &&
    query.error.status === 404
  ) {
    return (
      <StateScreen
        kind="error"
        title={t("comunidad.moderation.noAccessTitle")}
        message={t("comunidad.moderation.noAccessBody")}
        primary={{
          label: t("comunidad.moderation.toProfile"),
          onPress: () => {
            router.dismissTo("/perfil");
          },
        }}
      />
    );
  }
  if (query.isError && !query.isFetching) {
    const retry = () => void (isFetchNextPageError ? fetchNextPage() : query.refetch());
    return <StateScreen kind="error" primary={{ label: t("state.retry"), onPress: retry }} />;
  }
  if (query.items === undefined || more || query.isFetching) return <StateScreen kind="loading" />;
  return (
    <StateScreen
      kind="error"
      title={t("comunidad.moderation.goneTitle")}
      message={t("comunidad.moderation.goneBody")}
      primary={{
        label: t("comunidad.moderation.toQueue"),
        onPress: () => {
          router.dismissTo(QUEUE);
        },
      }}
    />
  );
}

function errorKey(failure: unknown) {
  if (failure instanceof ApiFailure) {
    if (failure.status === 404) return "comunidad.moderation.errors.gone" as const;
    if (failure.status === 409) return "comunidad.moderation.errors.noBadge" as const;
    if (failure.status === 0) return "sinconexion.needsNetwork" as const;
  }
  return "comunidad.moderation.errors.generic" as const;
}

function Decide({
  item,
  onDecide,
}: {
  item: ModerationItem;
  onDecide: (item: ModerationItem) => void;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const toast = useToast();
  const goBack = useGoBack(QUEUE);
  const moderate = useModerate();
  // La insignia solo se mira en un plan: la ficha dice si la tiene.
  const plan = usePlan(item.targetId, item.targetType === "plan");
  const verified = item.targetType === "plan" && plan.data?.verified === true;
  const [rule, setRule] = useState<CommunityRule | null>(null);
  const [error, setError] = useState<string | null>(null);
  const place = placeOf(item);

  const decide = async (action: Action) => {
    // Ocultar y quitar la insignia, solo con la norma elegida.
    const input =
      action === "dismiss" ? { action } : rule === null ? null : { action, reason: rule };
    if (moderate.isPending || input === null) return;
    setError(null);
    onDecide(item);
    try {
      await moderate.mutateAsync({ targetKey: item.targetKey, ...input });
      toast.show({ message: t(`comunidad.moderation.done.${action}`) });
      router.dismissTo(QUEUE);
    } catch (failure) {
      setError(t(errorKey(failure)));
    }
  };
  const needRule = rule === null ? t("comunidad.moderation.needRule") : undefined;

  return (
    <AuthScreen
      label={t("comunidad.moderation.label")}
      title={itemPreview(t, item)}
      subtitle={itemFacts(t, item)}
      onBack={goBack}
      gap={spacing.sm}
      footer={
        <>
          <Button
            label={t("comunidad.moderation.hide")}
            variant="danger"
            disabled={rule === null || moderate.isPending}
            disabledReason={needRule}
            onPress={() => void decide("hide")}
          />
          {verified ? (
            <Button
              label={t("comunidad.moderation.revokeBadge")}
              variant="secondary"
              disabled={rule === null || moderate.isPending}
              disabledReason={needRule}
              onPress={() => void decide("revoke_badge")}
            />
          ) : null}
          <Button
            label={t("comunidad.moderation.dismiss")}
            variant="secondary"
            disabled={moderate.isPending}
            onPress={() => void decide("dismiss")}
          />
        </>
      }
    >
      {place === null ? null : (
        <TextAction
          label={t("comunidad.moderation.viewInPlace")}
          size="label"
          onPress={() => {
            router.push(place);
          }}
        />
      )}
      <NativeText accessibilityRole="header" style={styles.section}>
        {t("comunidad.moderation.reasons")}
      </NativeText>
      <NativeText style={styles.body}>{itemReasons(t, item)}</NativeText>
      <NativeText accessibilityRole="header" style={styles.section}>
        {t("comunidad.moderation.texts")}
      </NativeText>
      {item.texts.length === 0 ? (
        <NativeText style={styles.muted}>{t("comunidad.moderation.noTexts")}</NativeText>
      ) : (
        item.texts.map((text, index) => (
          // Los textos no tienen id y pueden repetirse: van en el orden de llegada.
          <View key={index} style={styles.quote}>
            <NativeText style={styles.body}>{text}</NativeText>
          </View>
        ))
      )}
      <NativeText accessibilityRole="header" style={styles.section}>
        {t("comunidad.moderation.rule")}
      </NativeText>
      <NativeText style={styles.muted}>{t("comunidad.moderation.ruleHint")}</NativeText>
      {COMMUNITY_RULES.map((one) => (
        <RadioRow
          key={one}
          label={`${t(`planes.mine.rules.items.${one}.strong`)}${t(`planes.mine.rules.items.${one}.rest`)}`}
          checked={rule === one}
          onPress={() => {
            setRule(one);
          }}
        />
      ))}
      {error === null ? null : <FieldError message={error} />}
    </AuthScreen>
  );
}

const styles = StyleSheet.create({
  section: { ...typography.label, color: colors.text, marginTop: spacing.sm },
  body: { ...typography.secondary, color: colors.textBody },
  muted: { ...typography.caption, color: colors.textSecondary },
  quote: { backgroundColor: colors.white, borderRadius: radius.sm, padding: spacing.md },
});
