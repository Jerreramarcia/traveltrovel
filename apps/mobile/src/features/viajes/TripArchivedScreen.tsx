import { Button } from "@app/ui";
import { useRouter } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { TripScreen, WithTrip } from "./ui";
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
        <TripScreen
          back={false}
          badge="bookmark"
          label={t("settings.done")}
          title={t("viajes.archived.title")}
          subtitle={error ?? t("viajes.archived.body", { name: trip.name })}
          footer={
            <>
              <Button
                label={t("viajes.archived.toTrips")}
                onPress={() => {
                  router.dismissTo("/mis-viajes");
                }}
              />
              <Button
                label={t("viajes.archived.undo")}
                variant="secondary"
                onPress={() => {
                  setError(null);
                  void reopen().then((result) => {
                    if (result.ok) router.dismissTo(`/viajes/${tripId}/ficha`);
                    else setError(t("viajes.archived.undoError"));
                  });
                }}
              />
            </>
          }
        />
      )}
    </WithTrip>
  );
}
