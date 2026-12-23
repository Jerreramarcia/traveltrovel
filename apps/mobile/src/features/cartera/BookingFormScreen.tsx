import {
  BOOKING_FILE_MAX_BYTES,
  BOOKING_FILE_TYPES,
  BOOKING_KINDS,
  BOOKING_MAX_FILES,
} from "@app/contracts/schemas";
import { type Currency, formatAmount, parseAmount } from "@app/shared";
import {
  borderWidth,
  Button,
  colors,
  controlHeight,
  hitSlopTo44,
  Icon,
  iconSize,
  radius,
  spacing,
  typography,
} from "@app/ui";
import * as DocumentPicker from "expo-document-picker";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import { useRouter } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text as NativeText, View } from "react-native";
import { CurrencyPicker, FieldError, RadioRow, TextAction, TextField } from "../../ui";
import { type Trip, TripScreen, uuidv7, WithTrip } from "../viajes";
import type {
  Booking,
  BookingCode,
  BookingFields,
  BookingFileType,
  BookingKind,
  BookingVisibility,
  LocalFile,
} from "./api";
import { fromInputDate, fromInputTime, toInputDate } from "./bookingDates";
import { kindLabel, SectionLabel } from "./parts";
import { readCodeFromImage } from "./readCode";
import { canShareWithGroup } from "./roles";
import { useDeleteBooking, useSaveBooking } from "./useBookings";
import { WithBooking } from "./WithBooking";

/** Calidad del JPEG que se sube: se vuelve a codificar para quitar los metadatos (ubicación). */
const JPEG_QUALITY = 0.9;

/**
 * «Añadir reserva» y su edición: tipo, título, cuándo, localizador, precio, notas, ficheros y
 * quién la ve. Al adjuntar una imagen se intenta leer su código (QR, Aztec, PDF417); si no se
 * lee, la reserva se guarda sin código. Organizador y viajero eligen «Para todo el grupo» (por
 * defecto) o «Solo para mí»; los demás solo guardan reservas para sí.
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

/** Fichero del formulario: uno ya subido o uno nuevo (`file`), con su id del cliente. */
type FormFile = { id: string; label: string; type: BookingFileType; file?: LocalFile };

type CodeNotice = "read" | "none" | null;

const isFileType = (type: string | undefined): type is BookingFileType =>
  (BOOKING_FILE_TYPES as readonly string[]).includes(type ?? "");

