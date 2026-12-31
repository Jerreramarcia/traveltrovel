import { colors, radius, spacing, typography } from "@app/ui";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text as NativeText, View } from "react-native";
import { MediaTile } from "../medios";
import { type Review, reviewPhotoUri } from "./api";
import { reviewMonth } from "./dates";
import { ReviewMenu, type ReviewMenuItem } from "./ReviewMenu";
import { Stars } from "./Stars";

// Medidas del boceto Resenas: inicial de 32 y fotos de 56.
const AVATAR = 32;
const PHOTO = 56;

/**
 * Una reseña (boceto Resenas): la inicial, el nombre, mes y año del viaje con «viajó con este
 * plan», las estrellas, las etiquetas, el texto, «editada» y las fotos, que abren el visor. El «…»
 * de la propia tiene «Editar» y «Borrar»; el de la ajena, «Denunciar reseña» y «Dejar de ver a
 * <nombre>» (este, solo si su autor tiene página: el de una cuenta borrada, no). La inicial y el
 * nombre llevan a la página de su autor (spec §2.3.4), si tiene enlace.
 */
export function ReviewCard({
  review,
  onOpenPhoto,
  onReport,
  onHide,
  onEdit,
  onDelete,
  onOpenAuthor,
}: {
  review: Review;
  onOpenPhoto: (mediaId: string) => void;
  onReport: () => void;
  onHide: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onOpenAuthor: () => void;
}) {
  const { t } = useTranslation();
  const name = review.author.name;
  const items: ReviewMenuItem[] = review.mine
    ? [
        { icon: "pencil", label: t("comunidad.card.edit"), onPress: onEdit },
        { icon: "trash", label: t("comunidad.card.delete"), danger: true, onPress: onDelete },
      ]
    : [
        { icon: "alert-triangle", label: t("comunidad.card.report"), onPress: onReport },
        ...(review.author.profileLink === null
          ? []
          : [
              {
                icon: "close" as const,
                label: t("comunidad.card.hide", { name }),
                onPress: onHide,
              },
            ]),
      ];
  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <Pressable
          accessibilityRole={review.author.profileLink === null ? undefined : "button"}
          accessibilityLabel={
            review.author.profileLink === null ? undefined : t("comunidad.card.author", { name })
          }
          disabled={review.author.profileLink === null}
          onPress={onOpenAuthor}
          style={styles.author}
        >
          <View style={styles.avatar}>
            <NativeText style={styles.initial}>{name.trim().charAt(0).toUpperCase()}</NativeText>
          </View>
          <View style={styles.who}>
            <NativeText style={styles.name}>{name}</NativeText>
            <NativeText style={styles.meta}>
              {t("comunidad.card.traveled", { month: reviewMonth(review.tripMonth) })}
            </NativeText>
          </View>
        </Pressable>
        <View style={styles.side}>
          <Stars value={review.stars} size={14} />
          <ReviewMenu label={t("comunidad.card.menu", { name })} items={items} />
        </View>
      </View>
      {review.tags.length === 0 ? null : (
        <View style={styles.tags}>
          {review.tags.map((tag) => (
            <View key={tag} style={styles.tag}>
              <NativeText style={styles.tagText}>{t(`comunidad.tags.${tag}`)}</NativeText>
            </View>
          ))}
        </View>
      )}
      {review.text === null ? null : <NativeText style={styles.text}>{review.text}</NativeText>}
      {review.edited ? (
        <NativeText style={styles.edited}>{t("comunidad.card.edited")}</NativeText>
      ) : null}
      {review.media.length === 0 ? null : (
        <View style={styles.photos}>
          {review.media.map((media, index) => (
            <Pressable
              key={media.id}
              accessibilityRole="button"
              accessibilityLabel={t("comunidad.card.photo", { number: index + 1, name })}
              onPress={() => {
                onOpenPhoto(media.id);
              }}
              style={styles.photo}
            >
              <View pointerEvents="none" style={styles.fill}>
                <MediaTile
                  item={{
                    id: media.id,
                    kind: "photo",
                    source: { uri: reviewPhotoUri(review.id, media.id, "preview") },
                  }}
                  style={styles.fill}
                />
              </View>
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.white,
    borderRadius: radius.sm,
    padding: spacing.md,
    gap: spacing.xs2,
  },
  head: { flexDirection: "row", alignItems: "center", gap: spacing.sm2 },
  author: { flex: 1, flexDirection: "row", alignItems: "center", gap: spacing.sm2, minHeight: 44 },
  avatar: {
    width: AVATAR,
    minHeight: AVATAR,
    borderRadius: AVATAR / 2,
    backgroundColor: colors.accent,
    alignItems: "center",
    justifyContent: "center",
  },
  initial: { ...typography.label, color: colors.white },
  who: { flex: 1 },
  side: { flexDirection: "row", alignItems: "center", gap: spacing.xxs },
  name: { ...typography.label, color: colors.text },
  meta: { ...typography.captionTiny, color: colors.textSecondary },
  tags: { flexDirection: "row", flexWrap: "wrap", gap: spacing.xs2 },
  tag: {
    backgroundColor: colors.accentLight,
    borderRadius: radius.chip,
    paddingVertical: spacing.xxs,
    paddingHorizontal: spacing.sm2,
  },
  tagText: { ...typography.captionTinyStrong, color: colors.accentDark },
  text: { ...typography.bodySmall, color: colors.textBody },
  edited: { ...typography.captionTiny, color: colors.textSecondary },
  photos: { flexDirection: "row", flexWrap: "wrap", gap: spacing.xs2, marginTop: spacing.xxs },
  photo: { width: PHOTO, height: PHOTO, borderRadius: radius.input - 2, overflow: "hidden" },
  fill: { flex: 1 },
});
