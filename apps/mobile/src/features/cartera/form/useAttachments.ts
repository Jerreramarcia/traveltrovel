import {
  BOOKING_FILE_MAX_BYTES,
  BOOKING_FILE_TYPES,
  BOOKING_MAX_FILES,
} from "@app/contracts/schemas";
import * as DocumentPicker from "expo-document-picker";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { uuidv7 } from "../../viajes";
import type { Booking, BookingCode, LocalFile } from "../api";
import { readCodeFromImage } from "../readCode";
import { type CodeNotice, type FormFile, isFileType } from "./types";

/** Calidad del JPEG que se sube: se vuelve a codificar para quitar los metadatos (ubicación). */
const JPEG_QUALITY = 0.9;

/**
 * Los ficheros y el código de la reserva que se está escribiendo: los que ya tenía, los que se
 * añaden (foto o PDF), los que se quitan y el código leído de una imagen (QR, Aztec, PDF417; si no
 * se lee, la reserva se guarda sin código).
 */
export function useAttachments(booking: Booking | undefined) {
  const { t } = useTranslation();
  const [code, setCode] = useState<BookingCode | null>(booking?.code ?? null);
  const [codeNotice, setCodeNotice] = useState<CodeNotice>(null);
  const [files, setFiles] = useState<FormFile[]>(() =>
    [...(booking?.files ?? [])]
      .sort((a, b) => a.position - b.position)
      .map((file, index) => ({
        id: file.id,
        type: file.contentType,
        label:
          file.contentType === "application/pdf"
            ? t("cartera.form.pdfName", { number: index + 1 })
            : t("cartera.form.photoName", { number: index + 1 }),
      })),
  );
  const [removed, setRemoved] = useState<string[]>([]);
  const [fileError, setFileError] = useState<string | null>(null);

  const addFile = (file: LocalFile, label: string) => {
    setFiles((current) => [...current, { id: uuidv7(), label, type: file.type, file }]);
  };

  /** Imagen: se lee su código (si aún no hay uno) y se sube como JPEG sin metadatos. */
  async function attachImage(uri: string, size: number | undefined) {
    if (size !== undefined && size > BOOKING_FILE_MAX_BYTES) {
      setFileError(t("cartera.form.tooLarge"));
      return;
    }
    if (code === null) {
      const read = await readCodeFromImage(uri);
      setCode(read);
      setCodeNotice(read === null ? "none" : "read");
    }
    try {
      const context = ImageManipulator.manipulate(uri);
      const image = await (
        await context.renderAsync()
      ).saveAsync({ format: SaveFormat.JPEG, compress: JPEG_QUALITY });
      const label = t("cartera.form.photoName", { number: files.length + 1 });
      addFile({ uri: image.uri, name: "foto.jpg", type: "image/jpeg" }, label);
    } catch {
      setFileError(t("cartera.form.imageError"));
    }
  }

  async function pickPhoto() {
    setFileError(null);
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      quality: 1,
    });
    const asset = result.canceled ? undefined : result.assets[0];
    if (asset === undefined) return;
    await attachImage(asset.uri, asset.fileSize);
  }

  async function pickDocument() {
    setFileError(null);
    const result = await DocumentPicker.getDocumentAsync({
      type: [...BOOKING_FILE_TYPES],
      copyToCacheDirectory: true,
    });
    const asset = result.canceled ? undefined : result.assets[0];
    if (asset === undefined) return;
    if (!isFileType(asset.mimeType)) {
      setFileError(t("cartera.form.wrongType"));
      return;
    }
    if (asset.size !== undefined && asset.size > BOOKING_FILE_MAX_BYTES) {
      setFileError(t("cartera.form.tooLarge"));
      return;
    }
    if (asset.mimeType !== "application/pdf") {
      await attachImage(asset.uri, asset.size);
      return;
    }
    addFile({ uri: asset.uri, name: asset.name, type: "application/pdf" }, asset.name);
  }

  function removeFile(file: FormFile) {
    setFiles((current) => current.filter((other) => other.id !== file.id));
    if (file.file === undefined) setRemoved((current) => [...current, file.id]);
  }

  function removeCode() {
    setCode(null);
    setCodeNotice(null);
  }

  return {
    files,
    removed,
    code,
    codeNotice,
    fileError,
    roomForFiles: files.length < BOOKING_MAX_FILES,
    pickPhoto,
    pickDocument,
    removeFile,
    removeCode,
  };
}
