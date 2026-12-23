import type { Money } from "@app/shared";

export type BookingKind = "flight" | "lodging" | "transport" | "activity" | "other";
export type BookingVisibility = "group" | "private";
export type BookingCodeFormat = "qr" | "aztec" | "pdf417" | "other";
export type BookingFileType = "image/jpeg" | "image/png" | "application/pdf";

/** Un fichero adjunto (foto o PDF). Los bytes van en `FileStorage`, bajo `storageKey`. */
export type BookingFile = {
  id: string;
  bookingId: string;
  storageKey: string;
  contentType: BookingFileType;
  size: number;
  position: number;
};

/**
 * Una reserva. Fechas y horas locales tal como vienen en la reserva, sin zona (`YYYY-MM-DD` y
 * `HH:mm`). `ownerProfileId` es quien la creó y decide quién ve una privada; `createdBy` da el
 * nombre del autor. Los dos quedan a `null` si la cuenta se borra (las privadas se borran).
 */
export type Booking = {
  id: string;
  tripId: string;
  ownerProfileId: string | null;
  visibility: BookingVisibility;
  kind: BookingKind;
  title: string;
  startDate: string;
  startTime: string | null;
  endDate: string | null;
  endTime: string | null;
  locator: string | null;
  notes: string | null;
  /** Dato informativo: no crea un gasto. */
  price: Money | null;
  code: { text: string; format: BookingCodeFormat } | null;
  createdBy: string | null;
  createdAt: Date;
  updatedAt: Date;
  /** Por `position` ascendente. */
  files: BookingFile[];
};

/** Lo que la persona escribe de una reserva (crear y editar). */
export type BookingFields = Pick<
  Booking,
  | "kind"
  | "title"
  | "startDate"
  | "startTime"
  | "endDate"
  | "endTime"
  | "locator"
  | "notes"
  | "price"
  | "code"
  | "visibility"
>;

/** Clave de un fichero en `FileStorage`. */
export const bookingFileKey = (tripId: string, bookingId: string, fileId: string) =>
  `${bookingPrefix(tripId, bookingId)}${fileId}`;

/** Prefijo de los ficheros de una reserva. */
export const bookingPrefix = (tripId: string, bookingId: string) =>
  `${tripBookingsPrefix(tripId)}${bookingId}/`;

/** Prefijo de los ficheros de todas las reservas de un viaje. */
export const tripBookingsPrefix = (tripId: string) => `trips/${tripId}/bookings/`;
