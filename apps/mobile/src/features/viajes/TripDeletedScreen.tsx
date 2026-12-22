import { Button } from "@app/ui";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { TripScreen } from "./ui";

/** «Viaje eliminado». El nombre llega por parámetro: el viaje ya no existe en la API. */
export function TripDeletedScreen({ name }: { name: string }) {
  const { t } = useTranslation();
  const router = useRouter();
  return (
    <TripScreen
      back={false}
      badge="trash"
      badgeTone="danger"
      label={t("settings.done")}
      title={t("viajes.deleted.title")}
      subtitle={t("viajes.deleted.body", { name })}
      footer={
        <Button
          label={t("viajes.deleted.toTrips")}
          onPress={() => {
            router.dismissTo("/mis-viajes");
          }}
        />
      }
    />
  );
}
