import { colors, controlHeight, radius, spacing, typography } from "@app/ui";
import { hashKey, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text as NativeText, View } from "react-native";
import { QueryErrorCard, TextAction } from "../../ui";
import { useIsOnline } from "../sinconexion";
import { isOrganizer, tripQueryKey, type Trip } from "../viajes";
import type { Travelers } from "./api";
import { Avatar, avatarColor, roleLabel, SectionLabel } from "./parts";
import { useTravelers } from "./useGroup";

/**
 * Bloque «Viajeros · N + M pendientes» de la ficha (boceto 44): tú, los miembros con su rol, las
 * personas sin cuenta y las invitaciones personales pendientes. «Invitar» solo para el
 * organizador. «Salir del viaje» es `LeaveTripRow`, que la ficha pone entre sus acciones.
 */
export function TravelersSection({ trip }: { trip: Trip }) {
  const { t } = useTranslation();
  const query = useTravelers(trip.id);
  useReloadWithTrip(trip.id, query.refetch);
  const base = `/viajes/${trip.id}`;

  return (
    <View style={styles.section}>
      {query.data !== undefined ? (
        <TravelersList travelers={query.data} canInvite={isOrganizer(trip)} base={base} />
      ) : query.isError ? (
        <QueryErrorCard
          message={t("grupo.section.error")}
          onRetry={() => {
            void query.refetch();
          }}
        />
      ) : null}
    </View>
  );
}

function TravelersList({
  travelers,
  canInvite,
  base,
}: {
  travelers: Travelers;
  canInvite: boolean;
  base: string;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  // Invitar necesita red.
  const online = useIsOnline();
  return (
    <>
      <View style={styles.header}>
        <SectionLabel
          text={t("grupo.section.header", {
            members: travelers.members.length,
            count: travelers.pending.length,
          })}
        />
        {canInvite ? (
          <TextAction
            size="small"
            label={t("grupo.section.invite")}
            disabled={!online}
            {...(online ? {} : { hint: t("sinconexion.needsNetwork") })}
            onPress={() => {
              router.push(`${base}/viajeros`);
            }}
          />
        ) : null}
      </View>
      <View style={styles.card}>
        {travelers.members.map((member) => (
          <PersonRow
            key={member.participantId}
            name={member.isMe ? t("grupo.section.you") : member.name}
            initialOf={member.name}
            detail={roleLabel(t, member.role)}
            color={avatarColor({ id: member.participantId, isMe: member.isMe, role: member.role })}
          />
        ))}
        {travelers.pending.map((invitation) => {
          const name = invitation.inviteeName ?? t("grupo.section.unnamed");
          return (
            <PersonRow
              key={invitation.invitationId}
              name={name}
              initialOf={name}
              detail={t("grupo.roles.pending")}
              color={avatarColor({ id: invitation.invitationId, role: "pending" })}
            />
          );
        })}
      </View>
    </>
  );
}

function PersonRow({
  name,
  initialOf,
  detail,
  color,
}: {
  name: string;
  initialOf: string;
  detail: string;
  color: string;
}) {
  return (
    <View style={styles.row}>
      <Avatar name={initialOf} color={color} />
      <NativeText numberOfLines={1} style={styles.name}>
        {name}
      </NativeText>
      <NativeText style={styles.detail}>{detail}</NativeText>
    </View>
  );
}

/**
 * Cuando la ficha recarga el viaje (deslizar o volver a la pantalla), los viajeros se piden
 * también: la ficha no conoce esta consulta, pero sí se ve que su viaje se está pidiendo.
 */
function useReloadWithTrip(
  tripId: string,
  refetch: (options: { cancelRefetch: boolean }) => Promise<unknown>,
) {
  const queryClient = useQueryClient();
  useEffect(() => {
    const tripHash = hashKey(tripQueryKey(tripId));
    // Cada vez que la consulta del viaje empieza a pedirse, se piden también los viajeros.
    return queryClient.getQueryCache().subscribe((event) => {
      if (
        event.type === "updated" &&
        event.action.type === "fetch" &&
        event.query.queryHash === tripHash
      ) {
        void refetch({ cancelRefetch: false });
      }
    });
  }, [queryClient, tripId, refetch]);
}

const styles = StyleSheet.create({
  section: { gap: spacing.md },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md,
    marginBottom: -spacing.xs2,
  },
  card: { backgroundColor: colors.white, borderRadius: radius.sm, padding: spacing.sm },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm2,
    minHeight: controlHeight.min,
  },
  name: { ...typography.label, flex: 1, minWidth: 0, color: colors.text },
  detail: { ...typography.captionSmall, color: colors.textSecondary },
});
