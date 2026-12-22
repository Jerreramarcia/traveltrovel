import { Button } from "@app/ui";
import { useRouter } from "expo-router";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { useGoBack } from "../../navigation/useGoBack";
import { AuthScreen } from "../../ui";
import { type Trip, WithTrip } from "../viajes";
import type { Traveler } from "./api";
import { useTravelers } from "./useGroup";

// Nombres que se citan antes de «y N más».
const MAX_NAMES = 3;

/** `Ana`, `Ana y Luis`, `Ana, Luis y Carlos` o `Ana, Luis, Carlos y 2 más`. */
function listNames(t: TFunction, names: string[]): string {
  if (names.length > MAX_NAMES) {
    return t("grupo.joined.more", {
      names: names.slice(0, MAX_NAMES).join(", "),
      count: names.length - MAX_NAMES,
    });
  }
  if (names.length <= 1) return names.join("");
  return t("grupo.joined.and", {
    names: names.slice(0, -1).join(", "),
    last: names[names.length - 1] ?? "",
  });
}

/**
 * «Ya estás en …» (boceto 86) tras unirse a un viaje, con «Ver el viaje». «Añadir un gasto» es de
 * otra fase y no se pinta.
 */
export function JoinedScreen({ tripId }: { tripId: string }) {
  return <WithTrip tripId={tripId}>{(trip) => <Joined trip={trip} />}</WithTrip>;
}

function Joined({ trip }: { trip: Trip }) {
  const { t } = useTranslation();
  const router = useRouter();
  const goBack = useGoBack("/mis-viajes");
  const travelers = useTravelers(trip.id);
  const others = (travelers.data?.members ?? [])
    .filter((member: Traveler) => !member.isMe)
    // Nombre de pila, como en el boceto («con Juanma, Ana y Luis»).
    .map((member) => member.name.trim().split(/\s+/)[0] ?? member.name);
  // Mientras llegan los viajeros no se pinta la frase (evita el salto de «sin nadie» a la lista).
  const subtitle =
    travelers.data === undefined
      ? undefined
      : others.length === 0
        ? t("grupo.joined.alone")
        : t("grupo.joined.with", { names: listNames(t, others) });
  return (
    <AuthScreen
      label={trip.name}
      onBack={goBack}
      badge="users"
      title={t("grupo.joined.title", { trip: trip.name })}
      {...(subtitle === undefined ? {} : { subtitle })}
      footer={
        <Button
          label={t("grupo.joined.open")}
          onPress={() => {
            router.replace(`/viajes/${trip.id}`);
          }}
        />
      }
    />
  );
}
