import { type Href, useRouter } from "expo-router";
import { type ReactNode, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { type PlanDetail, WithPlan } from "../planes";
import { StateScreen } from "../sistema";
import { ApiFailure } from "../viajes";
import type { Review, ReportTarget } from "./api";
import { usePublicList, useReview } from "./hooks";

/**
 * Lo que se denuncia, como lo pintan Denunciar y Denuncia enviada: su título (el del plan, también
 * para su foto y sus reseñas, o el de la lista), su autor y, si tiene página, su perfil (para
 * «Dejar de ver…»). Nunca lleva a nadie más.
 */
export type ReportSubject = {
  target: ReportTarget;
  targetId: string;
  /** El plan de la cosa; `null` en una lista. */
  planId: string | null;
  title: string;
  author: string;
  authorProfileId: string | null;
  /** A dónde vuelve «Volver» si no hay historial: la cosa en su sitio. */
  backHref: Href;
};

type Props = {
  target: ReportTarget;
  targetId: string;
  planId: string | null;
  children: (subject: ReportSubject) => ReactNode;
};

/** Pinta `children` con lo denunciado ya cargado; mientras, un estado a pantalla completa. */
export function WithReportSubject({ target, targetId, planId, children }: Props) {
  if (target === "list") return <ListSubject listId={targetId}>{children}</ListSubject>;
  if (planId === null) return <Gone />;
  return (
    <WithPlan planId={planId}>
      {(plan) =>
        target === "review" ? (
          <ReviewSubject plan={plan} reviewId={targetId}>
            {children}
          </ReviewSubject>
        ) : (
          children(planSubject(plan, target, targetId))
        )
      }
    </WithPlan>
  );
}

function planSubject(
  plan: PlanDetail,
  target: "plan" | "plan_media",
  targetId: string,
): ReportSubject {
  return {
    target,
    targetId,
    planId: plan.id,
    title: plan.title,
    author: plan.author.name,
    authorProfileId: plan.author.profileLink?.profileId ?? null,
    backHref: target === "plan" ? `/planes/${plan.id}` : `/planes/${plan.id}/foto/${targetId}`,
  };
}

/**
 * Una reseña del plan. Se queda con la última que vio: tras «Dejar de ver» a su autor la reseña ya
 * no sale en la lista, y Denuncia enviada sigue en pie.
 */
function ReviewSubject({
  plan,
  reviewId,
  children,
}: {
  plan: PlanDetail;
  reviewId: string;
  children: Props["children"];
}) {
  const { review, searching, isError, refetch } = useReview(plan.id, reviewId);
  const [kept, setKept] = useState<Review | null>(null);
  useEffect(() => {
    if (review !== undefined) setKept(review);
  }, [review]);
  const shown = review ?? kept;
  if (shown !== null) {
    return children({
      target: "review",
      targetId: reviewId,
      planId: plan.id,
      title: plan.title,
      author: shown.author.name,
      authorProfileId: shown.author.profileLink?.profileId ?? null,
      backHref: `/planes/${plan.id}/resenas` as Href,
    });
  }
  if (searching) return <StateScreen kind="loading" />;
  if (isError) return <Retry onRetry={() => void refetch()} />;
  return <Gone />;
}

function ListSubject({ listId, children }: { listId: string; children: Props["children"] }) {
  const query = usePublicList(listId);
  if (query.data !== undefined) {
    const list = query.data;
    return children({
      target: "list",
      targetId: listId,
      planId: null,
      title: list.name,
      author: list.owner.name,
      authorProfileId: list.owner.profileLink?.profileId ?? null,
      backHref: `/listas/${listId}` as Href,
    });
  }
  if (query.isError) {
    if (query.error instanceof ApiFailure && query.error.status === 404) return <Gone />;
    return <Retry onRetry={() => void query.refetch()} />;
  }
  return <StateScreen kind="loading" />;
}

function Retry({ onRetry }: { onRetry: () => void }) {
  const { t } = useTranslation();
  return <StateScreen kind="error" primary={{ label: t("state.retry"), onPress: onRetry }} />;
}

/** Ya no está (o ya no se ve): nada que denunciar. */
function Gone() {
  const { t } = useTranslation();
  const router = useRouter();
  return (
    <StateScreen
      kind="error"
      title={t("comunidad.report.goneTitle")}
      message={t("comunidad.report.goneBody")}
      primary={{
        label: t("comunidad.report.toDiscover"),
        onPress: () => {
          router.dismissTo("/descubrir");
        },
      }}
    />
  );
}
