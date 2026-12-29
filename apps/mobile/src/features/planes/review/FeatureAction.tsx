import { useTranslation } from "react-i18next";
import { TextAction } from "../../../ui";
import { NeedsNetwork, useIsOnline } from "../../sinconexion";
import { useIsReviewer, useReviewActions } from "./hooks";
import { ReviewError } from "./ReviewError";

/** En la ficha de un plan publicado, solo para quien revisa: «Destacar» o quitarlo. */
export function FeatureAction({ planId, featured }: { planId: string; featured: boolean }) {
  const reviewer = useIsReviewer();
  return reviewer ? <Feature planId={planId} featured={featured} /> : null;
}

function Feature({ planId, featured }: { planId: string; featured: boolean }) {
  const { t } = useTranslation();
  const online = useIsOnline();
  const actions = useReviewActions(planId);
  return (
    <>
      <TextAction
        block
        size="label"
        label={t(featured ? "planes.review.unfeature" : "planes.review.feature")}
        disabled={!online || actions.busy}
        onPress={() => {
          void actions.feature(!featured);
        }}
      />
      <NeedsNetwork />
      <ReviewError status={actions.failed} stale="planes.review.notPublished" />
    </>
  );
}
