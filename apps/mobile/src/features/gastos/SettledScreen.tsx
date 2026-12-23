import { formatMoney } from "@app/shared";
import { Button } from "@app/ui";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { TripScreen } from "../viajes";
import type { BalancePerson, Transfer } from "./api";
import { debtView, nameOf } from "./parts";
import { WithBalances } from "./WithBalances";

/**
 * «Pago registrado» (boceto 79): lo que queda pendiente de esa deuda (`from` paga a `to`), leído
 * de los saldos que el pago acaba de recalcular.
 */
export function SettledScreen({ tripId, from, to }: { tripId: string; from: string; to: string }) {
  return (
    <WithBalances tripId={tripId}>
      {(trip, balances, meId) => (
        <Settled
          tripId={trip.id}
          people={balances.people}
          meId={meId}
          from={from}
          to={to}
          pending={balances.transfers.find(
            (transfer) => transfer.from === from && transfer.to === to,
          )}
        />
      )}
    </WithBalances>
  );
}

function Settled({
  tripId,
  people,
  meId,
  from,
  to,
  pending,
}: {
  tripId: string;
  people: BalancePerson[];
  meId: string | undefined;
  from: string;
  to: string;
  pending: Transfer | undefined;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const fromName = nameOf(people, from);
  const toName = nameOf(people, to);
  const view = debtView(meId, from, to);
  const done =
    view === "payee"
      ? t("gastos.settled.payeeDone", { name: fromName })
      : view === "payer"
        ? t("gastos.settled.payerDone", { name: toName })
        : t("gastos.settled.thirdDone", { from: fromName, to: toName });
  return (
    <TripScreen
      badge="check"
      label={t("gastos.settled.label")}
      title={t("gastos.settled.title")}
      subtitle={
        pending === undefined
          ? done
          : t("gastos.settled.pending", { amount: formatMoney(pending.amount) })
      }
      footer={
        <Button
          label={t("gastos.settled.back")}
          onPress={() => {
            router.dismissTo(`/viajes/${tripId}/saldos`);
          }}
        />
      }
    />
  );
}
