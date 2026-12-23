import { useRouter } from "expo-router";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { StateScreen } from "../sistema";
import { ApiFailure, type Trip, WithTrip } from "../viajes";
import type { Booking } from "./api";
import { useBooking } from "./useBookings";

/**
 * Pinta `children` con el viaje y la reserva. Mientras carga o si falla, un estado a pantalla
 * completa; si ya no existe (o es privada de otra persona: la API da 404), lo dice y lleva a la
 * Cartera.
 */
export function WithBooking({
  tripId,
  bookingId,
  refreshable = false,
  children,
}: {
  tripId: string;
  bookingId: string;
  refreshable?: boolean;
  children: (trip: Trip, booking: Booking) => ReactNode;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  // Se leen aquí, no dentro de `children`: si la reserva llega antes que el viaje, react-query
  // solo vuelve a pintar por lo que se leyó al pintar este componente.
  const { data, error, isError, refetch } = useBooking(tripId, bookingId);
  return (
    <WithTrip tripId={tripId} refreshable={refreshable} alsoRefresh={[refetch]}>
      {(trip) => {
        const status = error instanceof ApiFailure ? error.status : 500;
        // Sin red se sigue enseñando la que ya estaba cargada; si ya no existe, nunca.
        if (isError && status === 404) {
          return (
            <StateScreen
              kind="error"
              message={t("cartera.detail.notFound")}
              primary={{
                label: t("cartera.detail.toWallet"),
                onPress: () => {
                  router.dismissTo(`/viajes/${tripId}/cartera`);
                },
              }}
            />
          );
        }
        if (data !== undefined) return children(trip, data);
        if (isError) {
          return (
            <StateScreen
              kind={status === 0 ? "offline" : "error"}
              message={status === 0 ? undefined : t("cartera.detail.error")}
              primary={{
                label: t("state.retry"),
                onPress: () => {
                  void refetch();
                },
              }}
            />
          );
        }
        return <StateScreen kind="loading" />;
      }}
    </WithTrip>
  );
}
