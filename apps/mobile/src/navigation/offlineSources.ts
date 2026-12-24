import { prefetchWalletForOffline } from "../features/cartera";
import { prefetchExpensesForOffline } from "../features/gastos";
import { prefetchSavedForOffline } from "../features/guardados";
import { prefetchTravelersForOffline } from "../features/grupo";
import { prefetchPhotosForOffline } from "../features/medios";
import type { OfflineSources } from "../features/sinconexion";
import { fetchTripsForOffline, prefetchTripForOffline } from "../features/viajes";

/**
 * Lo que se baja por adelantado de cada viaje que se va a necesitar sin red: el viaje con sus
 * paradas, los viajeros, las reservas con sus ficheros, los gastos (resumen, lista, saldos y
 * tipos) y el álbum (miniaturas solo con wifi); de la cuenta, los planes guardados con su ficha y sus
 * miniaturas (solo con wifi). `sinconexion` no conoce las features: se compone aquí.
 */
export const offlineSources: OfflineSources = {
  trips: fetchTripsForOffline,
  account: [prefetchSavedForOffline],
  perTrip: [
    prefetchTripForOffline,
    prefetchTravelersForOffline,
    prefetchWalletForOffline,
    prefetchExpensesForOffline,
    prefetchPhotosForOffline,
  ],
};
