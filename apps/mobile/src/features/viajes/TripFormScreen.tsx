import { zodResolver } from "@hookform/resolvers/zod";
import { daysBetween } from "@app/shared";
import { Button } from "@app/ui";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { z } from "zod";
import { FieldError, FormTextField } from "../identidad";
import type { Place, Trip, TripPatch } from "./api";
import { DateField } from "./DateField";
import { DestinationPicker } from "./DestinationPicker";
import { listDays } from "./tripDates";
import { TripFrame, WithTrip } from "./ui";
import { useCreateTrip, useUpdateTrip } from "./useTrips";
import { uuidv7 } from "./uuid";

const MAX_DAYS = 90;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

// Los mensajes de error son claves de `viajes.form.*`: el formulario las traduce.
const schema = z
  .object({
    name: z.string().trim().min(1, "nameInvalid").max(80, "nameInvalid"),
    // `z.any` y no `z.custom`: este no aborta, así el error de fechas sale a la vez que el del destino.
    destination: z
      .any()
      .refine((value) => typeof value === "object" && value !== null, "destinationRequired")
      .transform((value) => value as Place),
    startDate: z
      .string()
      .trim()
      .pipe(z.iso.date({ error: "dateInvalid" })),
    endDate: z
      .string()
      .trim()
      .pipe(z.iso.date({ error: "dateInvalid" })),
  })
  .check((ctx) => {
    const { startDate, endDate } = ctx.value;
    // Solo se comparan fechas bien escritas; las demás ya llevan su propio error.
    if (!DATE.test(startDate.trim()) || !DATE.test(endDate.trim())) return;
    const days = daysBetween(startDate.trim(), endDate.trim()) + 1;
    if (days < 1) {
      ctx.issues.push({
        code: "custom",
        input: endDate,
        path: ["endDate"],
        message: "endBeforeStart",
      });
    } else if (days > MAX_DAYS) {
      ctx.issues.push({ code: "custom", input: endDate, path: ["endDate"], message: "tooLong" });
    }
  });
type Input = z.input<typeof schema>;
type Output = z.output<typeof schema>;

const samePlace = (a: Place, b: Place) =>
  a.name === b.name &&
  a.address === b.address &&
  a.lat === b.lat &&
  a.lng === b.lng &&
  a.source === b.source &&
  a.ref === b.ref;

/** Crear un viaje, o editar el de `tripId`. */
export function TripFormScreen({ tripId }: { tripId?: string }) {
  if (tripId === undefined) return <TripForm />;
  return <WithTrip tripId={tripId}>{(trip) => <TripForm trip={trip} />}</WithTrip>;
}

function TripForm({ trip }: { trip?: Trip }) {
  const { t } = useTranslation();
  const router = useRouter();
  const create = useCreateTrip();
  const update = useUpdateTrip(trip?.id ?? "");
  // El mismo `id` en cada intento: si el envío se repite, la API no duplica el viaje.
  const [newId] = useState(uuidv7);
  const [formError, setFormError] = useState<string | null>(null);
  const {
    control,
    handleSubmit,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<Input, unknown, Output>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: trip?.name ?? "",
      destination: trip?.destination,
      startDate: trip?.startDate ?? "",
      endDate: trip?.endDate ?? "",
    },
  });
  const startDate = watch("startDate");
  const message = (error: { message?: string } | undefined) =>
    error?.message === undefined ? undefined : t(`viajes.form.${error.message as "nameInvalid"}`);

  const submit = handleSubmit(async (values) => {
    setFormError(null);
    if (trip === undefined) {
      const result = await create({ id: newId, ...values });
      if (!result.ok) {
        setFormError(t("viajes.form.saveError"));
        return;
      }
      // Sale de «Nuevo viaje»: atrás desde la ficha vuelve a Mis viajes.
      if (router.canDismiss()) router.dismissAll();
      router.replace(`/viajes/${result.data.id}/ficha`);
      return;
    }
    // Solo lo que cambió: mover el viaje sin tocar el destino no lo manda.
    const patch: TripPatch = {};
    if (values.name !== trip.name) patch.name = values.name;
    if (!samePlace(values.destination, trip.destination)) patch.destination = values.destination;
    if (values.startDate !== trip.startDate) patch.startDate = values.startDate;
    if (values.endDate !== trip.endDate) patch.endDate = values.endDate;
    if (Object.keys(patch).length === 0) {
      router.back();
      return;
    }
    const result = await update(patch);
    if (result.ok) {
      router.back();
      return;
    }
    const days = result.details?.["days"];
    if (result.code === "TRIP_DAYS_HAVE_STOPS" && Array.isArray(days)) {
      setFormError(
        t("viajes.form.daysHaveStops", { count: days.length, days: listDays(days as number[]) }),
      );
    } else {
      setFormError(t("viajes.form.saveError"));
    }
  });

  return (
    <TripFrame
      title={t(trip === undefined ? "viajes.form.createTitle" : "viajes.form.editTitle")}
      exitLabel={t("viajes.form.cancel")}
      onExit={() => {
        router.back();
      }}
    >
      <FormTextField
        control={control}
        name="name"
        label={t("viajes.form.name")}
        errorMessage={message(errors.name)}
      />
      <Controller
        control={control}
        name="destination"
        render={({ field }) => (
          <DestinationPicker
            value={field.value as Place | undefined}
            onChange={field.onChange}
            error={message(errors.destination)}
          />
        )}
      />
      <Controller
        control={control}
        name="startDate"
        render={({ field }) => (
          <DateField
            label={t("viajes.form.start")}
            placeholder={t("viajes.form.pickDate")}
            value={field.value}
            onChange={field.onChange}
            error={message(errors.startDate)}
          />
        )}
      />
      <Controller
        control={control}
        name="endDate"
        render={({ field }) => (
          <DateField
            label={t("viajes.form.end")}
            placeholder={t("viajes.form.pickDate")}
            value={field.value}
            onChange={field.onChange}
            minimum={startDate}
            error={message(errors.endDate)}
          />
        )}
      />
      {formError !== null ? <FieldError message={formError} /> : null}
      <Button
        label={t("viajes.form.submit")}
        disabled={isSubmitting}
        onPress={() => {
          void submit();
        }}
      />
    </TripFrame>
  );
}
