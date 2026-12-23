import { Button, InfoList } from "@app/ui";
import { useRouter } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { FieldError } from "../../ui";
import { useGoBack } from "../../navigation/useGoBack";
import { TripScreen, WithTrip } from "./ui";
import { useArchiveTrip } from "./useTrips";

/** Confirmar el archivado: sale de la lista, no se borra nada. */
export function ArchiveTripScreen({ tripId }: { tripId: string }) {
  const { t } = useTranslation();
  const router = useRouter();
  const goBack = useGoBack(`/viajes/${tripId}/ficha`);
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
        <TripScreen
          label={t("viajes.archive.title")}
          title={t("viajes.archive.question", { name: trip.name })}
          subtitle={t("viajes.archive.lead")}
          footer={
            <>
              <Button
                label={t("viajes.archive.submit")}
                testID="archive-submit"
                disabled={busy}
                onPress={() => {
                  void submit();
                }}
              />
              <Button
                label={t("viajes.archive.cancel")}
                variant="secondary"
                onPress={() => {
                  goBack();
                }}
              />
            </>
          }
        >
          <InfoList
            items={[
              { icon: "bookmark", text: t("viajes.archive.item1") },
              { icon: "list", text: t("viajes.archive.item2") },
              { icon: "clock", text: t("viajes.archive.item3") },
            ]}
          />
          {error !== null ? <FieldError message={error} /> : null}
        </TripScreen>
      )}
    </WithTrip>
  );
}
