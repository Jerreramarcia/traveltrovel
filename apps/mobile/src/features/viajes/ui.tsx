import { colors, fonts, radius, spacing } from "@app/ui";
import { useRouter } from "expo-router";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text as NativeText, View } from "react-native";
import { AuthScreen, TextAction } from "../identidad";
import { StateScreen } from "../sistema";
import type { Place, Trip } from "./api";
import { ApiFailure, useTrip } from "./useTrips";

// El tema de @app/ui aún no tiene color de peligro: se define aquí hasta que lo tenga.
export const DANGER = "#D63A1F";

/** Marco de las pantallas de un viaje: título, contenido y un enlace de salida al pie. */
export function TripFrame({
  title,
  subtitle,
  exitLabel,
  onExit,
  children,
}: {
  title: string;
  subtitle?: string;
  exitLabel: string;
  onExit: () => void;
  children: ReactNode;
}) {
  return (
    <AuthScreen title={title} {...(subtitle === undefined ? {} : { subtitle })}>
      {children}
      <TextAction label={exitLabel} onPress={onExit} />
    </AuthScreen>
  );
}

/** Aviso de una consulta fallida: sin red, no existe o fallo del servidor, con «Reintentar». */
export function QueryFailure({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const { t } = useTranslation();
  const router = useRouter();
  const status = error instanceof ApiFailure ? error.status : 500;
  if (status === 404) {
    return (
      <StateScreen
        kind="error"
        title={t("viajes.details.notFoundTitle")}
        message={t("viajes.details.notFoundBody")}
        primary={{
          label: t("viajes.archived.toTrips"),
          onPress: () => {
            router.replace("/mis-viajes");
          },
        }}
      />
    );
  }
  return (
    <StateScreen
      kind={status === 0 ? "offline" : "error"}
      primary={{ label: t("state.retry"), onPress: onRetry }}
    />
  );
}

/** Pinta `children` con el viaje cargado; mientras carga o si falla, un estado a pantalla completa. */
export function WithTrip({
  tripId,
  children,
}: {
  tripId: string;
  children: (trip: Trip) => ReactNode;
}) {
  const query = useTrip(tripId);
  if (query.data !== undefined) return <>{children(query.data)}</>;
  if (query.isError) {
    return (
      <QueryFailure
        error={query.error}
        onRetry={() => {
          void query.refetch();
        }}
      />
    );
  }
  return <StateScreen kind="loading" />;
}

/** Fila pulsable con título, explicación y, opcionalmente, tono de peligro. */
export function ActionRow({
  title,
  body,
  danger = false,
  onPress,
}: {
  title: string;
  body: string;
  danger?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}, ${body}`}
      onPress={onPress}
      style={styles.row}
    >
      <View style={styles.rowText}>
        <NativeText style={[styles.rowTitle, danger && styles.rowDanger]}>{title}</NativeText>
        <NativeText style={styles.rowBody}>{body}</NativeText>
      </View>
      <NativeText style={styles.chevron}>›</NativeText>
    </Pressable>
  );
}

/** Nombre y dirección de un sitio ya elegido. */
export function PlaceCard({ place }: { place: Place }) {
  return (
    <View style={styles.placeCard}>
      <NativeText style={styles.rowTitle}>{place.name}</NativeText>
      {place.address !== null ? (
        <NativeText style={styles.rowBody}>{place.address}</NativeText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  placeCard: {
    gap: 2,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.accent,
    backgroundColor: colors.accentLight,
  },
  row: {
    minHeight: 56,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: "#FFFFFF",
  },
  rowText: { flex: 1, gap: 2 },
  rowTitle: { fontFamily: fonts.body, fontSize: 15, fontWeight: "600", color: colors.text },
  rowDanger: { color: DANGER },
  rowBody: { fontFamily: fonts.body, fontSize: 13, color: colors.textSecondary },
  chevron: { fontSize: 20, color: colors.textSecondary },
});
