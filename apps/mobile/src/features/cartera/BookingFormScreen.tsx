import { type Currency, formatAmount } from "@app/shared";
import { spacing } from "@app/ui";
import { useRouter } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { CurrencyPicker, TextField } from "../../ui";
import { type Trip, TripScreen, uuidv7, WithTrip } from "../viajes";
import type { Booking, BookingKind, BookingVisibility } from "./api";
import { toInputDate } from "./bookingDates";
import { FilesSection } from "./form/FilesSection";
import { FormFooter } from "./form/FormFooter";
import { KindChips } from "./form/KindChips";
import { useAttachments } from "./form/useAttachments";
import { type BookingErrors, validateBooking } from "./form/validate";
import { VisibilitySection } from "./form/VisibilitySection";
import { WhenFields } from "./form/WhenFields";
import { canShareWithGroup } from "./roles";
import { useDeleteBooking, useSaveBooking } from "./useBookings";
import { WithBooking } from "./WithBooking";

/**
 * «Añadir reserva» y su edición: tipo, título, cuándo, localizador, precio, notas, ficheros y
 * quién la ve. Al adjuntar una imagen se intenta leer su código (QR, Aztec, PDF417); si no se
 * lee, la reserva se guarda sin código. Organizador y viajero eligen «Para todo el grupo» (por
 * defecto) o «Solo para mí»; los demás solo guardan reservas para sí. Las piezas viven en
 * `form/`.
 */
export function BookingFormScreen({ tripId, bookingId }: { tripId: string; bookingId?: string }) {
  if (bookingId !== undefined) {
    return (
      <WithBooking tripId={tripId} bookingId={bookingId}>
        {(trip, booking) => <Form trip={trip} booking={booking} />}
      </WithBooking>
    );
  }
  return <WithTrip tripId={tripId}>{(trip) => <Form trip={trip} />}</WithTrip>;
}

function Form({ trip, booking }: { trip: Trip; booking?: Booking }) {
  const { t } = useTranslation();
  const router = useRouter();
  const save = useSaveBooking(trip.id);
  const remove = useDeleteBooking(trip.id, booking?.id ?? "");
  const shareable = canShareWithGroup(trip);
  const attachments = useAttachments(booking);

  const [bookingId] = useState(() => booking?.id ?? uuidv7());
  // Tras un primer guardado (aunque fallen los ficheros) se edita: repetir no la duplica.
  const [existing, setExisting] = useState(booking !== undefined);
  const [kind, setKind] = useState<BookingKind>(booking?.kind ?? "flight");
  const [title, setTitle] = useState(booking?.title ?? "");
  const [start, setStart] = useState({
    date: toInputDate(booking?.startDate ?? trip.startDate),
    time: booking?.startTime ?? "",
  });
  const [end, setEnd] = useState({
    date: booking?.endDate == null ? "" : toInputDate(booking.endDate),
    time: booking?.endTime ?? "",
  });
  const [locator, setLocator] = useState(booking?.locator ?? "");
  const [priceText, setPriceText] = useState(
    booking?.price == null ? "" : formatAmount(booking.price),
  );
  const [currency, setCurrency] = useState<Currency>(booking?.price?.currency ?? trip.currency);
  const [notes, setNotes] = useState(booking?.notes ?? "");
  const [visibility, setVisibility] = useState<BookingVisibility>(
    booking?.visibility ?? (shareable ? "group" : "private"),
  );
  const [errors, setErrors] = useState<BookingErrors>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Una reserva del grupo que ya era del grupo se puede seguir guardando así.
  const groupAllowed = shareable || booking?.visibility === "group";
  // La reserva de otra persona no se puede hacer privada (el servidor responde 403).
  const privateAllowed = booking === undefined || booking.mine;

  async function submit() {
    const { fields, errors: found } = validateBooking(
      {
        kind,
        title,
        dateText: start.date,
        timeText: start.time,
        endDateText: end.date,
        endTimeText: end.time,
        locator,
        priceText,
        currency,
        notes,
        code: attachments.code,
        visibility,
        groupAllowed,
      },
      t,
    );
    setErrors(found);
    if (fields === null) return;
    setBusy(true);
    setError(null);
    const result = await save({
      bookingId,
      fields,
      existing,
      upload: attachments.files.flatMap(({ id, file }) =>
        file === undefined ? [] : [{ id, file }],
      ),
      remove: attachments.removed,
    });
    if (!result.ok) {
      if (result.step === "files") {
        setExisting(true);
        setError(
          result.status === 413
            ? t("cartera.form.fileTooLarge")
            : result.status === 415
              ? t("cartera.form.wrongType")
              : result.code === "TOO_MANY_FILES"
                ? t("cartera.form.tooManyFiles")
                : t("cartera.form.filesError"),
        );
      } else {
        setError(
          result.status === 0
            ? t("cartera.form.offline")
            : result.status === 403
              ? t("cartera.form.forbidden")
              : t("cartera.form.saveError"),
        );
      }
      setBusy(false);
      return;
    }
    router.dismissTo(
      booking === undefined
        ? `/viajes/${trip.id}/cartera`
        : `/viajes/${trip.id}/reserva/${booking.id}`,
    );
  }

  async function deleteBooking() {
    setBusy(true);
    setError(null);
    const result = await remove();
    if (!result.ok && result.status !== 404) {
      setError(t("cartera.form.deleteError"));
      setBusy(false);
      return;
    }
    router.dismissTo(`/viajes/${trip.id}/cartera`);
  }

  return (
    <TripScreen
      label={booking === undefined ? t("cartera.form.labelNew") : t("cartera.form.labelEdit")}
      gap={spacing.md}
      footer={
        <FormFooter
          error={error}
          busy={busy}
          editing={booking !== undefined}
          onSave={() => {
            void submit();
          }}
          onDelete={() => {
            void deleteBooking();
          }}
        />
      }
    >
      <KindChips value={kind} onChange={setKind} />
      <TextField
        label={t("cartera.form.title")}
        value={title}
        onChangeText={setTitle}
        maxLength={80}
        error={errors.title}
      />
      <WhenFields
        start={start}
        end={end}
        onStartChange={setStart}
        onEndChange={setEnd}
        startError={errors.date}
        endError={errors.end}
      />
      <TextField
        label={t("cartera.form.locator")}
        value={locator}
        onChangeText={setLocator}
        maxLength={40}
        autoCapitalize="characters"
      />
      <TextField
        label={t("cartera.form.price")}
        value={priceText}
        onChangeText={setPriceText}
        placeholder={t("cartera.form.optional")}
        keyboardType="decimal-pad"
        hint={t("cartera.form.priceHint")}
        error={errors.price}
      />
      {priceText.trim() === "" ? null : (
        <CurrencyPicker
          label={t("cartera.form.currency")}
          value={currency}
          pinned={trip.currency}
          onChange={setCurrency}
        />
      )}
      <TextField
        label={t("cartera.form.notes")}
        value={notes}
        onChangeText={setNotes}
        placeholder={t("cartera.form.notesHint")}
        maxLength={500}
        multiline
      />
      <FilesSection attachments={attachments} />
      <VisibilitySection
        value={visibility}
        groupAllowed={groupAllowed}
        privateAllowed={privateAllowed}
        onChange={setVisibility}
      />
    </TripScreen>
  );
}
