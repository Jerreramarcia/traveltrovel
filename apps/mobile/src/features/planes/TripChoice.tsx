import { borderWidth, colors, opacity, radius, spacing, typography } from "@app/ui";
import { type QueryClient, useQueryClient } from "@tanstack/react-query";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { Pressable, StyleSheet, Text as NativeText, View } from "react-native";
import { formatDateRange, tripsQueryKey, useTrips } from "../viajes";
import type { ApiResult } from "../../lib/apiResult";

// Piezas compartidas de «Añadir a un viaje» y «Añadir a mi día».

const RADIO = 22;
const RADIO_DOT = 12;
// Fila de viaje del boceto AdaptarPlanGratis.
const ROW = 48;

/** Los viajes de la persona por id: las fechas que las opciones del plan no traen. */
export function useTripDates() {
  const { data } = useTrips();
  return (tripId: string) => {
    const trip = data?.find((candidate) => candidate.id === tripId);
    if (trip === undefined) return null;
    return {
      startDate: trip.startDate,
      range: formatDateRange(trip.startDate, trip.endDate),
    };
  };
}

/** «Lisboa, 14–17 feb 2027», o solo el nombre si aún no se saben las fechas. */
export const tripTitle = (name: string, dates: { range: string } | null) =>
  dates === null ? name : `${name}, ${dates.range}`;

/** Fila de radio de un viaje: nombre y fechas y, debajo, por qué no sirve o qué hará. */
export function TripOption({
  title,
  body,
  checked,
  disabled = false,
  onPress,
}: {
  title: string;
  body: string;
  checked: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={body === "" ? title : `${title}, ${body}`}
      accessibilityState={{ checked, selected: checked, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[styles.row, disabled && styles.rowDisabled]}
    >
      <View style={[styles.radio, checked && styles.radioChecked]}>
        {checked ? <View style={styles.dot} /> : null}
      </View>
      <View style={styles.texts}>
        <NativeText style={styles.title}>{title}</NativeText>
        {body === "" ? null : <NativeText style={styles.body}>{body}</NativeText>}
      </View>
    </Pressable>
  );
}

/** El viaje o el plan ya no están, o dejaron de poder cambiarse: hay que volver a preguntar. */
export const isGone = (status: number) => status === 403 || status === 404;

/**
 * Envía a un viaje y, si va bien, da por viejos los viajes guardados (el itinerario cambia) y va al
 * plan del viaje (o hace `arrive`, si se da). Mientras envía no deja repetir. Si entretanto la persona salió de la pantalla, no
 * se la lleva a ningún sitio (lo viejo se da por viejo igual).
 */
export function useSendToTrip<T>(
  send: () => Promise<ApiResult<T>>,
  onFail: (failure: { status: number; code?: string }) => void,
  alsoInvalidate?: (queryClient: QueryClient) => void,
  arrive?: () => void,
) {
  const queryClient = useQueryClient();
  const router = useRouter();
  const [sending, setSending] = useState(false);
  const present = useRef(true);
  useFocusEffect(
    useCallback(() => {
      present.current = true;
      return () => {
        present.current = false;
      };
    }, []),
  );
  const run = async (tripIdOf: (data: T) => string) => {
    setSending(true);
    const result = await send();
    if (!result.ok) {
      setSending(false);
      onFail(result);
      return;
    }
    void queryClient.invalidateQueries({ queryKey: tripsQueryKey });
    alsoInvalidate?.(queryClient);
    // Con otra pantalla encima no se lleva a nadie a ningún sitio, pero el botón vuelve a valer.
    if (!present.current) {
      setSending(false);
      return;
    }
    if (arrive !== undefined) {
      arrive();
      return;
    }
    if (router.canDismiss()) router.dismissAll();
    router.replace(`/viajes/${tripIdOf(result.data)}`);
  };
  return { sending, run };
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    minHeight: ROW,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md2,
    borderRadius: radius.sm,
    borderWidth: borderWidth.mark,
    borderColor: "transparent",
    backgroundColor: colors.white,
  },
  rowDisabled: { opacity: opacity.disabled },
  radio: {
    width: RADIO,
    height: RADIO,
    borderRadius: RADIO / 2,
    borderWidth: borderWidth.mark,
    borderColor: colors.textSecondary,
    alignItems: "center",
    justifyContent: "center",
  },
  radioChecked: { borderColor: colors.accent },
  dot: {
    width: RADIO_DOT,
    height: RADIO_DOT,
    borderRadius: RADIO_DOT / 2,
    backgroundColor: colors.accent,
  },
  texts: { flex: 1, minWidth: 0 },
  title: { ...typography.rowTitle, color: colors.text },
  body: { ...typography.captionSmall, color: colors.textSecondary },
});
