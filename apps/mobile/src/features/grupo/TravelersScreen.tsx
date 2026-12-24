import {
  borderWidth,
  Button,
  CircleIconButton,
  colors,
  controlHeight,
  hitSlopTo44,
  Icon,
  iconSize,
  radius,
  spacing,
  typography,
  opacity,
} from "@app/ui";
import { useRouter } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text as NativeText, View } from "react-native";
import { setStringAsync } from "../../lib/clipboard";
import { usePullToRefresh, useRefetchOnFocus } from "../../lib/refresh";
import { useGoBack } from "../../navigation/useGoBack";
import { AppRefreshControl, AuthScreen, FieldError, QueryErrorCard, TextAction } from "../../ui";
import { formatDateRange, isOrganizer, WithTrip, type Trip } from "../viajes";
import type { InvitableRole, Invitation, Traveler, Travelers } from "./api";
import { Avatar, avatarColor, isInvitableRole, RoleChips, roleLabel, SectionLabel } from "./parts";
import { shareInvitation } from "./share";
import {
  useCancelInvitation,
  useChangeRole,
  useInvitations,
  useRegenerateLink,
  useRemoveGuest,
  useTravelers,
  useUndoClaim,
  useUpsertLink,
} from "./useGroup";

/**
 * Invitar y la lista del viaje (boceto 21): enlace general con su rol, «Invitar a una persona»
 * y la lista «En el viaje», donde el organizador cambia roles, reenvía o cancela invitaciones y
 * quita a personas sin cuenta. Quien no organiza solo ve la lista.
 */
export function TravelersScreen({ tripId }: { tripId: string }) {
  return <WithTrip tripId={tripId}>{(trip) => <TravelersContent trip={trip} />}</WithTrip>;
}

function TravelersContent({ trip }: { trip: Trip }) {
  const { t } = useTranslation();
  const router = useRouter();
  const goBack = useGoBack(`/viajes/${trip.id}/ficha`);
  const organizer = isOrganizer(trip);
  const travelers = useTravelers(trip.id);
  const invitations = useInvitations(trip.id, { enabled: organizer });
  const refresh = usePullToRefresh(
    organizer ? [travelers.refetch, invitations.refetch] : [travelers.refetch],
  );
  // Al volver de invitar a una persona o de añadir a alguien sin cuenta. Sin cancelar: si la
  // pantalla hija ya invalidó la consulta y se está pidiendo, no se repite.
  useRefetchOnFocus(() => {
    void travelers.refetch({ cancelRefetch: false });
    if (organizer) void invitations.refetch({ cancelRefetch: false });
  });
  const base = `/viajes/${trip.id}`;

  return (
    <AuthScreen
      label={t("grupo.travelers.label", {
        trip: trip.name,
        dates: formatDateRange(trip.startDate, trip.endDate),
      })}
      onBack={goBack}
      title={t("grupo.travelers.title")}
      titleSize="largeTitle"
      subtitle={t("grupo.travelers.subtitle")}
      gap={spacing.md2}
      refreshControl={<AppRefreshControl {...refresh} />}
    >
      {organizer && invitations.isError && invitations.data === undefined ? (
        <QueryErrorCard
          message={t("grupo.travelers.invitationsError")}
          onRetry={() => {
            void invitations.refetch();
          }}
        />
      ) : null}
      {organizer && invitations.data !== undefined ? (
        <>
          <LinkCard tripId={trip.id} link={invitations.data.link} />
          <View style={styles.block}>
            <NativeText style={styles.label}>{t("grupo.travelers.personTitle")}</NativeText>
            <InvitePersonRow
              onPress={() => {
                router.push(`${base}/invitar-persona`);
              }}
            />
          </View>
        </>
      ) : null}
      {travelers.data !== undefined ? (
        <MemberList
          trip={trip}
          travelers={travelers.data}
          pendingLinks={invitations.data?.pending ?? []}
          organizer={organizer}
          onAddGuest={() => {
            router.push(`${base}/sin-cuenta`);
          }}
        />
      ) : travelers.isError ? (
        <QueryErrorCard
          message={t("grupo.section.error")}
          onRetry={() => {
            void travelers.refetch();
          }}
        />
      ) : null}
    </AuthScreen>
  );
}