function Form({ trip, booking }: { trip: Trip; booking?: Booking }) {
  const { t } = useTranslation();
  const router = useRouter();
  const save = useSaveBooking(trip.id);
  const remove = useDeleteBooking(trip.id, booking?.id ?? "");
  const shareable = canShareWithGroup(trip);

  const [bookingId] = useState(() => booking?.id ?? uuidv7());
  // Tras un primer guardado (aunque fallen los ficheros) se edita: repetir no la duplica.
  const [existing, setExisting] = useState(booking !== undefined);
  const [kind, setKind] = useState<BookingKind>(booking?.kind ?? "flight");
  const [title, setTitle] = useState(booking?.title ?? "");
  const [dateText, setDateText] = useState(toInputDate(booking?.startDate ?? trip.startDate));
  const [timeText, setTimeText] = useState(booking?.startTime ?? "");
  const [endDateText, setEndDateText] = useState(
    booking?.endDate == null ? "" : toInputDate(booking.endDate),
  );
  const [endTimeText, setEndTimeText] = useState(booking?.endTime ?? "");
  const [locator, setLocator] = useState(booking?.locator ?? "");
  const [priceText, setPriceText] = useState(
    booking?.price == null ? "" : formatAmount(booking.price),
  );
  const [currency, setCurrency] = useState<Currency>(booking?.price?.currency ?? trip.currency);
  const [notes, setNotes] = useState(booking?.notes ?? "");
  const [visibility, setVisibility] = useState<BookingVisibility>(
    booking?.visibility ?? (shareable ? "group" : "private"),
  );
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
  const [errors, setErrors] = useState<Partial<Record<"title" | "date" | "end" | "price", string>>>(
    {},
  );
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Una reserva del grupo que ya era del grupo se puede seguir guardando así.
  const groupAllowed = shareable || booking?.visibility === "group";
  // La reserva de otra persona no se puede hacer privada (el servidor responde 403).
  const privateAllowed = booking === undefined || booking.mine;
  const roomForFiles = files.length < BOOKING_MAX_FILES;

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

  /** Los campos listos para la API, o `null` con los errores pintados. */
  function validate(): BookingFields | null {
    const next: typeof errors = {};
    const trimmed = title.trim();
    if (trimmed === "") next.title = t("cartera.form.titleRequired");
    const startDate = fromInputDate(dateText);
    const startTime = timeText.trim() === "" ? null : fromInputTime(timeText);
    if (startDate === null) next.date = t("cartera.form.dateInvalid");
    else if (startTime === null && timeText.trim() !== "") {
      next.date = t("cartera.form.timeInvalid");
    }
    const endDate = endDateText.trim() === "" ? null : fromInputDate(endDateText);
    const endTime = endTimeText.trim() === "" ? null : fromInputTime(endTimeText);
    if (endDate === null && endDateText.trim() !== "") next.end = t("cartera.form.dateInvalid");
    else if (endTime === null && endTimeText.trim() !== "") {
      next.end = t("cartera.form.timeInvalid");
    } else if (endDate !== null && startDate !== null && endDate < startDate) {
      next.end = t("cartera.form.endBeforeStart");
    }
    const amountMinor = priceText.trim() === "" ? null : parseAmount(priceText, currency);
    if (amountMinor === null && priceText.trim() !== "") {
      next.price = t("cartera.form.priceInvalid");
    }
    setErrors(next);
    if (Object.keys(next).length > 0 || startDate === null) return null;
    return {
      kind,
      title: trimmed,
      startDate,
      startTime,
      endDate,
      endTime,
      locator: locator.trim() === "" ? null : locator.trim(),
      notes: notes.trim() === "" ? null : notes.trim(),
      price: amountMinor === null ? null : { amountMinor, currency },
      code,
      visibility: groupAllowed ? visibility : "private",
    };
  }

  async function submit() {
    const fields = validate();
    if (fields === null) return;
    setBusy(true);
    setError(null);
    const result = await save({
      bookingId,
      fields,
      existing,
      upload: files.flatMap(({ id, file }) => (file === undefined ? [] : [{ id, file }])),
      remove: removed,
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
        <>
          {error !== null ? <FieldError message={error} /> : null}
          <Button
            label={t("cartera.form.save")}
            loading={busy}
            onPress={() => {
              void submit();
            }}
          />
          {booking === undefined ? null : confirmDelete ? (
            <>
              <NativeText style={styles.hint}>{t("cartera.form.deleteWarning")}</NativeText>
              <Button
                label={t("cartera.form.deleteConfirm")}
                variant="danger"
                disabled={busy}
                onPress={() => {
                  void deleteBooking();
                }}
              />
            </>
          ) : (
            <Button
              label={t("cartera.form.delete")}
              variant="text"
              onPress={() => {
                setConfirmDelete(true);
              }}
            />
          )}
        </>
      }
    >
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel={t("cartera.form.kind")}
        style={styles.chips}
      >
        {BOOKING_KINDS.map((option) => (
          <Pressable
            key={option}
            accessibilityRole="radio"
            accessibilityLabel={kindLabel(t, option)}
            accessibilityState={{ checked: kind === option, selected: kind === option }}
            onPress={() => {
              setKind(option);
            }}
            style={[styles.chip, kind === option && styles.chipSelected]}
          >
            <NativeText style={[styles.chipText, kind === option && styles.chipTextSelected]}>
              {kindLabel(t, option)}
            </NativeText>
          </Pressable>
        ))}
      </View>
      <TextField
        label={t("cartera.form.title")}
        value={title}
        onChangeText={setTitle}
        maxLength={80}
        error={errors.title}
      />
      <View style={styles.pair}>
        <View style={styles.pairField}>
          <TextField
            label={t("cartera.form.date")}
            value={dateText}
            onChangeText={setDateText}
            placeholder={t("cartera.form.dateHint")}
            keyboardType="numbers-and-punctuation"
          />
        </View>
        <View style={styles.pairField}>
          <TextField
            label={t("cartera.form.time")}
            value={timeText}
            onChangeText={setTimeText}
            placeholder={t("cartera.form.timeHint")}
            keyboardType="numbers-and-punctuation"
          />
        </View>
      </View>
      {errors.date === undefined ? null : <FieldError message={errors.date} />}
      <View style={styles.pair}>
        <View style={styles.pairField}>
          <TextField
            label={t("cartera.form.endDate")}
            value={endDateText}
            onChangeText={setEndDateText}
            placeholder={t("cartera.form.optional")}
            keyboardType="numbers-and-punctuation"
          />
        </View>
        <View style={styles.pairField}>
          <TextField
            label={t("cartera.form.endTime")}
            value={endTimeText}
            onChangeText={setEndTimeText}
            placeholder={t("cartera.form.optional")}
            keyboardType="numbers-and-punctuation"
          />
        </View>
      </View>
      {errors.end === undefined ? null : <FieldError message={errors.end} />}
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
      <View style={styles.section}>
        <SectionLabel text={t("cartera.form.files").toUpperCase()} />
        <NativeText style={styles.hint}>
          {t("cartera.form.filesHint", { count: BOOKING_MAX_FILES })}
        </NativeText>
        {files.map((file) => (
          <View key={file.id} style={styles.file}>
            <Icon
              name={file.type === "application/pdf" ? "file" : "image"}
              size={iconSize.row}
              color={colors.accent}
            />
            <NativeText numberOfLines={1} style={styles.fileName}>
              {file.label}
            </NativeText>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("cartera.form.removeFile", { name: file.label })}
              onPress={() => {
                removeFile(file);
              }}
              hitSlop={hitSlopTo44(iconSize.row)}
            >
              <Icon name="close" size={iconSize.row} color={colors.textSecondary} />
            </Pressable>
          </View>
        ))}
        {code === null ? null : (
          <View style={styles.code}>
            <NativeText style={styles.codeText}>
              {code.format === "other"
                ? t("cartera.form.codeReadOther")
                : t("cartera.form.codeRead", {
                    format: t(`cartera.form.codeFormats.${code.format}`),
                  })}
            </NativeText>
            <TextAction
              size="small"
              label={t("cartera.form.removeCode")}
              onPress={() => {
                setCode(null);
                setCodeNotice(null);
              }}
            />
          </View>
        )}
        {code === null && codeNotice === "none" ? (
          <NativeText style={styles.hint}>{t("cartera.form.codeNone")}</NativeText>
        ) : null}
        {fileError === null ? null : <FieldError message={fileError} />}
        {roomForFiles ? (
          <View style={styles.attach}>
            <AttachButton
              icon="image"
              label={t("cartera.form.addPhoto")}
              onPress={() => {
                void pickPhoto();
              }}
            />
            <AttachButton
              icon="file"
              label={t("cartera.form.addPdf")}
              onPress={() => {
                void pickDocument();
              }}
            />
          </View>
        ) : null}
      </View>
      <View accessibilityRole="radiogroup" style={styles.section}>
        <SectionLabel text={t("cartera.form.visibility").toUpperCase()} />
        {groupAllowed ? (
          <RadioRow
            label={t("cartera.form.group")}
            checked={visibility === "group"}
            onPress={() => {
              setVisibility("group");
            }}
          />
        ) : null}
        {privateAllowed ? (
          <RadioRow
            label={t("cartera.form.private")}
            checked={!groupAllowed || visibility === "private"}
            onPress={() => {
              setVisibility("private");
            }}
          />
        ) : null}
        {groupAllowed ? null : (
          <NativeText style={styles.hint}>{t("cartera.form.privateOnly")}</NativeText>
        )}
      </View>
    </TripScreen>
  );
}

