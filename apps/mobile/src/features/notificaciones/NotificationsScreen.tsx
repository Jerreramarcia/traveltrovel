import { formatMoney } from "@app/shared";
import {
  borderWidth,
  colors,
  Icon,
  iconSize,
  type IconName,
  radius,
  ScreenHeader,
  spacing,
  StateView,
  typography,
} from "@app/ui";
import { type Href, useRouter } from "expo-router";
import type { TFunction } from "i18next";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { FlatList, Pressable, StyleSheet, Text as NativeText, View } from "react-native";
import { usePullToRefresh, useRefetchOnFocus } from "../../lib/refresh";
import { useGoBack } from "../../navigation/useGoBack";
import { AppRefreshControl, QueryErrorCard } from "../../ui";
import { StateScreen } from "../sistema";
import type { AppNotification, NotificationType } from "./api";
import { timeAgo } from "./timeAgo";
import {
  useMarkAllRead,
  useNotifications,
  useRefetchNotificationsFromStart,
} from "./useNotifications";

/**
 * Avisos del grupo (boceto 39). Sin las pestañas del boceto (Todas / Mis viajes / Mis planes):
 * con solo avisos de los viajes no separan nada. Lo que se ve se marca como leído, pero los que
 * eran nuevos conservan su punto mientras la pantalla sigue abierta.
 */
export function NotificationsScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const goBack = useGoBack("/descubrir");
  const list = useNotifications();
  const refetchFromStart = useRefetchNotificationsFromStart();
  const refresh = usePullToRefresh([refetchFromStart]);
  // Al volver de un viaje. Sin cancelar una petición que ya esté en marcha.
  useRefetchOnFocus(() => list.refetch({ cancelRefetch: false }));
  // Solo con datos pedidos en esta visita: la caché de una visita anterior no cuenta como vista.
  useMarkSeenAsRead(
    list.data?.pages[0]?.items[0]?.createdAt,
    list.isFetchedAfterMount && list.isSuccess && !list.isFetching,
  );

  const items = list.data?.pages.flatMap((page) => page.items) ?? [];
  const now = new Date();

  const onEndReached = () => {
    if (list.hasNextPage && !list.isFetchingNextPage && !list.isFetchNextPageError) {
      void list.fetchNextPage();
    }
  };

  return (
    <View style={styles.screen}>
      <View style={styles.top}>
        <ScreenHeader
          title={t("notificaciones.label")}
          plainTitle
          backLabel={t("settings.back")}
          onBack={goBack}
        />
      </View>
      <FlatList
        testID="notifications-list"
        data={items}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.content}
        refreshControl={<AppRefreshControl {...refresh} />}
        onEndReached={onEndReached}
        ListHeaderComponent={
          <>
            <NativeText accessibilityRole="header" style={styles.title}>
              {t("notificaciones.title")}
            </NativeText>
            {list.isRefetchError ? (
              <View style={styles.footer}>
                <QueryErrorCard
                  message={t("notificaciones.error")}
                  onRetry={() => {
                    void list.refetch();
                  }}
                />
              </View>
            ) : null}
          </>
        }
        ListEmptyComponent={
          list.data === undefined && list.isError ? (
            <QueryErrorCard
              message={t("notificaciones.error")}
              onRetry={() => {
                void list.refetch();
              }}
            />
          ) : list.data === undefined ? (
            <StateScreen kind="loading" />
          ) : (
            <View style={styles.empty}>
              <StateView
                icon="bell"
                title={t("notificaciones.empty.title")}
                body={t("notificaciones.empty.body")}
              />
            </View>
          )
        }
        ListFooterComponent={
          list.isFetchNextPageError ? (
            <View style={styles.footer}>
              <QueryErrorCard
                message={t("notificaciones.moreError")}
                onRetry={() => {
                  void list.fetchNextPage();
                }}
              />
            </View>
          ) : undefined
        }
        renderItem={({ item }) => {
          const target = targetOf(item);
          return (
            <NotificationRow
              notification={item}
              text={notificationText(t, item)}
              time={timeAgo(t, item.createdAt, now)}
              unreadLabel={t("notificaciones.unread")}
              onOpen={
                target === null
                  ? undefined
                  : () => {
                      router.push(target);
                    }
              }
            />
          );
        }}
      />
    </View>
  );
}