/** Tarjeta del enlace general: la URL, «Copiar», «Compartir», el rol y «Generar uno nuevo». */
function LinkCard({ tripId, link }: { tripId: string; link: Invitation | null }) {
  const { t } = useTranslation();
  const upsert = useUpsertLink(tripId);
  const regenerate = useRegenerateLink(tripId);
  const [chosenRole, setChosenRole] = useState<InvitableRole>("traveler");
  const [copied, setCopied] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState(false);
  const [pending, setPending] = useState(false);
  const role = link?.role ?? chosenRole;

  // Mientras una llamada del enlace está en marcha, sus botones no responden.
  const run = async (call: () => Promise<{ ok: boolean }>) => {
    setError(false);
    setPending(true);
    const result = await call();
    setPending(false);
    if (!result.ok) setError(true);
  };

  return (
    <>
      <View style={styles.linkCard}>
        <NativeText style={styles.label}>{t("grupo.travelers.linkTitle")}</NativeText>
        <View style={styles.linkRow}>
          <View style={styles.urlBox}>
            <NativeText numberOfLines={1} style={link === null ? styles.urlEmpty : styles.url}>
              {link === null ? t("grupo.travelers.noLink") : displayUrl(link.url)}
            </NativeText>
          </View>
          {link === null ? (
            <Pill
              label={t("grupo.travelers.createLink")}
              filled
              disabled={pending}
              onPress={() => {
                void run(async () => await upsert(role));
              }}
            />
          ) : (
            <>
              <Pill
                icon="copy"
                label={copied ? t("grupo.travelers.copied") : t("grupo.travelers.copy")}
                onPress={() => {
                  void setStringAsync(link.url).then((done) => {
                    setCopied(done);
                  });
                }}
              />
              <Pill
                icon="share"
                accessibilityLabel={t("grupo.travelers.share")}
                filled
                onPress={() => {
                  void shareInvitation(link.url);
                }}
              />
            </>
          )}
        </View>
        {link === null ? null : confirming ? (
          <View style={styles.confirm}>
            <NativeText style={styles.confirmText}>
              {t("grupo.travelers.regenerateQuestion")}
            </NativeText>
            <Button
              size="compact"
              label={t("grupo.travelers.regenerateConfirm")}
              disabled={pending}
              onPress={() => {
                setConfirming(false);
                setCopied(false);
                void run(regenerate);
              }}
            />
            <TextAction
              size="small"
              tone="muted"
              block
              label={t("grupo.travelers.regenerateCancel")}
              onPress={() => {
                setConfirming(false);
              }}
            />
          </View>
        ) : (
          <View style={styles.regenerate}>
            <TextAction
              size="small"
              tone="muted"
              label={t("grupo.travelers.regenerate")}
              onPress={() => {
                setConfirming(true);
              }}
            />
          </View>
        )}
      </View>
      <View style={styles.block}>
        <NativeText style={styles.label}>{t("grupo.roleTitle")}</NativeText>
        <RoleChips
          t={t}
          selected={role}
          disabled={pending}
          onSelect={(next) => {
            if (link === null) setChosenRole(next);
            else if (next !== link.role) void run(async () => await upsert(next));
          }}
        />
        <NativeText style={styles.help}>{t(`grupo.roleHelp.${role}`)}</NativeText>
        {error ? <FieldError message={t("grupo.travelers.linkError")} /> : null}
      </View>
    </>
  );
}

