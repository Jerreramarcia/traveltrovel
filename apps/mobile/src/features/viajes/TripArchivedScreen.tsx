import { useRouter } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { StateScreen } from "../sistema";
import { WithTrip } from "./ui";
import { useReopenTrip } from "./useTrips";

/** «Viaje archivado», con «Deshacer» para reabrirlo. */
export function TripArchivedScreen({ tripId }: { tripId: string }) {
  const { t } = useTranslation();
  const router = useRouter();
  const reopen = useReopenTrip(tripId);
  const [error, setError] = useState<string | null>(null);
  return (
    <WithTrip tripId={tripId}>
      {(trip) => (
        <StateScreen
          kind="success"
          title={t("viajes.archived.title")}
          message={error ?? t("viajes.archived.body", { name: trip.name })}
          primary={{
            label: t("viajes.archived.toTrips"),
            onPress: () => {
              router.replace("/mis-viajes");
            },
          }}
          secondary={{
            label: t("viajes.archived.undo"),
            onPress: () => {
              setError(null);
              void reopen().then((result) => {
                if (result.ok) router.replace(`/viajes/${tripId}/ficha`);
                else setError(t("viajes.archived.undoError"));
              });
            },
          }}
        />
      )}
    </WithTrip>
  );
}
