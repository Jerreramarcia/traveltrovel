import { Button } from "@app/ui";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { AuthScreen } from "../../ui";

/**
 * «Has salido de …» (boceto 77). El nombre del viaje y el del nuevo organizador llegan por
 * parámetro: ya no ves el viaje. Volver y «Ir a Mis viajes» llevan a Mis viajes, nunca al viaje.
 */
export function LeftTripScreen({ trip, organizer }: { trip: string; organizer: string }) {
  const { t } = useTranslation();
  const router = useRouter();
  const toTrips = () => {
    router.dismissTo("/mis-viajes");
  };
  return (
    <AuthScreen
      label={t("settings.done")}
      onBack={toTrips}
      badge="log-out"
      title={t("grupo.left.title", { trip })}
      subtitle={organizer === "" ? t("grupo.left.body") : t("grupo.left.organizer", { organizer })}
      footer={<Button label={t("grupo.left.toTrips")} onPress={toTrips} />}
    />
  );
}
