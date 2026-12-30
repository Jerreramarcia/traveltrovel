import { Redirect, useLocalSearchParams } from "expo-router";

// El timeline de un día es ahora el Plan del viaje abierto en ese día (boceto TimelineFoto): los
// enlaces viejos a `/dia/<n>` siguen llevando a él.
export default function Route() {
  const { tripId, dayNumber } = useLocalSearchParams<{ tripId: string; dayNumber: string }>();
  return <Redirect href={`/viajes/${tripId}?dia=${String(Number(dayNumber) || 1)}`} />;
}
