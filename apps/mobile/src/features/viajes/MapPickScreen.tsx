import {
  Button,
  colors,
  controlHeight,
  Icon,
  iconSize,
  radius,
  shadows,
  spacing,
  typography,
} from "@app/ui";
import { useRouter } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text as NativeText, View } from "react-native";
import { FieldError, TextAction } from "../identidad";
import { reversePlace, type Place, type Trip } from "./api";
import { LocationPanel } from "./LocationPanel";
import { PickMap } from "./PickMap";
import { StopForm } from "./StopForm";
import { requestDeviceLocation } from "./requestDeviceLocation";
import { PlaceCard, TripScreen, WithTrip } from "./ui";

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
      const here = await requestDeviceLocation();
      if (here === null) {
        setPanel("denied");
        return;
      }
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
      <TripScreen label={t("viajes.addPlace.title")} title={t("viajes.mapPick.chosen")}>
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
      </TripScreen>
    );
  }

  return (
    <TripScreen
      label={t("viajes.mapPick.title")}
      gap={spacing.md2}
      footer={
        <Button
          label={t("viajes.mapPick.confirm")}
          disabled={busy}
          onPress={() => {
            void confirm();
          }}
        />
      }
    >
      <View style={styles.mapBox}>
        <PickMap start={start} onCenterChange={setPin} />
        <View pointerEvents="none" style={styles.pinWrap}>
          <View style={styles.pin}>
            <View style={styles.pinHead}>
              <View style={styles.pinDot} />
            </View>
            <View style={styles.pinStem} />
          </View>
        </View>
        {panel === "none" ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("viajes.mapPick.useLocation")}
            onPress={() => {
              setPanel("explain");
            }}
            style={styles.locate}
          >
            <Icon name="compass" size={iconSize.back} color={colors.text} />
          </Pressable>
        ) : null}
      </View>
      <View style={styles.hint}>
        <NativeText style={styles.hintText}>{t("viajes.mapPick.pin")}</NativeText>
        <NativeText style={styles.hintText}>{t("viajes.mapPick.subtitle")}</NativeText>
      </View>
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
      ) : null}
      {error !== null ? <FieldError message={t(`viajes.mapPick.${error}`)} /> : null}
    </TripScreen>
  );
}

const PIN_HEAD = spacing.xl + spacing.md;
const PIN_STEM = 34;

const styles = StyleSheet.create({
  mapBox: {
    height: 320,
    borderRadius: radius.lg,
    overflow: "hidden",
    backgroundColor: colors.border,
  },
  pinWrap: { ...StyleSheet.absoluteFill, alignItems: "center", justifyContent: "center" },
  // El extremo del palo queda en el centro del mapa: ahí está el punto que se confirma.
  pin: { alignItems: "center", marginBottom: PIN_HEAD + PIN_STEM },
  pinHead: {
    width: PIN_HEAD,
    height: PIN_HEAD,
    borderRadius: PIN_HEAD / 2,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.text,
  },
  pinDot: {
    width: spacing.md,
    height: spacing.md,
    borderRadius: spacing.xs2,
    backgroundColor: colors.white,
  },
  pinStem: {
    width: spacing.xxs2,
    height: PIN_STEM,
    borderRadius: spacing.xxs,
    backgroundColor: colors.text,
  },
  locate: {
    position: "absolute",
    right: spacing.lg,
    bottom: spacing.lg,
    width: controlHeight.min,
    height: controlHeight.min,
    borderRadius: controlHeight.min / 2,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.white,
    ...shadows.raised,
  },
  hint: { gap: spacing.xxs },
  hintText: { ...typography.captionSmall, color: colors.textSecondary },
});