/**
 * Marca como leído lo que se ha visto: tras cada carga terminada (`fresh`), hasta el aviso más
 * nuevo (`newest`), si es más nuevo que lo ya marcado. Una recarga que trae avisos nuevos los
 * marca también; los que lleguen después siguen sin leer.
 */
function useMarkSeenAsRead(newest: string | undefined, fresh: boolean) {
  const markAllRead = useMarkAllRead();
  const marked = useRef(Number.NEGATIVE_INFINITY);
  useEffect(() => {
    if (!fresh || newest === undefined) return;
    const time = Date.parse(newest);
    if (time <= marked.current) return;
    marked.current = time;
    // Si falla se ignora a propósito: la campana sigue con su punto y la próxima visita lo reintenta.
    void markAllRead(newest);
  }, [fresh, newest, markAllRead]);
}

/**
 * Viaje al que lleva el aviso: ninguno si se eliminó. Si ya no eres miembro, la pantalla del viaje
 * recibe un 404 y lo dice («no existe»), sin romperse.
 */
function targetTrip(notification: AppNotification): string | null {
  return notification.type === "trip_deleted" ? null : notification.tripId;
}

/** Pantalla del viaje a la que lleva cada tipo: Gastos, Saldos o Viajeros; el resto, el viaje. */
function targetScreen(notification: AppNotification): string {
  switch (notification.type) {
    case "expense_added":
      return "/gastos";
    case "payment_reminder":
      return "/saldos";
    case "guest_claimed":
      return "/viajeros";
    default:
      return "";
  }
}

/** A dónde lleva el aviso, o a ningún sitio. Los de la revisión no traen el plan: a «Mis planes». */
function targetOf(notification: AppNotification): Href | null {
  if (notification.type === "plan_approved" || notification.type === "plan_rejected") {
    return "/mis-planes";
  }
  const tripId = targetTrip(notification);
  return tripId === null ? null : (`/viajes/${tripId}${targetScreen(notification)}` as Href);
}

/** Texto del aviso según su tipo; sin persona conocida, «Alguien». */
export function notificationText(t: TFunction, notification: AppNotification): string {
  const values = {
    actor: notification.actorName ?? t("notificaciones.someone"),
    trip: notification.tripName,
  };
  if (notification.type === "role_changed") {
    return notification.role === null
      ? t("notificaciones.roleChanged", values)
      : t("notificaciones.items.role_changed", {
          ...values,
          role: t(`notificaciones.roles.${notification.role}`),
        });
  }
  const { detail } = notification;
  if (notification.type === "expense_added") {
    if ((detail?.count ?? 1) > 1) {
      return t("notificaciones.expenseMany", { ...values, count: detail?.count });
    }
    return detail?.text != null && detail.amount !== null
      ? t("notificaciones.expenseOne", {
          ...values,
          text: detail.text,
          amount: formatMoney(detail.amount),
        })
      : t("notificaciones.expenseOneBare", values);
  }
  if (notification.type === "payment_reminder" && detail?.amount != null) {
    const amount = formatMoney(detail.amount);
    // Quien lo manda es quien cobra, o lo manda otra persona del grupo en su nombre.
    return detail.subjectName === null || detail.subjectName === notification.actorName
      ? t("notificaciones.reminderCreditor", { ...values, amount })
      : t("notificaciones.reminderOther", { ...values, amount, creditor: detail.subjectName });
  }
  if (notification.type === "guest_claimed" && detail?.subjectName != null) {
    return t("notificaciones.guestClaimed", { ...values, guest: detail.subjectName });
  }
  return t(`notificaciones.items.${notification.type}`, values);
}

type Tone = "accent" | "danger" | "neutral";

