import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { TripDetailRow } from "../viajes";

/** Fila «Salir del viaje» de la ficha (boceto 44): lleva a la pantalla de salir. Para todos los roles. */
export function LeaveTripRow({ tripId }: { tripId: string }) {
  const { t } = useTranslation();
  const router = useRouter();
  return (
    <TripDetailRow
      icon="log-out"
      title={t("grupo.section.leave")}
      body={t("grupo.section.leaveBody")}
      onPress={() => {
        router.push(`/viajes/${tripId}/salir`);
      }}
    />
  );
}
