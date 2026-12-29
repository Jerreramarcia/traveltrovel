import { useRouter } from "expo-router";
import type { ReactNode } from "react";
import { UploadsBanner } from "../features/medios";
import { TripBannerProvider } from "../features/viajes";

/** El aviso de la cola de subidas fijo en las pantallas del viaje de dentro; abre su hoja. */
export function TripUploads({ tripId, children }: { tripId: string; children: ReactNode }) {
  const router = useRouter();
  return (
    <TripBannerProvider
      value={
        <UploadsBanner
          tripId={tripId}
          onOpen={() => {
            router.push(`/viajes/${tripId}/subidas`);
          }}
        />
      }
    >
      {children}
    </TripBannerProvider>
  );
}
