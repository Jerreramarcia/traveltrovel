import {
  borderWidth,
  CircleIconButton,
  colors,
  coverGradientFor,
  coverGradientPoints,
  fonts,
  Icon,
  iconSize,
  radius,
  spacing,
  typography,
} from "@app/ui";
import { LinearGradient } from "expo-linear-gradient";
import { type Href, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { Image, Pressable, ScrollView, StyleSheet, Text as NativeText, View } from "react-native";
import { useToast } from "../../lib/toast";
import { useGoBack } from "../../navigation/useGoBack";
import { formatRating } from "../../ui";
import { useSession } from "../identidad";
import { useProfile } from "../perfil";
import { PlanCard, planMediaUri } from "../planes";
import { getNetwork } from "../sinconexion";
import { StateScreen } from "../sistema";
import { ApiFailure } from "../viajes";
import type { CreatorPage, CreatorRef } from "./api";
import { useCreatorPage, useToggleHiddenCreator } from "./hooks";
import { ReviewMenu } from "./ReviewMenu";

// Medidas del boceto PerfilPublico: portada de 176, inicial de 88 que la monta 44, tarjetas de
// planes de 212 y portadas de lista de 64.
const HERO = 176;
const AVATAR = 88;
const AVATAR_BORDER = 4;
const PLAN_CARD = 212;
const LIST_COVER = 64;
const STAT_MIN = 52;

/**
 * La página de un creador (boceto PerfilPublico, spec §2.3): la inicial y el nombre; el `@usuario`,
 * la ciudad, la bio y sus listas públicas solo si tiene «Perfil público» (la API los da entonces);
 * los números (la valoración, solo con alguna reseña); «Plan probado» si alguno de sus planes la
 * tiene; «Dónde ha estado»; sus planes y sus listas. El menú deja de ver sus planes o vuelve a
 * verlos. Sin «Seguir» (spec §3), sin «Compartir» (otra fase) y sin el mapa de «Dónde ha estado»
 * (la API da los números, no los sitios). Se ve sin cuenta; dejar de ver la pide.
 */
export function CreatorScreen({ creator }: { creator: CreatorRef }) {
  const { t } = useTranslation();
  const router = useRouter();
  const goBack = useGoBack("/descubrir");
  const query = useCreatorPage(creator);
  if (query.data === undefined) {
    if (query.isError) {
      const gone = query.error instanceof ApiFailure && query.error.status === 404;
      return (
        <StateScreen
          kind="error"
          title={gone ? t("comunidad.creator.notFoundTitle") : undefined}
          message={gone ? t("comunidad.creator.notFoundBody") : t("state.errorBody")}
          primary={
            gone
              ? {
                  label: t("comunidad.creator.toDiscover"),
                  onPress: () => {
                    router.dismissTo("/descubrir");
                  },
                }
              : {
                  label: t("state.retry"),
                  onPress: () => {
                    void query.refetch();
                  },
                }
          }
          secondary={{ label: t("comunidad.creator.back"), onPress: goBack }}
        />
      );
    }
    return <StateScreen kind="loading" />;
  }
  return <Creator page={query.data} onBack={goBack} />;
}

/**
 * El menú, si no es mi propia página: sin cuenta siempre (dejar de ver la pide); con ella, cuando
 * ya se sabe quién soy, para no ofrecer ocultarme a mí misma.
 */
function useShowsMenu(page: CreatorPage): boolean {
  const { status } = useSession();
  const profile = useProfile();
  if (status !== "signedIn") return status === "signedOut";
  if (profile.data !== undefined) return profile.data.id !== page.profileId;
  return profile.isError;
}

function Creator({ page, onBack }: { page: CreatorPage; onBack: () => void }) {
  const { t } = useTranslation();
  const router = useRouter();
  const toast = useToast();
  const { status } = useSession();
  const toggle = useToggleHiddenCreator();
  const showsMenu = useShowsMenu(page);

  const setHidden = async (hidden: boolean) => {
    if (status !== "signedIn") {
      router.push("/necesitas-cuenta?accion=ocultar");
      return;
    }
    try {
      await toggle.mutateAsync({ profileId: page.profileId, hidden });
      toast.show({
        message: t(hidden ? "comunidad.creator.hiddenToast" : "comunidad.creator.shownToast", {
          name: page.name,
        }),
      });
    } catch {
      toast.show({
        message: t(getNetwork().online ? "comunidad.creator.error" : "sinconexion.needsNetwork"),
      });
    }
  };

  const handle =
    page.username === null
      ? null
      : page.city === null
        ? t("comunidad.creator.handle", { username: page.username })
        : t("comunidad.creator.handleCity", { username: page.username, city: page.city });
  const rated = page.rating.count > 0 && page.rating.average !== null;

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <View style={styles.hero}>
        <LinearGradient
          colors={coverGradientFor(page.profileId)}
          start={coverGradientPoints.start}
          end={coverGradientPoints.end}
          style={StyleSheet.absoluteFill}
        />
        <View style={styles.heroBar}>
          <CircleIconButton
            icon="chevron-left"
            variant="onDark"
            accessibilityLabel={t("comunidad.creator.back")}
            onPress={onBack}
          />
          {showsMenu ? (
            <ReviewMenu
              circle
              label={t("comunidad.creator.menu")}
              items={[
                page.hiddenByMe
                  ? {
                      icon: "user-plus",
                      label: t("comunidad.creator.unhide"),
                      onPress: () => void setHidden(false),
                    }
                  : {
                      icon: "close",
                      label: t("comunidad.creator.hide"),
                      onPress: () => void setHidden(true),
                    },
              ]}
            />
          ) : null}
        </View>
      </View>

      <View style={styles.identity}>
        <View style={styles.avatar}>
          <NativeText style={styles.initial}>{page.initial}</NativeText>
        </View>
        <View style={styles.names}>
          <NativeText accessibilityRole="header" style={styles.name}>
            {page.name}
          </NativeText>
          {handle === null ? null : <NativeText style={styles.handle}>{handle}</NativeText>}
        </View>
      </View>

      <View style={styles.body}>
        {page.bio === null ? null : <NativeText style={styles.bio}>{page.bio}</NativeText>}

        {page.hiddenByMe ? (
          <View style={styles.hiddenNote}>
            <Icon name="info" size={iconSize.text} color={colors.warning} />
            <NativeText style={styles.hiddenText}>{t("comunidad.creator.hiddenNote")}</NativeText>
          </View>
        ) : null}

        <View style={styles.stats}>
          <Stat
            value={String(page.counters.plans)}
            label={t("comunidad.creator.plans", { count: page.counters.plans })}
          />
          <Stat
            value={String(page.counters.travelers)}
            label={t("comunidad.creator.travelers", { count: page.counters.travelers })}
          />
          {rated && page.rating.average !== null ? (
            <Stat
              value={formatRating(page.rating.average)}
              label={t("comunidad.creator.rating")}
              star
            />
          ) : null}
        </View>

        {page.verifiedTrips === null ? null : (
          <VerifiedLine
            count={page.verifiedTrips}
            onPress={() => {
              router.push("/plan-probado");
            }}
          />
        )}

        <View style={styles.placesRow}>
          <NativeText style={styles.section}>{t("comunidad.creator.places")}</NativeText>
          <NativeText style={styles.placesCount}>
            {`${t("comunidad.creator.countries", { count: page.places.countries })} · ${t(
              "comunidad.creator.cities",
              { count: page.places.cities },
            )}`}
          </NativeText>
        </View>

        <NativeText style={[styles.section, styles.sectionGap]}>
          {t("comunidad.creator.plansOf", { name: page.name })}
        </NativeText>
      </View>
      {page.plans.length === 0 ? (
        <NativeText style={[styles.body, styles.note]}>{t("comunidad.creator.noPlans")}</NativeText>
      ) : (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.plans}
        >
          {page.plans.map((plan) => (
            <View key={plan.id} style={styles.planCard}>
              <PlanCard
                plan={plan}
                variant="saved"
                onPress={() => {
                  router.push(`/planes/${plan.id}`);
                }}
              />
            </View>
          ))}
        </ScrollView>
      )}

      {page.lists.length === 0 ? null : (
        <View style={styles.body}>
          <NativeText style={[styles.section, styles.sectionGap]}>
            {t("comunidad.creator.listsOf", { name: page.name })}
          </NativeText>
          <View style={styles.lists}>
            {page.lists.map((list) => {
              const count =
                list.itemCount === 0
                  ? t("comunidad.creator.listEmpty")
                  : t("comunidad.creator.listItems", { count: list.itemCount });
              return (
                <Pressable
                  key={list.id}
                  accessibilityRole="button"
                  accessibilityLabel={`${list.name}, ${count}`}
                  onPress={() => {
                    router.push(`/listas/${list.id}` as Href);
                  }}
                  style={styles.list}
                >
                  <View style={styles.listCover}>
                    <LinearGradient
                      colors={coverGradientFor(list.id)}
                      start={coverGradientPoints.start}
                      end={coverGradientPoints.end}
                      style={StyleSheet.absoluteFill}
                    />
                    {list.cover === null ? null : (
                      <Image
                        accessibilityIgnoresInvertColors
                        source={{
                          uri: planMediaUri(list.cover.planId, list.cover.id, "miniatura"),
                        }}
                        resizeMode="cover"
                        style={StyleSheet.absoluteFill}
                      />
                    )}
                  </View>
                  <NativeText numberOfLines={2} style={styles.listName}>
                    {list.name}
                  </NativeText>
                  <NativeText style={styles.listCount}>{count}</NativeText>
                </Pressable>
              );
            })}
          </View>
        </View>
      )}
    </ScrollView>
  );
}