function AttachButton({
  icon,
  label,
  onPress,
}: {
  icon: "image" | "file";
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={styles.attachButton}
    >
      <Icon name={icon} size={iconSize.text} color={colors.textBody} />
      <NativeText style={styles.attachText}>{label}</NativeText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  chip: {
    minHeight: controlHeight.min,
    justifyContent: "center",
    paddingHorizontal: spacing.lg,
    borderRadius: radius.pill,
    borderWidth: borderWidth.thin,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  chipSelected: { backgroundColor: colors.text, borderColor: colors.text },
  chipText: { ...typography.bodyStrong, color: colors.text },
  chipTextSelected: { color: colors.white },
  pair: { flexDirection: "row", gap: spacing.md },
  pairField: { flex: 1 },
  section: { gap: spacing.sm },
  hint: { ...typography.caption, color: colors.textSecondary },
  file: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    minHeight: controlHeight.row,
    paddingHorizontal: spacing.md2,
    borderRadius: radius.sm,
    backgroundColor: colors.white,
  },
  fileName: { ...typography.rowTitle, color: colors.text, flex: 1 },
  code: {
    gap: spacing.xs,
    alignItems: "flex-start",
    padding: spacing.md,
    borderRadius: radius.sm,
    backgroundColor: colors.accentTint,
  },
  codeText: { ...typography.label, color: colors.accentDark },
  attach: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  attachButton: {
    flexGrow: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    minHeight: 52,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.sm,
    borderWidth: borderWidth.strong,
    borderStyle: "dashed",
    borderColor: colors.borderInput,
  },
  attachText: { ...typography.label, color: colors.textBody },
});
