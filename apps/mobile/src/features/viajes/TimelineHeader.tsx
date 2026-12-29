import {
  CircleIconButton,
  colors,
  controlHeight,
  coverGradientFor,
  coverGradientPoints,
  hitSlopTo44,
  Icon,
  iconSize,
  photoHeroScrim,
  radius,
  shadows,
  spacing,
  typography,
} from "@app/ui";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useTranslation } from "react-i18next";
import { Pressable, ScrollView, StyleSheet, Text as NativeText, View } from "react-native";
import type { Stop, Trip } from "./api";
import { dayMonth, formatDateRange } from "./tripDates";

/** Una imagen del viaje: su dirección y las cabeceras de la sesión (las fotos no son públicas). */
export type CoverSource = { uri: string; headers?: Record<string, string> };

/** La portada del día: la primera foto de la primera parada que tenga fotos; si no hay, `null`. */
export function dayCover(
  stops: readonly Pick<Stop, "id">[],
  covers: Readonly<Record<string, CoverSource | undefined>>,
): CoverSource | null {
  for (const stop of stops) {
    const cover = covers[stop.id];
    if (cover !== undefined) return cover;
  }
  return null;
}

/**
 * Cabecera de foto del Plan del viaje (boceto TimelineFoto): la portada del día con las fechas, el
 * título (lleva a la ficha), los enlaces a las fotos y al diario, «Añadir» arriba a la derecha y
 * los días en una tarjeta que monta sobre la foto. Sin `onAdd` no hay «Añadir» («Solo ver»).
 */
export function TimelineHeader({
  trip,
  day,
  cover,
  mediaCount,
  travelerCount,
  onBack,
  onAdd,
  onOpenAlbum,
  onOpenDiary,
  onOpenDetails,
  onSelectDay,
}: {
  trip: Trip;
  day: number;
  cover: CoverSource | null;
  mediaCount: { photos: number; videos: number } | null;
  travelerCount: number | null;
  onBack: () => void;
  onAdd: (() => void) | undefined;
  onOpenAlbum: () => void;
  onOpenDiary: () => void;
  onOpenDetails: () => void;
  onSelectDay: (day: number) => void;
}) {
  const { t } = useTranslation();
  const subtitle = [
    formatDateRange(trip.startDate, trip.endDate),
    travelerCount === null ? null : t("viajes.timeline.travelers", { count: travelerCount }),
  ]
    .filter((part) => part !== null)
    .join(" · ");
  const photos =
    mediaCount === null
      ? t("viajes.timeline.photosUnknown")
      : mediaCount.videos === 0
        ? t("viajes.timeline.photos", { count: mediaCount.photos })
        : mediaCount.photos === 0
          ? t("viajes.timeline.videos", { count: mediaCount.videos })
          : t("viajes.timeline.photosAndVideos", { count: mediaCount.photos + mediaCount.videos });
  return (
    <View>
      <View style={styles.hero}>
        {cover === null ? (
          <LinearGradient
            testID="timeline-cover-gradient"
            colors={coverGradientFor(`${trip.id}-${String(day)}`)}
            start={coverGradientPoints.start}
            end={coverGradientPoints.end}
            style={StyleSheet.absoluteFill}
          />
        ) : (
          <Image
            testID="timeline-cover"
            accessibilityIgnoresInvertColors
            source={cover}
            contentFit="cover"
            style={StyleSheet.absoluteFill}
          />
        )}
        <LinearGradient
          colors={photoHeroScrim.colors}
          locations={photoHeroScrim.locations}
          style={StyleSheet.absoluteFill}
        />
        <View style={styles.top}>
          <CircleIconButton
            icon="chevron-left"
            variant="onDark"
            accessibilityLabel={t("viajes.timeline.back")}
            onPress={onBack}
          />
          {onAdd === undefined ? null : (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("viajes.timeline.addLabel")}
              onPress={onAdd}
              style={styles.add}
            >
              <Icon name="camera" size={iconSize.row} color={colors.text} />
              <NativeText style={styles.addText}>{t("viajes.timeline.add")}</NativeText>
            </Pressable>
          )}
        </View>
        <View>
          <NativeText style={styles.dates}>{subtitle}</NativeText>
          <Pressable
            accessibilityRole="link"
            accessibilityLabel={trip.name}
            testID="timeline-title"
            onPress={onOpenDetails}
            hitSlop={{ top: TITLE_SLOP, bottom: TITLE_SLOP }}
            style={styles.titleLink}
          >
            <NativeText accessibilityRole="header" style={styles.title}>
              {trip.name}
            </NativeText>
          </Pressable>
          <View style={styles.links}>
            <HeroLink icon="image" label={photos} testID="timeline-photos" onPress={onOpenAlbum} />
            <HeroLink
              icon="notebook"
              label={t("viajes.timeline.diary")}
              testID="timeline-diary"
              onPress={onOpenDiary}
            />
          </View>
        </View>
      </View>
      <DayCard trip={trip} selected={day} onSelect={onSelectDay} />
    </View>
  );
}

