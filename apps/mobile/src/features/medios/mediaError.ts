import type { TFunction } from "i18next";
import type { MediaReason } from "./upload";

/** El aviso de lo que no se pudo preparar (por el primer motivo). */
export function mediaError(t: TFunction, reasons: MediaReason[]): string {
  switch (reasons[0]) {
    case "tooLong":
      return t("medios.memory.tooLong");
    case "videoTooLarge":
      return t("medios.memory.tooLarge");
    case "videoUnreadable":
      return t("medios.memory.unreadableVideo");
    case "tooLarge":
      return t("medios.pick.tooLarge");
    default:
      return t("medios.pick.unreadable", {
        count: reasons.filter((reason) => reason === "unreadable").length,
      });
  }
}
