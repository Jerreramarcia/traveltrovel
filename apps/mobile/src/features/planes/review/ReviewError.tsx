import { useTranslation } from "react-i18next";
import { FieldError } from "../../../ui";

/** Por qué no se ha podido hacer lo que se pidió en la revisión. */
export function ReviewError({
  status,
  stale = "planes.review.gone",
}: {
  status: number | null;
  /** Qué se dice si el plan ya no está como se veía (404 o 409): depende de lo que se pidiera. */
  stale?: "planes.review.gone" | "planes.review.notPublished";
}) {
  const { t } = useTranslation();
  if (status === null) return null;
  const key =
    status === 0
      ? "planes.mine.errorOffline"
      : status === 404 || status === 409
        ? stale
        : "planes.mine.errorAction";
  return <FieldError message={t(key)} />;
}
