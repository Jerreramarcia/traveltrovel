import { Button, colors, fonts, radius, spacing } from "@app/ui";
import * as Location from "expo-location";
import { useRouter } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text as NativeText, View } from "react-native";
import MapView, { type Region } from "react-native-maps";
import { FieldError, TextAction } from "../identidad";
import { reversePlace, type Place, type Trip } from "./api";
import { LocationPanel } from "./LocationPanel";
import { StopForm } from "./StopForm";
import { roundCoordinate } from "./today";
import { PlaceCard, TripFrame, WithTrip } from "./ui";

type Point = { lat: number; lng: number };

/** Añadir un sitio moviendo el mapa hasta poner el pin encima. */
export function MapPickScreen({
  tripId,
  day,
  center,
}: {
  tripId: string;
  day: number;
  /** Punto donde abrir el mapa (p. ej. un enlace ya encontrado); por omisión, el destino del viaje. */
  center?: Point;
}) {
  return (
    <WithTrip tripId={tripId}>
      {(trip) => <MapPick trip={trip} day={day} {...(center === undefined ? {} : { center })} />}
    </WithTrip>
  );
}

const DELTA = 0.02;

function MapPick({ trip, day, center }: { trip: Trip; day: number; center?: Point }) {
  const { t } = useTranslation();
  const router = useRouter();
  // La ubicación de la persona (redondeada a 3 decimales, como en «Hoy») solo centra el mapa: no se
  // guarda, y solo viaja a nuestra API si la persona confirma el pin.
  const [start, setStart] = useState<Point>(
    center ?? { lat: trip.destination.lat, lng: trip.destination.lng },
  );
  const [pin, setPin] = useState<Point>(start);
  const [panel, setPanel] = useState<"none" | "explain" | "denied">("none");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<"rateLimited" | "unavailable" | null>(null);
  const [place, setPlace] = useState<Place | null>(null);
  const initialDay = Math.min(Math.max(day, 1), trip.dayCount);
  const base = `/viajes/${trip.id}`;

  const allowLocation = async () => {
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (!permission.granted) {
        setPanel("denied");
        return;
      }
      const { coords } = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });
      const here = {
        lat: roundCoordinate(coords.latitude),
        lng: roundCoordinate(coords.longitude),
      };
      setStart(here);
      setPin(here);
      setPanel("none");
    } catch {
      setPanel("denied");
    }
  };

  const confirm = async () => {
    setBusy(true);
    setError(null);
    // Las coordenadas del pin solo viajan a nuestra API; no se guardan ni se registran. Si el geocodificador
    // no sabe nada ahí, el servidor devuelve un sitio con las coordenadas como nombre (`source: map`).
    const result = await reversePlace(pin.lat, pin.lng);
    setBusy(false);
    if (result.ok) setPlace(result.data.place);
    else setError(result.status === 429 ? "rateLimited" : "unavailable");
  };

  if (place !== null) {
    return (
      <TripFrame
        title={t("viajes.mapPick.chosen")}
        exitLabel={t("viajes.mapPick.back")}
        onExit={() => {
          router.back();
        }}
      >
        <PlaceCard place={place} />
        <TextAction
          label={t("viajes.mapPick.change")}
          onPress={() => {
            // El mapa se vuelve a abrir en `start`: el pin parte de ahí, no del punto ya confirmado.
            setPin(start);
            setPlace(null);
          }}
        />
        <StopForm
          trip={trip}
          place={place}
          initialDay={initialDay}
          onSaved={() => {
            router.dismissTo(`${base}/itinerario`);
          }}
        />
      </TripFrame>
    );
  }

  return (
    <TripFrame
      title={t("viajes.mapPick.title")}
      subtitle={t("viajes.mapPick.subtitle")}
      exitLabel={t("viajes.mapPick.back")}
      onExit={() => {
        router.back();
      }}
    >
      <View style={styles.mapBox}>
        <MapView
          key={`${String(start.lat)},${String(start.lng)}`}
          style={styles.map}
          initialRegion={{
            latitude: start.lat,
            longitude: start.lng,
            latitudeDelta: DELTA,
            longitudeDelta: DELTA,
          }}
          onRegionChangeComplete={(region: Region) => {
            setPin({ lat: region.latitude, lng: region.longitude });
          }}
        />
        <View pointerEvents="none" style={styles.pinWrap}>
          <View style={styles.pin} />
        </View>
      </View>
      <NativeText style={styles.hint}>{t("viajes.mapPick.pin")}</NativeText>
      {panel !== "none" ? (
        <LocationPanel
          kind={panel}
          onAllow={() => {
            void allowLocation();
          }}
          onDismiss={() => {
            setPanel("none");
          }}
        />
      ) : (
        <TextAction
          label={t("viajes.mapPick.useLocation")}
          onPress={() => {
            setPanel("explain");
          }}
        />
      )}
      {error !== null ? <FieldError message={t(`viajes.mapPick.${error}`)} /> : null}
      <Button
        label={t("viajes.mapPick.confirm")}
        disabled={busy}
        onPress={() => {
          void confirm();
        }}
      />
    </TripFrame>
  );
}

const styles = StyleSheet.create({
  mapBox: {
    height: 320,
    borderRadius: radius.lg,
    overflow: "hidden",
    backgroundColor: colors.border,
  },
  map: { ...StyleSheet.absoluteFill },
  pinWrap: { ...StyleSheet.absoluteFill, alignItems: "center", justifyContent: "center" },
  pin: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 4,
    borderColor: "#FFFFFF",
    backgroundColor: colors.accent,
    marginBottom: spacing.xs,
  },
  hint: { fontFamily: fonts.body, fontSize: 13, color: colors.textSecondary },
});