/** La URL sin el esquema, como en el boceto («traveltrovel.app/i/k7x2»). */
function displayUrl(url: string): string {
  return url.replace(/^[a-z]+:\/\//i, "");
}

/** Acción en píldora de 40 (zona táctil de 44): con borde o rellena de oscuro. */
function Pill({
  label,
  accessibilityLabel,
  icon,
  filled = false,
  disabled = false,
  onPress,
}: {
  label?: string;
  accessibilityLabel?: string;
  icon?: "copy" | "share";
  filled?: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  const slop = hitSlopTo44(controlHeight.compact);
  const color = filled ? colors.white : colors.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      hitSlop={{ top: slop, bottom: slop }}
      onPress={onPress}
      style={[
        styles.pill,
        filled ? styles.pillFilled : styles.pillOutline,
        disabled && styles.disabled,
      ]}
    >
      {icon !== undefined ? <Icon name={icon} size={iconSize.action} color={color} /> : null}
      {label !== undefined ? (
        <NativeText style={[styles.pillLabel, { color }]}>{label}</NativeText>
      ) : null}
    </Pressable>
  );
}

/** Fila con aspecto de campo y el botón rojo «Invitar»: abre «Invitar a una persona». */
function InvitePersonRow({ onPress }: { onPress: () => void }) {
  const { t } = useTranslation();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t("grupo.travelers.personTitle")}
      onPress={onPress}
      style={styles.personRow}
    >
      <View style={styles.personField}>
        <Icon name="user-plus" size={iconSize.row} color={colors.textSecondary} />
        <NativeText numberOfLines={1} style={styles.personHint}>
          {t("grupo.travelers.personHint")}
        </NativeText>
      </View>
      <View style={styles.personAction}>
        <NativeText style={styles.personActionLabel}>
          {t("grupo.travelers.personAction")}
        </NativeText>
      </View>
    </Pressable>
  );
}

/** Lista «En el viaje · N + M pendientes». */
function MemberList({
  trip,
  travelers,
  pendingLinks,
  organizer,
  onAddGuest,
}: {
  trip: Trip;
  travelers: Travelers;
  pendingLinks: Invitation[];
  organizer: boolean;
  onAddGuest: () => void;
}) {
  const { t } = useTranslation();
  const cancel = useCancelInvitation(trip.id);
  const remove = useRemoveGuest(trip.id);
  const [error, setError] = useState(false);
  const run = async (call: () => Promise<{ ok: boolean }>) => {
    setError(false);
    const result = await call();
    if (!result.ok) setError(true);
  };
  // Como el boceto 21: los miembros con cuenta, las invitaciones pendientes y al final las
  // personas sin cuenta.
  const accountMembers = travelers.members.filter((m) => m.role !== "guest");
  const guests = travelers.members.filter((m) => m.role === "guest");

  return (
    <View style={styles.list}>
      <SectionLabel
        text={t("grupo.travelers.listHeader", {
          members: travelers.members.length,
          count: travelers.pending.length,
        })}
      />
      {accountMembers.map((member) => (
        <MemberCard
          key={member.participantId}
          trip={trip}
          member={member}
          organizer={organizer}
          onError={() => {
            setError(true);
          }}
          onRemove={() => {
            void run(async () => await remove(member.participantId));
          }}
        />
      ))}
      {travelers.pending.map((pending) => {
        const name = pending.inviteeName ?? t("grupo.section.unnamed");
        const url = pendingLinks.find((link) => link.id === pending.invitationId)?.url;
        return (
          <View key={pending.invitationId} style={styles.memberCard}>
            <Avatar
              size="large"
              name={name}
              color={avatarColor({ id: pending.invitationId, role: "pending" })}
            />
            <View style={styles.memberTexts}>
              <NativeText style={styles.memberName}>{name}</NativeText>
              <NativeText style={styles.memberDetail}>
                {t("grupo.travelers.pendingBody")}
              </NativeText>
            </View>
            {organizer && url !== undefined ? (
              <View style={styles.memberActions}>
                <Pill
                  label={t("grupo.travelers.resend")}
                  accessibilityLabel={t("grupo.travelers.resendLabel", { name })}
                  onPress={() => {
                    void shareInvitation(url);
                  }}
                />
                <CircleIconButton
                  icon="trash"
                  size={controlHeight.compact}
                  glyphSize={iconSize.text}
                  accessibilityLabel={t("grupo.travelers.cancelLabel", { name })}
                  onPress={() => {
                    void run(async () => await cancel(pending.invitationId));
                  }}
                />
              </View>
            ) : null}
          </View>
        );
      })}
      {guests.map((member) => (
        <MemberCard
          key={member.participantId}
          trip={trip}
          member={member}
          organizer={organizer}
          onError={() => {
            setError(true);
          }}
          onRemove={() => {
            void run(async () => await remove(member.participantId));
          }}
        />
      ))}
      {error ? <FieldError message={t("grupo.travelers.actionError")} /> : null}
      {organizer ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("grupo.travelers.addGuest")}
          onPress={onAddGuest}
          style={styles.addGuest}
        >
          <Icon name="plus" size={iconSize.text} color={colors.textBody} />
          <NativeText style={styles.addGuestLabel}>{t("grupo.travelers.addGuest")}</NativeText>
        </Pressable>
      ) : null}
    </View>
  );
}

