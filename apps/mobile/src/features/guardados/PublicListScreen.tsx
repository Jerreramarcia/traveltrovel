import {
  CircleIconButton,
  colors,
  coverGradientFor,
  coverGradientPoints,
  hitSlopTo44,
  radius,
  spacing,
  typography,
} from "@app/ui";
import { LinearGradient } from "expo-linear-gradient";
import { type Href, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { Image, Pressable, ScrollView, StyleSheet, Text as NativeText, View } from "react-native";
import { useGoBack } from "../../navigation/useGoBack";
import { TextAction } from "../../ui";
import { type PublicList, ReviewMenu, usePublicList } from "../comunidad";
import { useSession } from "../identidad";
import { useProfile } from "../perfil";
import { creatorHref, planMediaUri } from "../planes";
import { StateScreen } from "../sistema";
import { ApiFailure } from "../viajes";
import { ItemRow, placeDetail } from "./SavedParts";

const COVER_HEIGHT = 176;
const OWNER_LINE = 20;

/**
 * Una lista pública por su enlace (spec §2.6, sin boceto propio: las piezas de Guardados): su
 * nombre, la portada (la foto del primer plan con foto), su dueña (lleva a su página) y lo que
 * lleva. Se ve sin cuenta. A su dueña le sale «Editar»; a las demás, el menú con «Denunciar lista»
 * (sin cuenta lleva a «Crea tu cuenta»); a nadie, «Seguir» ni «Guardar lista».
 */
export function PublicListScreen({ listId }: { listId: string }) {
  const { t } = useTranslation();
  const router = useRouter();
  const goBack = useGoBack("/descubrir");
  const query = usePublicList(listId);
  if (query.data === undefined) {
    if (query.isError) {
      const gone = query.error instanceof ApiFailure && query.error.status === 404;
      return (
        <StateScreen
          kind="error"
          title={gone ? t("guardados.publicList.notFoundTitle") : undefined}
          message={
            gone ? t("guardados.publicList.notFoundBody") : t("guardados.publicList.loadError")
          }
          primary={
            gone
              ? {
                  label: t("guardados.publicList.toDiscover"),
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
          secondary={{ label: t("guardados.publicList.back"), onPress: goBack }}
        />
      );
    }
    return <StateScreen kind="loading" />;
  }
  return <Content list={query.data} onBack={goBack} />;
}

/**
 * ¿Es mía? Sin sesión, no; con ella, si mi perfil es el de la dueña. `undefined` mientras no se sabe
 * (mi perfil aún carga): entonces no se ofrece ni «Editar» ni denunciarla. Si mi perfil no carga,
 * no es mía.
 */
function useIsOwner(list: PublicList): boolean | undefined {
  const { status } = useSession();
  const profile = useProfile();
  const ownerId = list.owner.profileLink?.profileId;
  if (ownerId === undefined || status === "signedOut") return false;
  if (profile.data !== undefined) return profile.data.id === ownerId;
  return status === "signedIn" && profile.isError ? false : undefined;
}

function Content({ list, onBack }: { list: PublicList; onBack: () => void }) {
  const { t } = useTranslation();
  const router = useRouter();
  const mine = useIsOwner(list);
  const { status } = useSession();
  const ownerSlop = hitSlopTo44(OWNER_LINE);
  const ownerLink = list.owner.profileLink;
  const by = (
    <NativeText style={[styles.ownerText, ownerLink === null && styles.ownerPlain]}>
      {t("guardados.publicList.by", { name: list.owner.name })}
    </NativeText>
  );

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <View style={styles.top}>
        <CircleIconButton
          icon="chevron-left"
          accessibilityLabel={t("guardados.publicList.back")}
          onPress={onBack}
        />
        <NativeText style={styles.visibility}>{t("guardados.list.public")}</NativeText>
        {mine === undefined ? null : mine ? (
          <TextAction
            label={t("guardados.publicList.edit")}
            onPress={() => {
              router.push(`/guardados/listas/${list.id}/editar` as Href);
            }}
          />
        ) : (
          <ReviewMenu
            label={t("guardados.publicList.menu")}
            items={[
              {
                icon: "alert-triangle",
                label: t("guardados.publicList.report"),
                onPress: () => {
                  router.push(
                    status === "signedOut"
                      ? "/necesitas-cuenta?accion=denunciar"
                      : `/listas/${list.id}/denunciar`,
                  );
                },
              },
            ]}
          />
        )}
      </View>
      <View style={styles.cover}>
        <LinearGradient
          colors={coverGradientFor(list.id)}
          start={coverGradientPoints.start}
          end={coverGradientPoints.end}
          style={StyleSheet.absoluteFill}
        />
        {list.cover === null ? null : (
          <Image
            testID="public-list-cover"
            accessibilityIgnoresInvertColors
            source={{ uri: planMediaUri(list.cover.planId, list.cover.id, "miniatura") }}
            resizeMode="cover"
            style={StyleSheet.absoluteFill}
          />
        )}
      </View>
      <NativeText accessibilityRole="header" style={styles.title}>
        {list.name}
      </NativeText>
      {ownerLink === null ? (
        <View style={styles.owner}>{by}</View>
      ) : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("guardados.publicList.owner", { name: list.owner.name })}
          hitSlop={{ top: ownerSlop, bottom: ownerSlop }}
          onPress={() => {
            router.push(creatorHref(ownerLink));
          }}
          style={styles.owner}
        >
          {by}
        </Pressable>
      )}

      {list.items.length === 0 ? (
        <NativeText style={styles.empty}>{t("guardados.publicList.empty")}</NativeText>
      ) : (
        list.items.map((item) => {
          if (item.type === "plan") {
            const plan = item.plan;
            return (
              <ItemRow
                key={`plan-${plan.id}`}
                id={plan.id}
                title={plan.title}
                detail={plan.city}
                onPress={() => {
                  router.push(`/planes/${plan.id}`);
                }}
              />
            );
          }
          const place = item.place;
          const from = place.planTitle;
          const detail = [
            placeDetail(place),
            from === null ? null : t("guardados.publicList.fromPlan", { title: from }),
          ]
            .filter((part) => part !== null && part !== "")
            .join(" · ");
          const planId = place.planId;
          return (
            <ItemRow
              key={`place-${place.id}`}
              id={place.id}
              title={place.name}
              detail={detail}
              {...(planId === null
                ? {}
                : {
                    onPress: () => {
                      router.push(`/planes/${planId}`);
                    },
                  })}
            />
          );
        })
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { paddingTop: spacing.lg3, paddingHorizontal: spacing.lg3, paddingBottom: spacing.xl },
  top: { flexDirection: "row", alignItems: "center", gap: spacing.md, marginBottom: spacing.md2 },
  visibility: { ...typography.caption, flex: 1, color: colors.textSecondary },
  cover: {
    minHeight: COVER_HEIGHT,
    borderRadius: radius.lg,
    overflow: "hidden",
    marginBottom: spacing.lg,
  },
  title: { ...typography.largeTitle, color: colors.text },
  owner: { alignSelf: "flex-start", marginTop: spacing.xs, marginBottom: spacing.lg },
  ownerText: { ...typography.label, lineHeight: OWNER_LINE, color: colors.accent },
  ownerPlain: { color: colors.textSecondary },
  empty: { ...typography.caption, color: colors.textSecondary },
});
