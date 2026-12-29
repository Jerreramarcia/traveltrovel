import { nowInZone } from "@app/shared";
import {
  Button,
  colors,
  coverGradientFor,
  Icon,
  iconSize,
  radius,
  SegmentedTabs,
  spacing,
  typography,
} from "@app/ui";
import { useRouter } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ScrollView, StyleSheet, Text as NativeText, View } from "react-native";
import { useRefetchOnFocus } from "../../lib/refresh";
import { QueryErrorCard } from "../../ui";
import { NeedsNetwork, useIsOnline } from "../sinconexion";
import { formatDateRange, type Trip, TripScreen, weekdayShortDate, WithTrip } from "../viajes";
import { MediaCarousel } from "./MediaCarousel";
import { type DiaryEntry, useDiary } from "./memories";
import { canUploadPhotos } from "./roles";
import { photoItem, useByline, useMediaHeaders, useMediaViewer, videoItem } from "./tripMedia";
import { photoMedia, type TripMedia, videoMedia } from "./useTripMedia";
import { VideoPlayer } from "./VideoPlayer";

// Medidas del boceto DiarioViaje: la foto de cada recuerdo y el círculo de su autor.
const MEDIA_HEIGHT = 200;
const AVATAR = 34;
const ALL = "all";

/**
 * «Diario del viaje» (boceto DiarioViaje): las fotos y vídeos del grupo puestos en su parada y por
 * días, con quién los puso, a qué hora y su nota. «Añadir recuerdo» sale para quien puede subir.
 */
export function DiaryScreen({ tripId }: { tripId: string }) {
  const diary = useDiary(tripId);
  // Se leen aquí y no dentro de `WithTrip`: react-query solo avisa de lo que se ha leído al pintar.
  const { data: entries, isError, isFetchNextPageError, fetchNextPage, refetch } = diary;
  const retry = () => {
    void (isFetchNextPageError ? fetchNextPage() : refetch());
  };
  useRefetchOnFocus(() => refetch({ cancelRefetch: false }));
  return (
    <WithTrip tripId={tripId} refreshable alsoRefresh={[refetch]}>
      {(trip) => <Diary trip={trip} entries={entries} failed={isError} onRetry={retry} />}
    </WithTrip>
  );
}

