import { Button, colors, spacing, typography } from "@app/ui";
import * as Clipboard from "../../lib/clipboard";
import { useRouter } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text as NativeText, View } from "react-native";
import { FieldError, TextAction, TextField } from "../identidad";
import { resolvePlaceLink, type Place, type Trip } from "./api";
import { SearchButton, SearchResults, useSubmittedSearch } from "./DestinationPicker";
import { StopForm } from "./StopForm";
import { ChipAction, PlaceCard, TripScreen, WithTrip } from "./ui";

type Outcome = "unrecognized" | "rateLimited" | "unavailable";

/** Añadir un sitio pegando un enlace de Google Maps o de Apple Maps. */
export function PasteLinkScreen({ tripId, day }: { tripId: string; day: number }) {
  return <WithTrip tripId={tripId}>{(trip) => <PasteLink trip={trip} day={day} />}</WithTrip>;
}

function PasteLink({ trip, day }: { trip: Trip; day: number }) {
  const { t } = useTranslation();
  const router = useRouter();
  const {
    text,
    submitted,
    query,
    canSubmit,
    onChangeText: setText,
    submit,
  } = useSubmittedSearch({ lat: trip.destination.lat, lng: trip.destination.lng });
  const [busy, setBusy] = useState(false);
  const [found, setFound] = useState<Place | null>(null);
  const [chosen, setChosen] = useState<Place | null>(null);
  const [failure, setFailure] = useState<Outcome | null>(null);
  const base = `/viajes/${trip.id}`;
  // Un enlace va a `enlace`; una dirección o un nombre escritos, a la búsqueda de sitios.
  const isLink = /^https?:\/\//i.test(text.trim());
  const initialDay = Math.min(Math.max(day, 1), trip.dayCount);

  const search = async () => {
    setBusy(true);
    setFound(null);
    setFailure(null);
    // El enlace no se guarda ni se registra: solo viaja a nuestra API.
    const result = await resolvePlaceLink(text.trim());
    setBusy(false);
    if (result.ok) setFound(result.data.place);
    else if (result.code === "PLACE_LINK_UNRECOGNIZED") setFailure("unrecognized");
    else setFailure(result.status === 429 ? "rateLimited" : "unavailable");
  };

  // Solo se lee el portapapeles cuando la persona pulsa el botón.
  const paste = async () => {
    const pasted = await Clipboard.getStringAsync();
    setText(pasted.trim());
    setFound(null);
    setFailure(null);
  };

  const adjustOnMap = (place?: Place) => {
    const point = place === undefined ? "" : `&lat=${String(place.lat)}&lng=${String(place.lng)}`;
    router.push(`${base}/sitio-mapa?dia=${String(initialDay)}${point}`);
  };

  return (
    <TripScreen
      label={t("viajes.addPlace.title")}
      title={t("viajes.pasteLink.title")}
      subtitle={t("viajes.pasteLink.subtitle")}
      gap={spacing.md2}
      {...(chosen === null && found !== null
        ? {
            footer: (
              <Button
                label={t("viajes.pasteLink.use")}
                onPress={() => {
                  setChosen(found);
                }}
              />
            ),
          }
        : {})}
    >
      {chosen !== null ? (
        <>
          <PlaceCard place={chosen} />
          <StopForm
            trip={trip}
            place={chosen}
            initialDay={initialDay}
            onSaved={() => {
              router.dismissTo(`${base}/itinerario`);
            }}
          />
        </>
      ) : (
        <>
          <TextField
            icon="link"
            label={t("viajes.pasteLink.field")}
            value={text}
            onChangeText={(value) => {
              setText(value);
              setFound(null);
              setFailure(null);
            }}
            returnKeyType="search"
            onSubmitEditing={() => {
              if (isLink) void search();
              else submit();
            }}
            autoCapitalize="none"
          />
          <ChipAction
            variant="outline"
            icon="clipboard"
            label={t("viajes.pasteLink.paste")}
            onPress={() => {
              void paste();
            }}
          />
          {isLink ? (
            <Button
              label={t(busy ? "viajes.pasteLink.searching" : "viajes.pasteLink.search")}
              disabled={busy}
              onPress={() => {
                void search();
              }}
            />
          ) : (
            <>
              <SearchButton onPress={submit} disabled={!canSubmit} />
              <SearchResults term={submitted} search={query} tile onPick={setChosen} />
            </>
          )}
          {failure !== null ? <FieldError message={t(`viajes.pasteLink.${failure}`)} /> : null}
          {failure === "unrecognized" ? (
            <TextAction
              label={t("viajes.pasteLink.adjust")}
              onPress={() => {
                adjustOnMap();
              }}
            />
          ) : null}
          {found !== null ? (
            <View style={styles.found}>
              <NativeText style={styles.foundTitle}>{t("viajes.pasteLink.found")}</NativeText>
              <PlaceCard place={found} />
              <View style={styles.notThis}>
                <NativeText style={styles.notThisText}>{t("viajes.pasteLink.notThis")}</NativeText>
                <TextAction
                  size="label"
                  label={t("viajes.pasteLink.adjust")}
                  onPress={() => {
                    adjustOnMap(found);
                  }}
                />
              </View>
            </View>
          ) : null}
        </>
      )}
    </TripScreen>
  );
}

const styles = StyleSheet.create({
  found: { gap: spacing.sm },
  foundTitle: { ...typography.labelSmall, color: colors.text },
  notThis: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: spacing.xs },
  notThisText: { ...typography.label, color: colors.textSecondary },
});