/** Tarjeta de un miembro: el organizador cambia el rol de los demás con cuenta. */
function MemberCard({
  trip,
  member,
  organizer,
  onError,
  onRemove,
}: {
  trip: Trip;
  member: Traveler;
  organizer: boolean;
  onError: () => void;
  onRemove: () => void;
}) {
  const { t } = useTranslation();
  const changeRole = useChangeRole(trip.id);
  const undoClaim = useUndoClaim(trip.id);
  const [editing, setEditing] = useState(false);
  const [undoing, setUndoing] = useState<"idle" | "confirming" | "working">("idle");
  const [changing, setChanging] = useState(false);
  const guest = member.role === "guest";
  const role = member.role;
  const editableRole = organizer && isInvitableRole(role);
  const title = member.isMe
    ? t("grupo.travelers.you", { name: member.name })
    : guest
      ? t("grupo.travelers.guestName", { name: member.name })
      : member.name;
  const detail = guest ? (member.contact ?? t("grupo.travelers.guestBody")) : roleLabel(t, role);

  return (
    <View style={styles.memberCardColumn}>
      <View style={styles.memberRow}>
        <Avatar
          size="large"
          name={member.name}
          color={avatarColor({ id: member.participantId, isMe: member.isMe, role })}
        />
        <View style={styles.memberTexts}>
          <NativeText style={styles.memberName}>{title}</NativeText>
          <NativeText style={styles.memberDetail}>{detail}</NativeText>
        </View>
        {editableRole ? (
          <Pill
            label={t("grupo.travelers.changeRole")}
            accessibilityLabel={t("grupo.travelers.changeRoleLabel", { name: member.name })}
            disabled={changing}
            onPress={() => {
              setEditing((open) => !open);
            }}
          />
        ) : null}
        {organizer && guest ? (
          <CircleIconButton
            icon="trash"
            size={controlHeight.compact}
            glyphSize={iconSize.text}
            accessibilityLabel={t("grupo.travelers.removeLabel", { name: member.name })}
            onPress={onRemove}
          />
        ) : null}
      </View>
      {organizer && member.claimedFromName !== null ? (
        <View style={styles.claimed}>
          <View style={styles.claimedRow}>
            <NativeText style={styles.claimedText}>
              {t("grupo.travelers.claimedFrom", { name: member.claimedFromName })}
            </NativeText>
            {undoing === "idle" ? (
              <Pill
                label={t("grupo.travelers.undoClaim")}
                accessibilityLabel={t("grupo.travelers.undoClaimLabel", { name: member.name })}
                onPress={() => {
                  setUndoing("confirming");
                }}
              />
            ) : null}
          </View>
          {undoing !== "idle" ? (
            <View style={styles.confirm}>
              <NativeText style={styles.confirmText}>
                {t("grupo.travelers.undoClaimQuestion", {
                  name: member.name,
                  guest: member.claimedFromName,
                })}
              </NativeText>
              <Button
                size="compact"
                label={t("grupo.travelers.undoClaimConfirm")}
                disabled={undoing === "working"}
                onPress={() => {
                  setUndoing("working");
                  void undoClaim(member.participantId).then((result) => {
                    setUndoing("idle");
                    if (!result.ok) onError();
                  });
                }}
              />
              <TextAction
                size="small"
                tone="muted"
                block
                label={t("grupo.travelers.undoClaimCancel")}
                onPress={() => {
                  setUndoing("idle");
                }}
              />
            </View>
          ) : null}
        </View>
      ) : null}
      {editing && isInvitableRole(role) ? (
        <RoleChips
          t={t}
          selected={role}
          labelFor={(option) =>
            t("grupo.travelers.roleFor", { role: roleLabel(t, option), name: member.name })
          }
          disabled={changing}
          onSelect={(next) => {
            if (next === role) {
              setEditing(false);
              return;
            }
            setChanging(true);
            void changeRole(member.participantId, next).then((result) => {
              setChanging(false);
              setEditing(false);
              if (!result.ok) onError();
            });
          }}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  block: { gap: spacing.xs2 },
  label: { ...typography.labelSmall, color: colors.text },
  help: { ...typography.captionSmall, color: colors.textSecondary },
  linkCard: {
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.sm,
    backgroundColor: colors.white,
  },
  linkRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  urlBox: {
    flex: 1,
    minWidth: 0,
    paddingVertical: spacing.sm2 + 1,
    paddingHorizontal: spacing.md,
    borderRadius: spacing.sm2,
    backgroundColor: colors.background,
  },
  url: { ...typography.bodySmall, color: colors.text },
  urlEmpty: { ...typography.bodySmall, color: colors.textSecondary },
  regenerate: { alignItems: "flex-start" },
  confirm: { gap: spacing.sm },
  confirmText: { ...typography.caption, color: colors.textBody },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.xs2,
    minHeight: controlHeight.compact,
    paddingHorizontal: spacing.md2,
    borderRadius: radius.chip,
  },
  pillOutline: { borderWidth: borderWidth.strong, borderColor: colors.text },
  pillFilled: { backgroundColor: colors.text },
  pillLabel: { ...typography.labelSmall },
  disabled: { opacity: opacity.disabled },
  personRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  personField: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm2,
    minHeight: controlHeight.default,
    paddingHorizontal: spacing.md2,
    borderRadius: radius.input,
    borderWidth: borderWidth.thin,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  personHint: { ...typography.body, flex: 1, color: colors.textSecondary },
  personAction: {
    minHeight: controlHeight.default,
    paddingHorizontal: spacing.lg2,
    borderRadius: radius.pill,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.cta,
  },
  personActionLabel: { ...typography.labelSmall, color: colors.white },
  list: { gap: spacing.sm },
  memberCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    padding: spacing.sm2,
    borderRadius: radius.sm,
    backgroundColor: colors.white,
  },
  memberCardColumn: {
    gap: spacing.sm2,
    padding: spacing.sm2,
    borderRadius: radius.sm,
    backgroundColor: colors.white,
  },
  memberRow: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  claimed: { gap: spacing.sm },
  claimedRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  claimedText: { ...typography.captionSmall, flex: 1, color: colors.textSecondary },
  memberTexts: { flex: 1, minWidth: 0 },
  memberName: { ...typography.bodyStrong, color: colors.text },
  memberDetail: { ...typography.captionSmall, color: colors.textSecondary },
  memberActions: { flexDirection: "row", alignItems: "center", gap: spacing.xs2 },
  addGuest: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    minHeight: controlHeight.default,
    borderRadius: radius.sm,
    borderWidth: borderWidth.strong,
    borderStyle: "dashed",
    borderColor: colors.borderInput,
  },
  addGuestLabel: { ...typography.label, color: colors.textBody },
});
