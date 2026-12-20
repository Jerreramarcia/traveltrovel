import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { StateScreen } from "../sistema";

/** «Viaje eliminado». El nombre llega por parámetro: el viaje ya no existe en la API. */
export function TripDeletedScreen({ name }: { name: string }) {
  const { t } = useTranslation();
  const router = useRouter();
  return (
    <StateScreen
      kind="success"
      title={t("viajes.deleted.title")}
      message={t("viajes.deleted.body", { name })}
      primary={{
        label: t("viajes.deleted.toTrips"),
        onPress: () => {
          router.replace("/mis-viajes");
        },
      }}
    />
  );
}
