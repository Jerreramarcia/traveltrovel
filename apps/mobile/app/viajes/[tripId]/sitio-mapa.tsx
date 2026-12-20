import { useLocalSearchParams } from "expo-router";
import { PrivateScreen } from "../../../src/features/perfil";
import { MapPickScreen } from "../../../src/features/viajes";

export default function Route() {
  const { tripId, dia, lat, lng } = useLocalSearchParams<{
    tripId: string;
    dia?: string;
    lat?: string;
    lng?: string;
  }>();
  const latitude = Number(lat);
  const longitude = Number(lng);
  const center =
    lat !== undefined &&
    lng !== undefined &&
    Number.isFinite(latitude) &&
    Number.isFinite(longitude)
      ? { lat: latitude, lng: longitude }
      : undefined;
  return (
    <PrivateScreen>
      <MapPickScreen
        tripId={tripId}
        day={Number(dia ?? "1") || 1}
        {...(center === undefined ? {} : { center })}
      />
    </PrivateScreen>
  );
}
