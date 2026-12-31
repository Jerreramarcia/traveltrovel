import {
  Button,
  colors,
  Icon,
  type IconName,
  iconSize,
  radius,
  spacing,
  typography,
} from "@app/ui";
import { type Href, useRouter } from "expo-router";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text as NativeText, View } from "react-native";
import { useGoBack } from "../../../navigation/useGoBack";
import { AppRefreshControl, AuthScreen, QueryErrorCard } from "../../../ui";
import { OfflineBanner, useIsOnline } from "../../sinconexion";
import { StateScreen } from "../../sistema";
import { ApiFailure } from "../../viajes";
import type { ModerationItem, ReportTarget } from "../api";
import { useModerationQueue } from "../hooks";
import { reasonLabel } from "../reportOptions";

/** El icono de cada cosa denunciable. */
const ICONS: Record<ReportTarget, IconName> = {
  plan: "map",
  plan_media: "image",
  review: "star",
  list: "list",
};
const TILE = 40;

/** «Reseña · 3 denuncias». */
export const itemFacts = (t: TFunction, item: ModerationItem) =>
  `${t(`comunidad.moderation.kinds.${item.targetType}`)} · ${t("comunidad.moderation.count", { count: item.count })}`;

/** «Spam o publicidad (2) · Otro motivo (1)», como los da la API (de más a menos). */
export const itemReasons = (t: TFunction, item: ModerationItem) =>
  item.reasons
    .map((one) =>
      t("comunidad.moderation.reason", {
        reason: reasonLabel(t, item.targetType, one.reason),
        count: one.count,
      }),
    )
    .join(" · ");

/** La vista previa de la cosa; si ya no existe, la API la da vacía. */
export const itemPreview = (t: TFunction, item: ModerationItem) =>
  item.preview === "" ? t("comunidad.moderation.noPreview") : item.preview;

/** Su pantalla: la clave lleva «:», que va codificado en la dirección. */
export const moderationItemHref = (targetKey: string) =>
  `/revision/denuncias/${encodeURIComponent(targetKey)}` as Href;

/**
 * La bandeja de moderación (spec §2.5.6, sin boceto: las piezas de «Revisar planes»): lo denunciado
 * y abierto, agrupado por cosa, de lo más denunciado a lo menos, con su vista previa, cuántas
 * denuncias tiene y sus motivos. Nunca quién denunció. Solo revisoras: a las demás la API responde
 * 404 y la pantalla dice que no existe.
 */
export function ModerationQueueScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const goBack = useGoBack("/perfil");
  const online = useIsOnline();
  const query = useModerationQueue();
  const items = query.items;
  if (items === undefined) {
    const retry = { label: t("state.retry"), onPress: () => void query.refetch() };
    if (!online) return <StateScreen kind="offline" primary={retry} />;
    if (query.error instanceof ApiFailure && query.error.status === 404) {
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
    return query.isError ? (
      <StateScreen kind="error" primary={retry} />
    ) : (
      <StateScreen kind="loading" />
    );
  }
  return (
    <AuthScreen
      label={t("comunidad.moderation.label")}
      title={t("comunidad.moderation.title")}
      titleSize="largeTitle"
      subtitle={t("comunidad.moderation.subtitle")}
      onBack={goBack}
      gap={spacing.sm}
      notice={<OfflineBanner />}
      refreshControl={
        <AppRefreshControl refreshing={query.isRefetching} onRefresh={() => void query.refetch()} />
      }
    >
      {items.length === 0 ? (
        <NativeText style={styles.note}>{t("comunidad.moderation.empty")}</NativeText>
      ) : null}
      {items.map((item) => (
        <Entry key={item.targetKey} item={item} />
      ))}
      {query.isFetchNextPageError ? (
        <QueryErrorCard
          message={t("comunidad.moderation.moreError")}
          onRetry={() => void query.fetchNextPage()}
        />
      ) : query.hasNextPage ? (
        <Button
          label={t("comunidad.moderation.more")}
          variant="secondary"
          loading={query.isFetchingNextPage}
          onPress={() => void query.fetchNextPage()}
        />
      ) : null}
    </AuthScreen>
  );
}

function Entry({ item }: { item: ModerationItem }) {
  const { t } = useTranslation();
  const router = useRouter();
  const preview = itemPreview(t, item);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t("comunidad.moderation.open", { preview })}
      onPress={() => {
        router.push(moderationItemHref(item.targetKey));
      }}
      style={styles.entry}
    >
      <View style={styles.tile}>
        <Icon name={ICONS[item.targetType]} size={iconSize.row} color={colors.danger} />
      </View>
      <View style={styles.texts}>
        <NativeText numberOfLines={2} style={styles.title}>
          {preview}
        </NativeText>
        <NativeText style={styles.line}>{itemFacts(t, item)}</NativeText>
        <NativeText style={styles.line}>{itemReasons(t, item)}</NativeText>
      </View>
      <Icon name="chevron-right" size={iconSize.row} color={colors.textSecondary} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  note: { ...typography.secondary, color: colors.textSecondary },
  entry: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    minHeight: 44,
    backgroundColor: colors.white,
    borderRadius: radius.chip,
    padding: spacing.md,
  },
  tile: {
    width: TILE,
    minHeight: TILE,
    borderRadius: radius.input,
    backgroundColor: colors.dangerLight,
    alignItems: "center",
    justifyContent: "center",
  },
  texts: { flex: 1, minWidth: 0, gap: spacing.xxs },
  title: { ...typography.rowTitle, color: colors.text },
  line: { ...typography.captionSmall, color: colors.textSecondary },
});
