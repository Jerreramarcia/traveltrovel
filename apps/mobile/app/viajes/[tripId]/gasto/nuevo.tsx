import { useLocalSearchParams } from "expo-router";
import { ExpenseFormScreen, prefillFromParams } from "../../../../src/features/gastos";
import { PrivateScreen } from "../../../../src/features/perfil";

export default function Route() {
  const { tripId, amountMinor, currency, merchant, date } = useLocalSearchParams<{
    tripId: string;
    amountMinor?: string;
    currency?: string;
    merchant?: string;
    date?: string;
  }>();
  // Lo leído de un ticket llega en la ruta. El formulario solo lee `prefill` al montarse: otra
  // lectura (otro ticket) lo monta de nuevo con la clave.
  const prefill = prefillFromParams({ amountMinor, currency, merchant, date });
  return (
    <PrivateScreen>
      <ExpenseFormScreen
        key={JSON.stringify(prefill ?? null)}
        tripId={tripId}
        {...(prefill === undefined ? {} : { prefill })}
      />
    </PrivateScreen>
  );
}
