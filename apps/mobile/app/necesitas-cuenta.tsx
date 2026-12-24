import { useLocalSearchParams } from "expo-router";
import { NeedAccountScreen } from "../src/features/planes";

// Pública: es a donde llevan guardar, usar en un viaje o publicar cuando no hay sesión. `planId` es
// el plan que se miraba y `accion`, lo que se quería hacer (`guardar`, `usar`, `lugar`, `publicar`).
export default function NeedAccountRoute() {
  const { planId, accion } = useLocalSearchParams<{ planId?: string; accion?: string }>();
  return <NeedAccountScreen planId={planId} action={accion} />;
}
