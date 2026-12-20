import { useRouter } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { Place, Trip } from "./api";
import { DestinationPicker } from "./DestinationPicker";
import { StopForm } from "./StopForm";
import { ActionRow, TripFrame, WithTrip } from "./ui";

/** Añadir un sitio al itinerario: buscarlo, elegirlo en el mapa o pegar un enlace; luego día y hora. */
export function AddPlaceScreen({ tripId, day }: { tripId: string; day: number }) {
  return <WithTrip tripId={tripId}>{(trip) => <AddPlace trip={trip} day={day} />}</WithTrip>;
}

function AddPlace({ trip, day }: { trip: Trip; day: number }) {
  const { t } = useTranslation();
  const router = useRouter();
  const [place, setPlace] = useState<Place | undefined>(undefined);
  const base = `/viajes/${trip.id}`;
  const initialDay = Math.min(Math.max(day, 1), trip.dayCount);

  return (
    <TripFrame
      title={t("viajes.addPlace.title")}
      subtitle={t("viajes.addPlace.subtitle")}
      exitLabel={t("viajes.addPlace.back")}
      onExit={() => {
        router.back();
      }}
    >
      <DestinationPicker
        label={t("viajes.addPlace.search")}
        hint={t("viajes.addPlace.searchHint")}
        value={place}
        onChange={setPlace}
        near={{ lat: trip.destination.lat, lng: trip.destination.lng }}
      />
      {place === undefined ? (
        <>
          <ActionRow
            title={t("viajes.addPlace.map")}
            body={t("viajes.addPlace.mapBody")}
            onPress={() => {
              router.push(`${base}/sitio-mapa?dia=${String(initialDay)}`);
            }}
          />
          <ActionRow
            title={t("viajes.addPlace.link")}
            body={t("viajes.addPlace.linkBody")}
            onPress={() => {
              router.push(`${base}/sitio-enlace?dia=${String(initialDay)}`);
            }}
          />
        </>
      ) : (
        <StopForm
          trip={trip}
          place={place}
          initialDay={initialDay}
          onSaved={() => {
            router.dismissTo(`${base}/itinerario`);
          }}
        />
      )}
    </TripFrame>
  );
}