function HeroLink({
  icon,
  label,
  testID,
  onPress,
}: {
  icon: "image" | "notebook";
  label: string;
  testID: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={label}
      testID={testID}
      onPress={onPress}
      // La fila mide lo que el texto: la zona táctil llega a 44.
      hitSlop={{ top: LINK_SLOP, bottom: LINK_SLOP }}
      style={styles.link}
    >
      <Icon name={icon} size={iconSize.action} color={colors.white} />
      <NativeText style={styles.linkText}>{label}</NativeText>
    </Pressable>
  );
}

// Con más días de los que caben en la tarjeta, se desliza de lado.
const DAYS_THAT_FIT = 5;

/** Los días del viaje en una tarjeta blanca: el elegido, en oscuro. */
function DayCard({
  trip,
  selected,
  onSelect,
}: {
  trip: Trip;
  selected: number;
  onSelect: (day: number) => void;
}) {
  const { t } = useTranslation();
  const scrolls = trip.days.length > DAYS_THAT_FIT;
  const items = trip.days.map((day) => {
    const active = day.dayNumber === selected;
    const date = dayMonth(day.date);
    return (
      <Pressable
        key={day.dayNumber}
        accessibilityRole="tab"
        accessibilityLabel={t("viajes.timeline.dayTab", { day: day.dayNumber, date })}
        accessibilityState={{ selected: active }}
        onPress={() => {
          onSelect(day.dayNumber);
        }}
        style={[
          styles.day,
          scrolls ? styles.dayScrolling : styles.dayFitting,
          active && styles.dayActive,
        ]}
      >
        <NativeText style={[styles.dayName, active && styles.dayTextActive]}>
          {t("viajes.itinerary.day", { day: day.dayNumber })}
        </NativeText>
        <NativeText style={[styles.dayDate, active && styles.dayTextActive]}>{date}</NativeText>
      </Pressable>
    );
  });
  return (
    <View style={styles.daysWrap}>
      <View
        accessibilityRole="tablist"
        accessibilityLabel={t("viajes.timeline.days")}
        style={styles.days}
      >
        {scrolls ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            {items}
          </ScrollView>
        ) : (
          items
        )}
      </View>
    </View>
  );
}

// Medidas del boceto TimelineFoto: foto de 236, textos a 44 del borde de abajo, días que montan 28
// sobre la foto, cada día de 52 y, deslizando, de 72 de ancho.
const HERO_HEIGHT = 236;
const TEXTS_BOTTOM = 44;
const DAYS_OVERLAP = 28;
const DAY_HEIGHT = 52;
const DAY_WIDTH = 72;
// Lo que ocupa la fila de arriba (20 + 44) más el aire hasta las fechas.
const TEXTS_TOP = spacing.lg3 + controlHeight.min + spacing.md;

// Texto de los enlaces sobre la foto (13,5, seminegrita) y lo que les falta a él y al título para
// llegar a una zona táctil de 44.
const LINK_TEXT = { ...typography.labelSmall, fontSize: 13.5, color: colors.white };
const LINK_SLOP = hitSlopTo44(LINK_TEXT.lineHeight);
const TITLE_SLOP = hitSlopTo44(typography.heroTitle.lineHeight);

export const styles = StyleSheet.create({
  // Con texto grande la foto crece: los textos empujan desde abajo, nunca se salen.
  hero: {
    minHeight: HERO_HEIGHT,
    justifyContent: "flex-end",
    paddingTop: TEXTS_TOP,
    paddingBottom: TEXTS_BOTTOM,
    paddingHorizontal: spacing.lg3,
    overflow: "hidden",
  },
  top: {
    position: "absolute",
    top: spacing.lg3,
    left: spacing.lg3,
    right: spacing.lg3,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  add: {
    minHeight: controlHeight.min,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    borderRadius: controlHeight.min / 2,
    backgroundColor: colors.whiteOnPhoto,
  },
  addText: { ...typography.label, color: colors.text },
  dates: { ...typography.caption, color: colors.white, opacity: 0.9 },
  titleLink: { marginTop: spacing.xxs },
  title: { ...typography.heroTitle, color: colors.white },
  links: { flexDirection: "row", gap: spacing.md2, marginTop: spacing.xs2 },
  link: { flexDirection: "row", alignItems: "center", gap: spacing.xs },
  linkText: LINK_TEXT,
  daysWrap: { paddingHorizontal: spacing.lg3, marginTop: -DAYS_OVERLAP },
  days: {
    flexDirection: "row",
    padding: spacing.xs2,
    borderRadius: radius.lg,
    backgroundColor: colors.white,
    ...shadows.floating,
  },
  day: {
    minHeight: DAY_HEIGHT,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.sm,
  },
  dayFitting: { flex: 1 },
  dayScrolling: { width: DAY_WIDTH },
  dayActive: { backgroundColor: colors.text },
  dayName: { ...typography.label, color: colors.text },
  dayDate: { ...typography.footnote, color: colors.text, opacity: 0.75 },
  dayTextActive: { color: colors.white },
});