// Icono y color de cada tipo, con las teselas del boceto (verde, rojo y gris).
const LOOK: Record<NotificationType, { icon: IconName; tone: Tone }> = {
  member_joined: { icon: "user-plus", tone: "accent" },
  member_left: { icon: "user", tone: "neutral" },
  organizer_changed: { icon: "star", tone: "accent" },
  role_changed: { icon: "users", tone: "accent" },
  plan_changed: { icon: "pencil", tone: "accent" },
  trip_deleted: { icon: "trash", tone: "danger" },
  invitation_declined: { icon: "user", tone: "danger" },
  expense_added: { icon: "wallet", tone: "accent" },
  payment_reminder: { icon: "euro", tone: "accent" },
  guest_claimed: { icon: "user-plus", tone: "accent" },
  plan_approved: { icon: "star", tone: "accent" },
  plan_rejected: { icon: "pencil", tone: "danger" },
  // Tipos de la 6b: la tarea 12 les da su texto completo y su destino.
  review_created: { icon: "star", tone: "accent" },
  badge_granted: { icon: "shield", tone: "accent" },
  badge_denied: { icon: "shield", tone: "neutral" },
  content_moderated: { icon: "alert-triangle", tone: "danger" },
  report_resolved: { icon: "check", tone: "neutral" },
  stop_notice: { icon: "map-pin", tone: "accent" },
  review_prompt: { icon: "star", tone: "accent" },
  media_removed_account_deleted: { icon: "image", tone: "neutral" },
};

const TONES: Record<Tone, { background: string; icon: string }> = {
  accent: { background: colors.accentLight, icon: colors.accent },
  danger: { background: colors.dangerLight, icon: colors.danger },
  neutral: { background: colors.neutralLight, icon: colors.textSecondary },
};

function NotificationRow({
  notification,
  text,
  time,
  unreadLabel,
  onOpen,
}: {
  notification: AppNotification;
  text: string;
  time: string;
  unreadLabel: string;
  onOpen: (() => void) | undefined;
}) {
  const look = LOOK[notification.type];
  const tone = TONES[look.tone];
  const unread = !notification.read;
  const content = (
    <>
      <View style={[styles.tile, { backgroundColor: tone.background }]}>
        <Icon name={look.icon} size={iconSize.back} color={tone.icon} />
      </View>
      <NativeText style={[styles.text, unread ? styles.textUnread : styles.textRead]}>
        {text}
      </NativeText>
      <View style={styles.meta}>
        <NativeText style={styles.time}>{time}</NativeText>
        {unread ? <View testID="unread-dot" style={styles.dot} /> : null}
      </View>
    </>
  );
  const label = [text, time, ...(unread ? [unreadLabel] : [])].join(", ");
  return onOpen === undefined ? (
    <View accessible accessibilityLabel={label} style={styles.row}>
      {content}
    </View>
  ) : (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onOpen}
      style={styles.row}
    >
      {content}
    </Pressable>
  );
}

// Tesela del icono (40, radio 12) y punto de «sin leer» (8) del boceto.
const TILE = 40;
const DOT = 8;

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  top: { paddingHorizontal: spacing.lg3, paddingTop: spacing.lg3 },
  content: { flexGrow: 1, paddingHorizontal: spacing.lg3, paddingBottom: spacing.xl },
  title: { ...typography.largeTitle, color: colors.text, marginBottom: spacing.xs },
  row: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.md,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.xs,
    borderBottomColor: colors.border,
    borderBottomWidth: borderWidth.thin,
  },
  tile: {
    width: TILE,
    minHeight: TILE,
    borderRadius: radius.input,
    alignItems: "center",
    justifyContent: "center",
  },
  text: { flex: 1, color: colors.text },
  // Sin leer en seminegrita (600) y leído en medio (500), como en el boceto.
  textUnread: typography.label,
  textRead: typography.bodyMedium,
  meta: { alignItems: "flex-end", gap: spacing.xs2 },
  time: { ...typography.footnote, color: colors.textSecondary },
  dot: { width: DOT, height: DOT, borderRadius: DOT / 2, backgroundColor: colors.danger },
  empty: { flex: 1 },
  footer: { paddingTop: spacing.md },
});
