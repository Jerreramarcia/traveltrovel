import { type Currency, parseAmount } from "@app/shared";
import type { TFunction } from "i18next";
import type { BookingCode, BookingFields, BookingKind, BookingVisibility } from "../api";
import { fromInputDate, fromInputTime } from "../bookingDates";

/** Lo que escribe la persona en el formulario, tal cual (textos de los campos). */
export type BookingDraft = {
  kind: BookingKind;
  title: string;
  dateText: string;
  timeText: string;
  endDateText: string;
  endTimeText: string;
  locator: string;
  priceText: string;
  currency: Currency;
  notes: string;
  code: BookingCode | null;
  visibility: BookingVisibility;
  /** Si el grupo puede ver la reserva; si no, se guarda como privada. */
  groupAllowed: boolean;
};

export type BookingErrors = Partial<Record<"title" | "date" | "end" | "price", string>>;

/** Los campos listos para la API, o `null` con los errores de cada campo. */
export function validateBooking(
  draft: BookingDraft,
  t: TFunction,
): { fields: BookingFields | null; errors: BookingErrors } {
  const errors: BookingErrors = {};
  const title = draft.title.trim();
  if (title === "") errors.title = t("cartera.form.titleRequired");
  const startDate = fromInputDate(draft.dateText);
  const startTime = draft.timeText.trim() === "" ? null : fromInputTime(draft.timeText);
  if (startDate === null) errors.date = t("cartera.form.dateInvalid");
  else if (startTime === null && draft.timeText.trim() !== "") {
    errors.date = t("cartera.form.timeInvalid");
  }
  const endDate = draft.endDateText.trim() === "" ? null : fromInputDate(draft.endDateText);
  const endTime = draft.endTimeText.trim() === "" ? null : fromInputTime(draft.endTimeText);
  if (endDate === null && draft.endDateText.trim() !== "") {
    errors.end = t("cartera.form.dateInvalid");
  } else if (endTime === null && draft.endTimeText.trim() !== "") {
    errors.end = t("cartera.form.timeInvalid");
  } else if (endDate !== null && startDate !== null && endDate < startDate) {
    errors.end = t("cartera.form.endBeforeStart");
  }
  const amountMinor =
    draft.priceText.trim() === "" ? null : parseAmount(draft.priceText, draft.currency);
  if (amountMinor === null && draft.priceText.trim() !== "") {
    errors.price = t("cartera.form.priceInvalid");
  }
  if (Object.keys(errors).length > 0 || startDate === null) return { fields: null, errors };
  return {
    errors,
    fields: {
      kind: draft.kind,
      title,
      startDate,
      startTime,
      endDate,
      endTime,
      locator: draft.locator.trim() === "" ? null : draft.locator.trim(),
      notes: draft.notes.trim() === "" ? null : draft.notes.trim(),
      price: amountMinor === null ? null : { amountMinor, currency: draft.currency },
      code: draft.code,
      visibility: draft.groupAllowed ? draft.visibility : "private",
    },
  };
}
