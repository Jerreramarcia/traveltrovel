import { borderWidth, Button, colors, controlHeight, radius, spacing, typography } from "@app/ui";
import type { UseQueryResult } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text as NativeText, View } from "react-native";
import { FieldError, TextAction, TextField } from "../identidad";
import type { Place } from "./api";
import { PlaceRow } from "./ui";
import { ApiFailure, SEARCH_MIN_CHARS, useSearchPlaces } from "./useTrips";

type DestinationPickerProps = {
  value: Place | undefined;
  onChange: (place: Place | undefined) => void;
  /** Mensaje de error ya traducido (p. ej. «Elige un destino»). */
  error?: string | undefined;
  /** Sesga la búsqueda hacia un punto (al añadir paradas, el destino del viaje). */
  near?: { lat: number; lng: number };
  /** Nombre del campo; por omisión «Destino». */
  label?: string;
  hint?: string;
  /** Icono del campo de búsqueda y resultados con el recuadro de ubicación (añadir sitio). */
  place?: boolean;
};

/**
 * Texto escrito y término enviado. La búsqueda solo se lanza al enviar (botón «Buscar» o Intro),
 * nunca al teclear: la política de Nominatim no admite autocompletado. Los resultados se quedan
 * hasta el siguiente envío o hasta vaciar el texto.
 */
export function useSubmittedSearch(near?: { lat: number; lng: number }) {
  const [text, setText] = useState("");
  const [submitted, setSubmitted] = useState("");
  const query = useSearchPlaces(submitted, near);
  const canSubmit = text.trim().length >= SEARCH_MIN_CHARS;
  return {
    text,
    submitted,
    query,
    canSubmit,
    onChangeText: (value: string) => {
      setText(value);
      if (value.trim() === "") setSubmitted("");
    },
    submit: () => {
      if (!canSubmit) return;
      const term = text.trim();
      // El mismo término tras un error no cambia la clave de la consulta: se repite a mano.
      if (term === submitted && query.isError) void query.refetch();
      else setSubmitted(term);
    },
    reset: () => {
      setText("");
      setSubmitted("");
    },
  };
}

/** Botón «Buscar» de la búsqueda de sitios. */
export function SearchButton({ onPress, disabled }: { onPress: () => void; disabled: boolean }) {
  const { t } = useTranslation();
  return (
    <Button
      label={t("viajes.picker.submit")}
      variant="secondary"
      disabled={disabled}
      onPress={onPress}
    />
  );
}

/** Un sitio buscado por nombre, con la atribución obligatoria de OpenStreetMap y Nominatim. */
export function DestinationPicker({
  value,
  onChange,
  error,
  near,
  label,
  hint,
  place: placeStyle = false,
}: DestinationPickerProps) {
  const { t } = useTranslation();
  const fieldLabel = label ?? t("viajes.form.destination");
  const search = useSubmittedSearch(near);

  if (value !== undefined) {
    return (
      <View style={styles.field}>
        <NativeText style={styles.label}>{fieldLabel}</NativeText>
        <View style={styles.chosen}>
          <View style={styles.rowText}>
            <NativeText style={styles.placeName}>{value.name}</NativeText>
            {value.address !== null ? (
              <NativeText style={styles.placeAddress}>{value.address}</NativeText>
            ) : null}
          </View>
          <TextAction
            label={t("viajes.picker.change")}
            onPress={() => {
              onChange(undefined);
            }}
          />
        </View>
      </View>
    );
  }

  return (
    <View style={styles.field}>
      <TextField
        label={fieldLabel}
        {...(placeStyle ? { icon: "search" as const } : {})}
        hint={hint ?? t("viajes.picker.search")}
        value={search.text}
        onChangeText={search.onChangeText}
        returnKeyType="search"
        onSubmitEditing={search.submit}
        error={error}
      />
      <SearchButton onPress={search.submit} disabled={!search.canSubmit} />
      <SearchResults
        term={search.submitted}
        search={search.query}
        tile={placeStyle}
        onPick={(place) => {
          search.reset();
          onChange(place);
        }}
      />
    </View>
  );
}

/** Resultados de buscar el término ya enviado (desde 3 caracteres) con la atribución obligatoria. */
export function SearchResults({
  term,
  search,
  onPick,
  tile = false,
}: {
  term: string;
  search: UseQueryResult<Place[]>;
  onPick: (place: Place) => void;
  /** Cada resultado con el recuadro de ubicación del boceto «Añadir sitio». */
  tile?: boolean;
}) {
  const { t } = useTranslation();
  return (
    <>
      {term.trim().length >= SEARCH_MIN_CHARS ? (
        <View style={styles.results}>
          {search.isError ? (
            <FieldError message={t(failureKey(search.error))} />
          ) : search.data === undefined ? (
            <NativeText style={styles.placeAddress}>{t("viajes.picker.searching")}</NativeText>
          ) : search.data.length === 0 ? (
            <NativeText style={styles.placeAddress}>{t("viajes.picker.none")}</NativeText>
          ) : (
            search.data.map((place) => (
              <Pressable
                key={`${place.ref ?? ""}${String(place.lat)}${String(place.lng)}`}
                accessibilityRole="button"
                accessibilityLabel={
                  place.address?.startsWith(place.name) === true
                    ? place.address
                    : [place.name, place.address].filter(Boolean).join(", ")
                }
                onPress={() => {
                  onPick(place);
                }}
                style={tile ? undefined : styles.result}
              >
                {tile ? (
                  <PlaceRow place={place} />
                ) : (
                  <>
                    <NativeText style={styles.placeName}>{place.name}</NativeText>
                    {place.address !== null ? (
                      <NativeText style={styles.placeAddress}>{place.address}</NativeText>
                    ) : null}
                  </>
                )}
              </Pressable>
            ))
          )}
        </View>
      ) : null}
      <NativeText style={styles.attribution}>{t("viajes.picker.attribution")}</NativeText>
    </>
  );
}

function failureKey(error: unknown) {
  return error instanceof ApiFailure && error.status === 429
    ? "viajes.picker.rateLimited"
    : "viajes.picker.unavailable";
}

const styles = StyleSheet.create({
  field: { gap: spacing.xs2 },
  label: { ...typography.labelSmall, color: colors.text },
  chosen: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    padding: spacing.md2,
    borderRadius: radius.input,
    borderWidth: borderWidth.thin,
    borderColor: colors.accent,
    backgroundColor: colors.accentLight,
  },
  rowText: { flex: 1 },
  results: { gap: spacing.xs },
  result: {
    minHeight: controlHeight.default,
    justifyContent: "center",
    paddingHorizontal: spacing.md2,
    paddingVertical: spacing.sm,
    borderRadius: radius.input,
    borderWidth: borderWidth.thin,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  placeName: { ...typography.bodyStrong, color: colors.text },
  placeAddress: { ...typography.caption, color: colors.textSecondary },
  attribution: { ...typography.footnote, color: colors.textSecondary },
});
