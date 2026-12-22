import MapView, { type Region } from "react-native-maps";
import { StyleSheet } from "react-native";

type Point = { lat: number; lng: number };

const DELTA = 0.02;

/** Mapa nativo que informa del centro cada vez que la persona lo mueve. */
export function PickMap({
  start,
  onCenterChange,
}: {
  start: Point;
  onCenterChange: (point: Point) => void;
}) {
  return (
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
        onCenterChange({ lat: region.latitude, lng: region.longitude });
      }}
    />
  );
}

const styles = StyleSheet.create({ map: { ...StyleSheet.absoluteFill } });
