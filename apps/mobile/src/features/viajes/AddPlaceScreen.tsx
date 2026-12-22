import { spacing } from "@app/ui";
import { useRouter } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import type { Place, Trip } from "./api";
import { DestinationPicker } from "./DestinationPicker";
import { StopForm } from "./StopForm";
import { ChipAction, TripScreen, WithTrip } from "./ui";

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
    // Como en el boceto, el título es la fila superior (única cabecera) y el campo de búsqueda abre
    // la pantalla: sin título grande ni subtítulo.
    <TripScreen label={t("viajes.addPlace.title")} gap={spacing.md2}>
      <DestinationPicker
        place
        label={t("viajes.addPlace.search")}
        hint={t("viajes.addPlace.searchHint")}
        value={place}
        onChange={setPlace}
        near={{ lat: trip.destination.lat, lng: trip.destination.lng }}
      />
      {place === undefined ? (
        <View style={styles.chips}>
          <ChipAction
            icon="map"
            label={t("viajes.addPlace.map")}
            hint={t("viajes.addPlace.mapBody")}
            onPress={() => {
              router.push(`${base}/sitio-mapa?dia=${String(initialDay)}`);
            }}
          />
          <ChipAction
            icon="link"
            label={t("viajes.addPlace.link")}
            hint={t("viajes.addPlace.linkBody")}
            onPress={() => {
              router.push(`${base}/sitio-enlace?dia=${String(initialDay)}`);
            }}
          />
        </View>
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
    </TripScreen>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
});
