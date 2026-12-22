import { Banner } from "@app/ui";
import { useTranslation } from "react-i18next";
import type { AppConfig } from "../../config";
import { useSystemStatus } from "./useSystemStatus";

export type ApiStatusBannerProps = {
  environment: AppConfig["environment"];
};

/** Muestra a qué API habla la app (`API: ok · staging`). Nunca en producción. */
export function ApiStatusBanner({ environment }: ApiStatusBannerProps) {
  const { t } = useTranslation();
  const { data } = useSystemStatus();
  if (environment === "production" || data === undefined) return null;
  return (
    <Banner
      tone="info"
      text={t("status.banner", { status: data.status, environment: data.environment })}
    />
  );
}
