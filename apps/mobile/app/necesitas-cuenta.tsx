import { useLocalSearchParams } from "expo-router";
import { NeedAccountScreen } from "../src/features/planes";

// Pública: es a donde llevan guardar, usar en un viaje, publicar, reseñar, denunciar o dejar de ver a
// alguien cuando no hay sesión. `planId` es el plan que se miraba, `accion`, lo que se quería hacer
// (`guardar`, `usar`, `lugar`, `publicar`, `valorar`, `denunciar` u `ocultar`) y `parada`, la parada de
// la que se pedía (guardar el lugar, añadirla al día).
export default function NeedAccountRoute() {
  const { planId, accion, parada } = useLocalSearchParams<{
    planId?: string;
    accion?: string;
    parada?: string;
  }>();
  return <NeedAccountScreen planId={planId} action={accion} stopId={parada} />;
}
