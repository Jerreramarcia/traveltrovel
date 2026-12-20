import { Button, Text } from "@app/ui";
import { useRouter } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { FieldError } from "../identidad";
import { TripFrame, WithTrip } from "./ui";
import { useArchiveTrip } from "./useTrips";

/** Confirmar el archivado: sale de la lista, no se borra nada. */
export function ArchiveTripScreen({ tripId }: { tripId: string }) {
  const { t } = useTranslation();
  const router = useRouter();
  const archive = useArchiveTrip(tripId);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setBusy(true);
    setError(null);
    const result = await archive();
    if (result.ok) {
      router.replace(`/viajes/${tripId}/archivado`);
      return;
    }
    setError(t("viajes.archive.error"));
    setBusy(false);
  }

  return (
    <WithTrip tripId={tripId}>
      {(trip) => (
        <TripFrame
          title={t("viajes.archive.question", { name: trip.name })}
          subtitle={t("viajes.archive.lead")}
          exitLabel={t("viajes.archive.cancel")}
          onExit={() => {
            router.back();
          }}
        >
          <Text>• {t("viajes.archive.item1")}</Text>
          <Text>• {t("viajes.archive.item2")}</Text>
          <Text>• {t("viajes.archive.item3")}</Text>
          {error !== null ? <FieldError message={error} /> : null}
          <Button
            label={t("viajes.archive.submit")}
            disabled={busy}
            onPress={() => {
              void submit();
            }}
          />
        </TripFrame>
      )}
    </WithTrip>
  );
}
