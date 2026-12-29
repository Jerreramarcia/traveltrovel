import { useTranslation } from "react-i18next";
import { FieldError } from "../../../ui";

/** Por qué no se ha podido hacer lo que se pidió en la revisión. */
export function ReviewError({ status }: { status: number | null }) {
  const { t } = useTranslation();
  if (status === null) return null;
  const key =
    status === 0
      ? "planes.mine.errorOffline"
      : status === 404 || status === 409
        ? "planes.review.gone"
        : "planes.mine.errorAction";
  return <FieldError message={t(key)} />;
}
