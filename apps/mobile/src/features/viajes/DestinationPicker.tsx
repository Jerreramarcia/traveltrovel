import { colors, fonts, radius, spacing } from "@app/ui";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text as NativeText, View } from "react-native";
import { FieldError, TextAction, TextField } from "../identidad";
import type { Place } from "./api";
import { ApiFailure, useSearchPlaces } from "./useTrips";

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
};

/** Un sitio buscado por nombre, con la atribución obligatoria de OpenStreetMap y Photon. */
export function DestinationPicker({
  value,
  onChange,
  error,
  near,
  label,
  hint,
}: DestinationPickerProps) {
  const { t } = useTranslation();
  const fieldLabel = label ?? t("viajes.form.destination");
  const [text, setText] = useState("");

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
        hint={hint ?? t("viajes.picker.search")}
        value={text}
        onChangeText={setText}
        error={error}
      />
      <SearchResults
        query={text}
        {...(near === undefined ? {} : { near })}
        onPick={(place) => {
          setText("");
          onChange(place);
        }}
      />
    </View>
  );
}

/** Resultados de buscar `query` (desde 3 caracteres) con la atribución obligatoria. */
export function SearchResults({
  query,
  near,
  onPick,
}: {
  query: string;
  near?: { lat: number; lng: number };
  onPick: (place: Place) => void;
}) {
  const { t } = useTranslation();
  const search = useSearchPlaces(query, near);
  return (
    <>
      {query.trim().length >= 3 ? (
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
                style={styles.result}
              >
                <NativeText style={styles.placeName}>{place.name}</NativeText>
                {place.address !== null ? (
                  <NativeText style={styles.placeAddress}>{place.address}</NativeText>
                ) : null}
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
  field: { gap: spacing.xs },
  label: { fontFamily: fonts.body, fontSize: 14, fontWeight: "600", color: colors.text },
  chosen: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.accent,
    backgroundColor: colors.accentLight,
  },
  rowText: { flex: 1 },
  results: { gap: spacing.xs },
  result: {
    minHeight: 48,
    justifyContent: "center",
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: "#FFFFFF",
  },
  placeName: { fontFamily: fonts.body, fontSize: 15, fontWeight: "600", color: colors.text },
  placeAddress: { fontFamily: fonts.body, fontSize: 13, color: colors.textSecondary },
  attribution: { fontFamily: fonts.body, fontSize: 12, color: colors.textSecondary },
});
