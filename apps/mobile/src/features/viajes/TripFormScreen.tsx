import { zodResolver } from "@hookform/resolvers/zod";
import type { Currency } from "@app/shared";
import { Button, spacing } from "@app/ui";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { CurrencyPicker, FieldError, FormTextField } from "../../ui";
import { useGoBack } from "../../navigation/useGoBack";
import { useProfile } from "../perfil";
import type { Place, Trip, TripPatch } from "./api";
import { DateRangeField } from "./DateRangeField";
import { DestinationPicker } from "./DestinationPicker";
import { listDays } from "./tripDates";
import { tripFormSchema, type TripFormInput, type TripFormOutput } from "./tripFormSchema";
import { TripScreen, WithTrip } from "./ui";
import { useCreateTrip, useUpdateTrip } from "./useTrips";
import { uuidv7 } from "./uuid";

type Input = TripFormInput;
type Output = TripFormOutput;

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
  const goBack = useGoBack(trip === undefined ? "/mis-viajes" : `/viajes/${trip.id}/ficha`);
  const create = useCreateTrip();
  const update = useUpdateTrip(trip?.id ?? "");
  // El mismo `id` en cada intento: si el envío se repite, la API no duplica el viaje.
  const [newId] = useState(uuidv7);
  const [formError, setFormError] = useState<string | null>(null);
  // Moneda de los gastos: la elegida; si no, la del viaje y, al crear, la del perfil (EUR si aún no cargó).
  const profile = useProfile();
  const [chosenCurrency, setCurrency] = useState<Currency | null>(null);
  const [currencyLocked, setCurrencyLocked] = useState(false);
  const currency = chosenCurrency ?? trip?.currency ?? profile.data?.currency ?? "EUR";
  const {
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<Input, unknown, Output>({
    resolver: zodResolver(tripFormSchema),
    defaultValues: {
      name: trip?.name ?? "",
      destination: trip?.destination,
      startDate: trip?.startDate ?? "",
      endDate: trip?.endDate ?? "",
    },
  });
  const message = (error: { message?: string } | undefined) =>
    error?.message === undefined ? undefined : t(`viajes.form.${error.message as "nameInvalid"}`);

  const submit = handleSubmit(async (values) => {
    setFormError(null);
    if (trip === undefined) {
      const chosen = chosenCurrency ?? profile.data?.currency;
      const result = await create({
        id: newId,
        ...values,
        ...(chosen === undefined ? {} : { currency: chosen }),
      });
      if (!result.ok) {
        setFormError(t("viajes.form.saveError"));
        return;
      }
      // Sale de «Nuevo viaje»: atrás desde el itinerario vuelve a Mis viajes.
      if (router.canDismiss()) router.dismissAll();
      router.replace(`/viajes/${result.data.id}`);
      return;
    }
    // Solo lo que cambió: mover el viaje sin tocar el destino no lo manda.
    const patch: TripPatch = {};
    if (values.name !== trip.name) patch.name = values.name;
    if (!samePlace(values.destination, trip.destination)) patch.destination = values.destination;
    if (values.startDate !== trip.startDate) patch.startDate = values.startDate;
    if (values.endDate !== trip.endDate) patch.endDate = values.endDate;
    if (chosenCurrency !== null && chosenCurrency !== trip.currency)
      patch.currency = chosenCurrency;
    if (Object.keys(patch).length === 0) {
      goBack();
      return;
    }
    const result = await update(patch);
    if (result.ok) {
      goBack();
      return;
    }
    const days = result.details?.["days"];
    if (result.code === "TRIP_CURRENCY_LOCKED") {
      // La moneda se queda como estaba; lo demás se puede reenviar.
      setCurrencyLocked(true);
      setCurrency(null);
    } else if (result.code === "TRIP_DAYS_HAVE_STOPS" && Array.isArray(days)) {
      setFormError(
        t("viajes.form.daysHaveStops", { count: days.length, days: listDays(days as number[]) }),
      );
    } else {
      setFormError(t("viajes.form.saveError"));
    }
  });

  return (
    <TripScreen
      label={t(trip === undefined ? "viajes.form.createTitle" : "viajes.form.editTitle")}
      gap={spacing.md2}
      footer={
        <Button
          label={t("viajes.form.submit")}
          disabled={isSubmitting}
          onPress={() => {
            void submit();
          }}
        />
      }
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
        render={({ field: startField }) => (
          <Controller
            control={control}
            name="endDate"
            render={({ field: endField }) => (
              <DateRangeField
                start={startField.value}
                end={endField.value}
                onChange={(start, end) => {
                  startField.onChange(start);
                  endField.onChange(end);
                }}
                errors={[message(errors.startDate), message(errors.endDate)]}
              />
            )}
          />
        )}
      />
      <CurrencyPicker
        label={t("viajes.form.currency")}
        value={currency}
        onChange={setCurrency}
        {...(profile.data === undefined ? {} : { pinned: profile.data.currency })}
        disabled={currencyLocked}
        {...(currencyLocked ? { hint: t("viajes.form.currencyLocked") } : {})}
      />
      {formError !== null ? <FieldError message={formError} /> : null}
    </TripScreen>
  );
}
