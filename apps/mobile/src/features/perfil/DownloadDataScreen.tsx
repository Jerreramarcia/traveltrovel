import { Button, Text } from "@app/ui";
import { File, Paths } from "expo-file-system";
import { useRouter } from "expo-router";
import * as Sharing from "expo-sharing";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { FieldError } from "../identidad";
import { getMyData } from "./api";
import { SubScreen } from "./ui";

type Phase = "idle" | "busy" | "ready" | "error";
const FILE_NAME = "traveltrovel-mis-datos.json";

/**
 * Descarga de los datos (RGPD). El JSON se escribe en la caché (no en documentos), se comparte y
 * se borra siempre después, también si falla. Su contenido no se registra en ningún sitio.
 */
export function DownloadDataScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>("idle");

  async function download() {
    setPhase("busy");
    const result = await getMyData();
    if (!result.ok) {
      setPhase("error");
      return;
    }
    const file = new File(Paths.cache, FILE_NAME);
    try {
      if (!(await Sharing.isAvailableAsync())) throw new Error("sharing-unavailable");
      file.create({ overwrite: true });
      await file.write(JSON.stringify(result.data, null, 2));
      await Sharing.shareAsync(file.uri, {
        mimeType: "application/json",
        UTI: "public.json",
        dialogTitle: t("downloadData.shareTitle"),
      });
      setPhase("ready");
    } catch {
      setPhase("error");
    } finally {
      try {
        file.delete();
      } catch {
        // Mejor esfuerzo: la caché la limpia el sistema si no se pudo borrar.
      }
    }
  }

  if (phase === "ready") {
    return (
      <SubScreen title={t("downloadData.readyTitle")}>
        <Text>{t("downloadData.readyBody")}</Text>
        <Button
          label={t("downloadData.backToPrivacy")}
          onPress={() => {
            router.back();
          }}
        />
      </SubScreen>
    );
  }

  return (
    <SubScreen title={t("downloadData.title")} subtitle={t("downloadData.subtitle")}>
      <Text>• {t("downloadData.item1")}</Text>
      <Text>• {t("downloadData.item2")}</Text>
      <Text>• {t("downloadData.item3")}</Text>
      <Text variant="secondary">{t("downloadData.note")}</Text>
      {phase === "error" ? <FieldError message={t("downloadData.error")} /> : null}
      <Button
        label={phase === "busy" ? t("downloadData.busy") : t("downloadData.submit")}
        disabled={phase === "busy"}
        onPress={() => {
          void download();
        }}
      />
    </SubScreen>
  );
}