function Diary({
  trip,
  entries,
  failed,
  onRetry,
}: {
  trip: Trip;
  entries: DiaryEntry[] | undefined;
  failed: boolean;
  onRetry: () => void;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const online = useIsOnline();
  const [filter, setFilter] = useState(ALL);
  const viewer = useMediaViewer(trip.id);

  const shown = (entries ?? []).filter(
    (entry) => filter === ALL || entry.dayNumber === Number(filter),
  );
  // Por día del viaje y, dentro del día, por hora; lo que no tiene día, al final.
  const groups = [...trip.days.map((day) => day.dayNumber), null]
    .map((dayNumber) => ({
      dayNumber,
      entries: shown
        .filter((entry) => entry.dayNumber === dayNumber)
        .map((entry) => ({ entry, time: timeOf(entry, trip.timeZone) }))
        .sort((a, b) => a.time.localeCompare(b.time)),
    }))
    .filter((group) => group.entries.length > 0);

  const title = (dayNumber: number | null) => {
    const day = trip.days.find((candidate) => candidate.dayNumber === dayNumber);
    return day === undefined
      ? t("medios.diary.noDay")
      : t("medios.diary.day", { day: day.dayNumber, date: weekdayShortDate(day.date) });
  };

  return (
    <>
      <TripScreen
        label={`${trip.name} · ${formatDateRange(trip.startDate, trip.endDate).replace(/ \d{4}$/, "")}`}
        title={t("medios.diary.title")}
        subtitle={t("medios.diary.subtitle")}
        gap={spacing.md}
        {...(canUploadPhotos(trip)
          ? {
              footer: (
                <View style={styles.footer}>
                  <Button
                    label={t("medios.diary.add")}
                    disabled={!online}
                    {...(online ? {} : { hint: t("sinconexion.needsNetwork") })}
                    onPress={() => {
                      router.push(`/viajes/${trip.id}/diario/nuevo`);
                    }}
                  />
                  <NeedsNetwork />
                </View>
              ),
            }
          : {})}
      >
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <SegmentedTabs
            items={[
              { value: ALL, label: t("medios.diary.all") },
              ...trip.days.map((day) => ({
                value: String(day.dayNumber),
                label: t("viajes.itinerary.day", { day: day.dayNumber }),
              })),
            ]}
            value={filter}
            variant="days"
            onChange={setFilter}
          />
        </ScrollView>
        {/* Con algo ya en pantalla es un aviso de que puede estar viejo (sin red ya lo dice el
            de arriba); sin nada, que no se pudo cargar. */}
        {failed && (entries === undefined || online) ? (
          <QueryErrorCard
            message={t(entries === undefined ? "medios.diary.error" : "medios.diary.stale")}
            onRetry={onRetry}
          />
        ) : null}
        {entries !== undefined && shown.length === 0 ? (
          <NativeText style={styles.empty}>{t("medios.diary.empty")}</NativeText>
        ) : null}
        {groups.map((group) => (
          <View key={String(group.dayNumber)} style={styles.group}>
            <NativeText accessibilityRole="header" style={styles.dayTitle}>
              {title(group.dayNumber)}
            </NativeText>
            {group.entries.map(({ entry, time }) => (
              <Entry
                key={entry.memory?.id ?? mediaOf(entry)[0]?.id ?? entry.at}
                trip={trip}
                entry={entry}
                time={time}
                onOpen={viewer.open}
              />
            ))}
          </View>
        ))}
      </TripScreen>
      {viewer.element}
    </>
  );
}

/** Los medios de una entrada con la forma común de la colección del viaje. */
const mediaOf = (entry: DiaryEntry): TripMedia[] =>
  entry.media.map((media) =>
    media.kind === "photo" ? photoMedia(media.photo) : videoMedia(media.video),
  );

/** `16:02`: la hora de la cámara del primer medio o, sin ella, la de la subida en el destino. */
function timeOf(entry: DiaryEntry, timeZone: string): string {
  const takenAt = mediaOf(entry)[0]?.takenAt ?? null;
  return takenAt === null ? nowInZone(timeZone, new Date(entry.at)).time : takenAt.slice(11, 16);
}

function Entry({
  trip,
  entry,
  time,
  onOpen,
}: {
  trip: Trip;
  entry: DiaryEntry;
  time: string;
  onOpen: ReturnType<typeof useMediaViewer>["open"];
}) {
  const { t } = useTranslation();
  const headers = useMediaHeaders();
  const byline = useByline();
  const mine = entry.memory?.mine ?? mediaOf(entry).some((media) => media.mine);
  const name = entry.author?.name ?? null;
  const author = mine ? t("medios.diary.you") : (name ?? t("medios.diary.gone"));
  const stop = trip.days
    .flatMap((day) => day.stops)
    .find((candidate) => candidate.id === entry.stopId);
  const photos = entry.media.flatMap((media) =>
    media.kind === "photo"
      ? [{ ...photoItem(media.photo, headers), byline: byline("photo", name) }]
      : [],
  );
  const videos = entry.media.flatMap((media) =>
    media.kind === "video" ? [videoItem(media.video, headers)] : [],
  );
  const note = entry.memory?.note ?? null;
  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <View
          style={[
            styles.avatar,
            { backgroundColor: mine ? colors.accent : coverGradientFor(author)[1] },
          ]}
        >
          <NativeText style={styles.initial}>
            {(name ?? author).slice(0, 1).toUpperCase()}
          </NativeText>
        </View>
        <View style={styles.who}>
          <NativeText style={styles.author}>{`${author} · ${time}`}</NativeText>
          {stop === undefined ? null : (
            <View style={styles.stop}>
              <Icon name="map-pin" size={iconSize.action} color={colors.accent} />
              <NativeText numberOfLines={2} style={styles.stopName}>
                {stop.place.name}
              </NativeText>
            </View>
          )}
        </View>
        {entry.memory?.visibility === "private" ? (
          <NativeText style={styles.private}>{t("medios.diary.private")}</NativeText>
        ) : null}
      </View>
      {note === null ? null : <NativeText style={styles.note}>{note}</NativeText>}
      {photos.length === 0 ? null : (
        <MediaCarousel
          media={photos}
          height={MEDIA_HEIGHT}
          dots={false}
          style={styles.media}
          onOpen={(_, start) => {
            onOpen({
              items: photos,
              start,
              title: stop?.place.name ?? "",
              stopId: stop?.id ?? null,
            });
          }}
        />
      )}
      {videos.map((item) =>
        item.video === undefined ? null : (
          <VideoPlayer
            key={item.id}
            id={item.id}
            uri={item.video.uri}
            headers={headers}
            poster={item.video.poster}
            style={[styles.media, styles.video]}
          />
        ),
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  footer: { gap: spacing.xs2 },
  group: { gap: spacing.sm2 },
  dayTitle: { ...typography.optionTitle, color: colors.text },
  empty: { ...typography.secondary, color: colors.textBody },
  card: { backgroundColor: colors.white, borderRadius: radius.md, padding: spacing.md },
  head: { flexDirection: "row", alignItems: "center", gap: spacing.sm2 },
  avatar: {
    width: AVATAR,
    minHeight: AVATAR,
    borderRadius: AVATAR / 2,
    alignItems: "center",
    justifyContent: "center",
  },
  initial: { ...typography.label, color: colors.white },
  who: { flex: 1, minWidth: 0 },
  author: { ...typography.label, color: colors.text },
  stop: { flexDirection: "row", alignItems: "center", gap: spacing.xs },
  stopName: { ...typography.captionStrong, color: colors.accent, flexShrink: 1 },
  private: { ...typography.captionSmall, color: colors.textSecondary },
  note: { ...typography.bodySmall, color: colors.text, marginTop: spacing.sm },
  media: { borderRadius: radius.input, marginTop: spacing.sm },
  video: { height: MEDIA_HEIGHT },
});
