import { Button, colors, spacing, typography } from "@app/ui";
import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text as NativeText } from "react-native";
import { FieldError } from "../../ui";
import { useGoBack } from "../../navigation/useGoBack";
import { getMyData } from "./api";
import { InfoList, SubScreen } from "./ui";

type Phase = "idle" | "busy" | "ready" | "error";
const FILE_NAME = "traveltrovel-mis-datos.json";

/**
 * Descarga de los datos (RGPD). El JSON se escribe en la caché (no en documentos), se comparte y
 * se borra siempre después, también si falla. Su contenido no se registra en ningún sitio.
 */
export function DownloadDataScreen() {
  const { t } = useTranslation();
  const goBack = useGoBack("/ajustes/privacidad");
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
      <SubScreen
        title={t("downloadData.readyTitle")}
        label={t("settings.done")}
        subtitle={t("downloadData.readyBody")}
        badge="download"
        footer={
          <Button
            label={t("downloadData.backToPrivacy")}
            onPress={() => {
              goBack();
            }}
          />
        }
      />
    );
  }

  return (
    <SubScreen
      title={t("downloadData.title")}
      label={t("downloadData.label")}
      subtitle={t("downloadData.subtitle")}
      gap={spacing.md}
      footer={
        <Button
          label={phase === "busy" ? t("downloadData.busy") : t("downloadData.submit")}
          disabled={phase === "busy"}
          onPress={() => {
            void download();
          }}
        />
      }
    >
      <InfoList
        items={[
          { icon: "user", text: t("downloadData.item1") },
          { icon: "file", text: t("downloadData.item2") },
          { icon: "mail", text: t("downloadData.item3") },
        ]}
      />
      <NativeText style={styles.note}>{t("downloadData.note")}</NativeText>
      {phase === "error" ? <FieldError message={t("downloadData.error")} /> : null}
    </SubScreen>
  );
}

const styles = StyleSheet.create({
  note: { ...typography.bodySmall, color: colors.textBody },
});
