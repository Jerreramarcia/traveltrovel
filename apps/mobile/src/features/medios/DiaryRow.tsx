import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { TripDetailGroup, TripDetailRow } from "../viajes";
import { useDiary } from "./memories";

/** Fila «Diario del viaje» de la ficha, con cuántas fotos y vídeos ha puesto el grupo. */
export function DiaryRow({ tripId }: { tripId: string }) {
  const { t } = useTranslation();
  const router = useRouter();
  const { data: entries } = useDiary(tripId);
  const media = (entries ?? [])
    // Lo que solo ve su autor no es «del grupo».
    .filter((entry) => entry.memory?.visibility !== "private")
    .flatMap((entry) => entry.media);
  const videos = media.filter((item) => item.kind === "video").length;
  const counts = [
    t("medios.diary.photos", { count: media.length - videos }),
    videos === 0 ? null : t("medios.diary.videos", { count: videos }),
  ]
    .filter((part) => part !== null)
    .join(t("medios.diary.and"));
  return (
    <TripDetailGroup>
      <TripDetailRow
        icon="image"
        chevron
        title={t("medios.diary.title")}
        body={
          entries === undefined ? t("medios.diary.rowBody") : t("medios.diary.ofGroup", { counts })
        }
        onPress={() => {
          router.push(`/viajes/${tripId}/diario`);
        }}
      />
    </TripDetailGroup>
  );
}