/** Un número del boceto («3 planes», «4,9 ★ valoración») en su tarjeta blanca. */
function Stat({ value, label, star = false }: { value: string; label: string; star?: boolean }) {
  return (
    <View style={styles.stat}>
      <View style={styles.statValueRow}>
        <NativeText style={styles.statValue}>{value}</NativeText>
        {star ? <Icon name="star" size={15} color={colors.star} fill={colors.star} /> : null}
      </View>
      <NativeText style={styles.statLabel}>{label}</NativeText>
    </View>
  );
}

/** «Plan probado. Ubicaciones verificadas con las fotos de sus N viajes.»: abre qué significa. */
function VerifiedLine({ count, onPress }: { count: number; onPress: () => void }) {
  const { t } = useTranslation();
  const title = t("comunidad.creator.verifiedTitle");
  const body = t("comunidad.creator.verified", { count });
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title} ${body}`}
      onPress={onPress}
      style={styles.verified}
    >
      <Icon name="shield" size={20} color={colors.accent} />
      <NativeText style={styles.verifiedText}>
        <NativeText style={styles.verifiedTitle}>{title}</NativeText> {body}
      </NativeText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { paddingBottom: spacing.xl },
  hero: { minHeight: HERO },
  heroBar: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md2,
  },
  identity: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: spacing.md,
    paddingHorizontal: spacing.lg3,
    marginTop: -AVATAR / 2,
  },
  avatar: {
    width: AVATAR,
    minHeight: AVATAR,
    borderRadius: AVATAR / 2,
    borderWidth: AVATAR_BORDER,
    borderColor: colors.background,
    backgroundColor: colors.accent,
    alignItems: "center",
    justifyContent: "center",
  },
  initial: { fontFamily: fonts.heading, fontSize: 36, lineHeight: 40, color: colors.white },
  names: { flex: 1, paddingBottom: spacing.xs },
  name: { ...typography.headline, fontSize: 22, lineHeight: 24, color: colors.text },
  handle: { ...typography.caption, color: colors.textSecondary },
  body: { paddingHorizontal: spacing.lg3 },
  bio: { ...typography.secondary, color: colors.textBody, marginTop: spacing.md2 },
  hiddenNote: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    marginTop: spacing.md,
    backgroundColor: colors.warningLight,
    borderRadius: radius.sm,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
  },
  hiddenText: { ...typography.captionSmall, flex: 1, color: colors.warning },
  stats: { flexDirection: "row", gap: spacing.sm, marginTop: spacing.md },
  stat: {
    flex: 1,
    minHeight: STAT_MIN,
    backgroundColor: colors.white,
    borderRadius: radius.md,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.sm2,
  },
  statValueRow: { flexDirection: "row", alignItems: "center", gap: spacing.xs },
  statValue: { fontFamily: fonts.heading, fontSize: 18, lineHeight: 20, color: colors.text },
  statLabel: { ...typography.footnote, color: colors.textSecondary },
  verified: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    minHeight: 44,
    marginTop: spacing.md,
    backgroundColor: colors.accentLight,
    borderRadius: radius.sm,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
  },
  verifiedText: { ...typography.captionSmall, flex: 1, lineHeight: 17, color: colors.text },
  verifiedTitle: { fontFamily: fonts.bodySemibold },
  placesRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "baseline",
    marginTop: spacing.lg,
  },
  section: { ...typography.monthTitle, color: colors.text },
  sectionGap: { marginTop: spacing.lg, marginBottom: spacing.sm },
  placesCount: { ...typography.captionSmall, color: colors.textSecondary },
  note: { ...typography.caption, color: colors.textSecondary },
  plans: { gap: spacing.sm2, paddingHorizontal: spacing.lg3 },
  planCard: { width: PLAN_CARD },
  lists: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  // Dos por fila (en el boceto, cuatro portadas sin texto): una sola no ocupa todo el ancho.
  list: { width: "48%", minHeight: 44 },
  listCover: {
    minHeight: LIST_COVER,
    borderRadius: radius.sm,
    overflow: "hidden",
    borderWidth: borderWidth.thin,
    borderColor: colors.border,
  },
  listName: { ...typography.labelSmall, color: colors.text, marginTop: spacing.xs },
  listCount: { ...typography.captionTiny, color: colors.textSecondary },
});
