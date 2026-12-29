import { Button } from "@app/ui";
import { useRouter } from "expo-router";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { useGoBack } from "../../navigation/useGoBack";
import { AuthScreen } from "../../ui";
import { useSession } from "../identidad";
import { usePlan } from "../planes";
import { StateScreen } from "../sistema";
import { useSaveStop, useToggleSavedPlan } from "./hooks";

/**
 * «Plan guardado» (boceto GratisAnadido): al abrirse guarda el plan (o, con `stopId`, esa parada
 * como lugar) y lo dice, con «Ver en Mis planes» y «Seguir explorando». Guardar es idempotente: si
 * se abre dos veces, no pasa nada. Si falla, deja reintentar.
 */
export function PlanSavedScreen({
  planId,
  stopId,
}: {
  planId: string;
  stopId: string | undefined;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const goBack = useGoBack(`/planes/${planId}`);
  const { status } = useSession();
  const plan = usePlan(planId);
  const savePlan = useToggleSavedPlan(planId);
  const savePlace = useSaveStop(planId, stopId ?? "");
  const isPlace = stopId !== undefined;
  const started = useRef(false);
  const { mutate: mutatePlan } = savePlan;
  const { mutate: mutatePlace } = savePlace;
  useEffect(() => {
    // Con la sesión ya leída (si no, la petición saldría sin cuenta y la caché, sin dueño).
    if (status !== "signedIn" || started.current) return;
    started.current = true;
    if (isPlace) mutatePlace();
    else mutatePlan(true);
  }, [status, isPlace, mutatePlace, mutatePlan]);

  const mutation = isPlace ? savePlace : savePlan;
  if (mutation.isError) {
    const gone = mutation.error.status === 404;
    return (
      <StateScreen
        kind="error"
        title={gone ? t("guardados.added.notFoundTitle") : t("guardados.added.errorTitle")}
        message={gone ? t("guardados.added.notFoundBody") : t("guardados.added.errorBody")}
        primary={
          gone
            ? { label: t("guardados.added.back"), onPress: goBack }
            : {
                label: t("guardados.added.retry"),
                onPress: () => {
                  if (isPlace) mutatePlace();
                  else mutatePlan(true);
                },
              }
        }
      />
    );
  }
  // Mientras se guarda, y mientras se lee el nombre del plan, «Guardando…». Si la ficha no llega ni
  // se está pidiendo (cancelada, sin red), no se espera: sale «este plan».
  if (!mutation.isSuccess || (!isPlace && plan.data === undefined && plan.isFetching)) {
    return <StateScreen kind="loading" />;
  }
  const kind = isPlace ? "place" : "plan";
  const name = isPlace
    ? (savePlace.data?.name ?? "")
    : (plan.data?.title ?? t("guardados.added.thisPlan"));
  return (
    <AuthScreen
      label={t("state.successBadge")}
      onBack={goBack}
      badge="check"
      title={t(`guardados.added.${kind}.title`)}
      subtitle={
        isPlace
          ? t("guardados.added.place.body", { name })
          : t("guardados.added.plan.body", { title: name })
      }
      footer={
        <>
          <Button
            label={t(`guardados.added.${kind}.see`)}
            onPress={() => {
              router.dismissTo(isPlace ? "/guardados?pestana=lugares" : "/guardados");
            }}
          />
          <Button
            variant="secondary"
            label={t("guardados.added.keepExploring")}
            onPress={() => {
              router.dismissTo("/descubrir");
            }}
          />
        </>
      }
    />
  );
}
