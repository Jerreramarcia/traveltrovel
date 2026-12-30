import { useLocalSearchParams } from "expo-router";
import { DiaryScreen } from "../../../../src/features/medios";
import { PrivateScreen } from "../../../../src/features/perfil";
import { TripUploads } from "../../../../src/navigation/tripUploads";

export default function Route() {
  // `menu` solo lo usa la maqueta, para el boceto RecuerdoMenu.
  const { tripId, menu } = useLocalSearchParams<{ tripId: string; menu?: string }>();
  return (
    <PrivateScreen>
      <TripUploads tripId={tripId}>
        <DiaryScreen tripId={tripId} openMenu={menu} />
      </TripUploads>
    </PrivateScreen>
  );
}
