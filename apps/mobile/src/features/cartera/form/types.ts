import { BOOKING_FILE_TYPES } from "@app/contracts/schemas";
import type { BookingFileType, LocalFile } from "../api";

/** Fichero del formulario: uno ya subido o uno nuevo (`file`), con su id del cliente. */
export type FormFile = { id: string; label: string; type: BookingFileType; file?: LocalFile };

/** Qué se dijo al leer el código de una imagen: leído, sin código, o nada. */
export type CodeNotice = "read" | "none" | null;

export const isFileType = (type: string | undefined): type is BookingFileType =>
  (BOOKING_FILE_TYPES as readonly string[]).includes(type ?? "");
