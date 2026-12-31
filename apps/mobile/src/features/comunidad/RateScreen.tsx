import {
  Button,
  CircleIconButton,
  colors,
  coverGradientFor,
  coverGradientPoints,
  Icon,
  iconSize,
  radius,
  spacing,
  TextField,
  typography,
} from "@app/ui";
import { LinearGradient } from "expo-linear-gradient";
import { type Href, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Modal, Pressable, ScrollView, StyleSheet, Text as NativeText, View } from "react-native";
import { useToast } from "../../lib/toast";
import { useConfirmDiscard } from "../../navigation/useConfirmDiscard";
import { useGoBack } from "../../navigation/useGoBack";
import { FieldError, FilterChip } from "../../ui";
import { useSession } from "../identidad";
import {
  type MediaItem,
  MediaTile,
  PeopleSheet,
  type PeopleAnswer,
  photoUri,
  pickFromGallery,
  preparePhoto,
  PrivateTag,
  usePhotos,
} from "../medios";
import { type PlanDetail, WithPlan } from "../planes";
import { StateScreen } from "../sistema";
import { ApiFailure, uuidv7 } from "../viajes";
import {
  type Review,
  type ReviewMediaInput,
  type ReviewPermission,
  reviewPhotoUri,
  type ReviewTag,
  uploadReviewPhoto,
} from "./api";
import { reviewMonth, tripRange } from "./dates";
import { useCreateReview, useReview, useReviews, useUpdateReview } from "./hooks";
import {
  clearDraftPhotos,
  type DraftPhoto,
  draftPhotos,
  seedDraftPhotos,
  setDraftPhotos,
  useDraftPhotos,
} from "./reviewDraft";
import { type StarCount, Stars } from "./Stars";
import { uploadFailureKey } from "./uploadFailure";

// Las etiquetas de «¿Qué destacarías?», en el orden de la API (`REVIEW_TAGS`). Si la API añade una,
// esto deja de compilar hasta que se añada aquí.
const TAG_ORDER = {
  exact_times: 0,
  current_prices: 1,
  easy_to_follow: 2,
  well_chosen: 3,
  unrealistic: 4,
} satisfies Record<ReviewTag, number>;
const TAGS = Object.keys(TAG_ORDER) as ReviewTag[];
/** Topes de la API: 6 fotos y 1000 caracteres de texto. */
export const REVIEW_MAX_PHOTOS = 6;
const TEXT_MAX = 1000;
// Medidas del boceto Valorar: la miniatura del plan, las estrellas y las fotos elegidas.
const PLAN_THUMB = 64;
const STAR = 34;
const PHOTO = 64;

type Trip = NonNullable<ReviewPermission["trip"]>;

/**
 * Valorar un plan (boceto Valorar): el plan, su autor y las fechas del viaje; las estrellas con su
 * texto, las etiquetas, «Tu opinión» y hasta 6 fotos del álbum del viaje o de la galería, que pasan
 * por «¿Sale alguien?» y, si hace falta, por difuminar antes de entrar. Con `reviewId` edita mi
 * reseña. Con `tripId` (el de «¿Qué tal fue?»), reseña con ese viaje si vale. Al publicar vuelve
 * a la ficha. Salir con cambios pregunta antes.
 */
export function RateScreen({
  planId,
  reviewId,
  tripId,
}: {
  planId: string;
  reviewId?: string | undefined;
  tripId?: string | undefined;
}) {
  return (
    <WithPlan planId={planId}>
      {(plan) =>
        reviewId === undefined ? (
          <New plan={plan} tripId={tripId} />
        ) : (
          <Edit plan={plan} reviewId={reviewId} />
        )
      }
    </WithPlan>
  );
}

/**
 * Una reseña nueva: solo si puedo reseñar, con el viaje con el que lo usé. Si me piden uno
 * (`tripId`) y es de los que valen, ese; si no, el primero.
 */
function New({ plan, tripId }: { plan: PlanDetail; tripId?: string | undefined }) {
  const { t } = useTranslation();
  const query = useReviews(plan.id);
  const router = useRouter();
  const permission = query.permission;
  if (permission === undefined) {
    return query.isError ? (
      <StateScreen
        kind="error"
        primary={{
          label: t("state.retry"),
          onPress: () => {
            void query.refetch();
          },
        }}
      />
    ) : (
      <StateScreen kind="loading" />
    );
  }
  if (!permission.allowed || permission.trip === null) {
    return (
      <StateScreen
        kind="error"
        title={t("comunidad.rate.cannotTitle")}
        message={t(
          permission.reason === "already"
            ? "comunidad.rate.errors.already"
            : "comunidad.rate.errors.notAllowed",
        )}
        primary={{
          label: t("comunidad.rate.toPlan"),
          onPress: () => {
            router.dismissTo(`/planes/${plan.id}` as Href);
          },
        }}
      />
    );
  }
  const asked = permission.trips.find((one) => one.tripId === tripId);
  return <Rate plan={plan} trip={asked ?? permission.trip} review={null} />;
}

/** Editar mi reseña: la busco en las páginas; una oculta o borrada ya no se edita. */
function Edit({ plan, reviewId }: { plan: PlanDetail; reviewId: string }) {
  const { t } = useTranslation();
  const router = useRouter();
  const { review, searching, failed, retry } = useReview(plan.id, reviewId);
  if (review?.mine === true) return <Rate plan={plan} trip={null} review={review} />;
  if (searching) return <StateScreen kind="loading" />;
  if (failed)
    return <StateScreen kind="error" primary={{ label: t("state.retry"), onPress: retry }} />;
  return (
    <StateScreen
      kind="error"
      title={t("comunidad.rate.goneTitle")}
      message={t("comunidad.rate.goneBody")}
      primary={{
        label: t("comunidad.rate.toPlan"),
        onPress: () => {
          router.dismissTo(`/planes/${plan.id}` as Href);
        },
      }}
    />
  );
}

const keptPhotos = (review: Review | null): DraftPhoto[] =>
  (review?.media ?? []).map((media) => ({
    key: media.id,
    stage: "ready",
    source: { kind: "kept", reviewId: review?.id ?? "", mediaId: media.id },
    people: null,
    preview: null,
    private: false,
    uploaded: null,
  }));

/** El id con el que la foto va en `media`, si ya lo tiene. */
const sentId = (photo: DraftPhoto): string | null => {
  const source = photo.source;
  if (source.kind === "kept") return source.mediaId;
  return photo.uploaded ?? (source.kind === "trip" ? source.photoId : null);
};

/** Los ids que la API dice que ya no tiene (`REVIEW_MEDIA_MISSING`, en `details.mediaIds`). */
const missingIds = (failure: ApiFailure): string[] => {
  const ids = failure.details?.mediaIds;
  return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === "string") : [];
};

/** El texto de un fallo al publicar. */
function errorKey(failure: unknown, editing: boolean) {
  if (!(failure instanceof ApiFailure)) return "comunidad.rate.errors.generic" as const;
  if (failure.code === "ALREADY_REVIEWED") return "comunidad.rate.errors.already" as const;
  if (failure.code === "REVIEW_NOT_ALLOWED") return "comunidad.rate.errors.notAllowed" as const;
  if (failure.code === "RATE_LIMITED") return "comunidad.rate.errors.rateLimited" as const;
  if (failure.code === "REVIEW_MEDIA_MISSING") return "comunidad.rate.errors.missing" as const;
  if (editing && failure.status === 404) return "comunidad.rate.errors.gone" as const;
  if (failure.status === 0) return "sinconexion.needsNetwork" as const;
  return "comunidad.rate.errors.generic" as const;
}

function Rate({
  plan,
  trip,
  review,
}: {
  plan: PlanDetail;
  /** El viaje con el que se reseña (solo al crear). */
  trip: Trip | null;
  /** La mía, al editarla. */
  review: Review | null;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const toast = useToast();
  const { session } = useSession();
  const planId = plan.id;
  const goBack = useGoBack(`/planes/${planId}`);
  const create = useCreateReview(planId);
  const update = useUpdateReview();
  const initial = useRef({
    stars: (review?.stars ?? 0) as StarCount | 0,
    tags: review?.tags ?? [],
    text: review?.text ?? "",
    photos: keptPhotos(review),
  }).current;
  const [stars, setStars] = useState<StarCount | 0>(initial.stars);
  const [tags, setTags] = useState<ReviewTag[]>(initial.tags);
  const [text, setText] = useState(initial.text);
  const [choosing, setChoosing] = useState(false);
  const [album, setAlbum] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Las fotos viven fuera de la pantalla (las comparte el paso de difuminar) y se olvidan al salir.
  // Se ponen antes de pintar, para no empezar sin las de la reseña que se edita.
  useState(() => {
    seedDraftPhotos(planId, initial.photos);
  });
  useEffect(() => {
    // Si se montara otra vez (modo estricto), vuelven las de partida.
    if (draftPhotos(planId).length === 0 && initial.photos.length > 0) {
      setDraftPhotos(planId, initial.photos);
    }
    return () => {
      clearDraftPhotos(planId);
    };
  }, [planId, initial]);
  const photos = useDraftPhotos(planId);
  const ready = photos.filter((photo) => photo.stage === "ready");
  const asking = photos.filter((photo) => photo.stage === "asking");
  // Lo que ya está respondido ocupa sitio; lo que espera la pregunta, no.
  const left = REVIEW_MAX_PHOTOS - photos.filter((photo) => photo.stage !== "asking").length;

  const photosChanged =
    ready.length !== initial.photos.length || photos.some((photo) => photo.source.kind !== "kept");
  const dirty =
    stars !== initial.stars ||
    text.trim() !== initial.text.trim() ||
    tags.length !== initial.tags.length ||
    tags.some((tag) => !initial.tags.includes(tag)) ||
    photosChanged;
  const { dialog, allowLeave } = useConfirmDiscard(dirty, "review");

  const headers = { Authorization: `Bearer ${session?.accessToken ?? ""}` };
  const viewOf = (photo: DraftPhoto): MediaItem => {
    const source = photo.source;
    const uri =
      photo.preview ??
      (source.kind === "trip"
        ? photoUri(source.tripId, source.photoId, "thumb")
        : source.kind === "gallery"
          ? source.thumb
          : reviewPhotoUri(source.reviewId, source.mediaId, "preview"));
    return {
      id: photo.key,
      kind: "photo",
      source: source.kind === "trip" && photo.preview === null ? { uri, headers } : { uri },
    };
  };

  const add = (chosen: DraftPhoto[]) => {
    if (chosen.length > 0) setDraftPhotos(planId, (all) => [...all, ...chosen]);
  };
  const addFromAlbum = (picked: { photoId: string; private: boolean }[]) => {
    setAlbum(false);
    if (trip === null) return;
    add(
      picked.map((one) => ({
        key: uuidv7(),
        stage: "asking",
        source: { kind: "trip", tripId: trip.tripId, photoId: one.photoId },
        people: null,
        preview: null,
        private: one.private,
        uploaded: null,
      })),
    );
  };
  const addFromGallery = async () => {
    setChoosing(false);
    setError(null);
    const assets = await pickFromGallery(left);
    if (assets === null) return;
    // No todas las galerías respetan el tope: lo que sobra no entra, y se dice.
    const out = assets.length - left;
    if (out > 0) {
      toast.show({ message: t("comunidad.rate.leftOut", { count: out, max: REVIEW_MAX_PHOTOS }) });
    }
    const chosen: DraftPhoto[] = [];
    let failed = false;
    // El recorrido de la fase 5: recodificada sin EXIF ni ubicación; el original no se sube.
    for (const asset of assets.slice(0, left)) {
      try {
        const prepared = await preparePhoto(asset);
        chosen.push({
          key: uuidv7(),
          stage: "asking",
          source: { kind: "gallery", image: prepared.image, thumb: prepared.thumb.uri },
          people: null,
          preview: null,
          private: false,
          uploaded: null,
        });
      } catch {
        failed = true;
      }
    }
    if (failed) setError(t("comunidad.rate.prepareFailed"));
    add(chosen);
  };

  const answer = (answers: Record<string, PeopleAnswer>) => {
    const next = draftPhotos(planId).flatMap((photo): DraftPhoto[] => {
      if (photo.stage !== "asking") return [photo];
      const people = answers[photo.key] ?? "none";
      if (people === "skip") return [];
      if (people === "blurred") return [{ ...photo, stage: "blur", people }];
      return [{ ...photo, stage: "ready", people }];
    });
    setDraftPhotos(planId, next);
    // Las que hay que difuminar, una tras otra: entran al acabar cada una.
    const blur = next.find((photo) => photo.stage === "blur");
    if (blur !== undefined) {
      // Al editar, la reseña va con ella: el paso de difuminar vuelve a esta misma pantalla.
      const editing = review === null ? "" : `&resena=${review.id}`;
      router.push(`/planes/${planId}/valorar-difuminar?foto=${blur.key}${editing}` as Href);
    }
  };

  const removePhoto = (key: string) => {
    setDraftPhotos(planId, (all) => all.filter((photo) => photo.key !== key));
  };

  /** Las que la API ya no tiene: la de la galería sin difuminar se sube de nuevo; otras, se marcan. */
  const markMissing = (ids: string[]) => {
    setDraftPhotos(planId, (all) =>
      all.map((photo) => {
        const id = sentId(photo);
        if (photo.stage !== "ready" || id === null || !ids.includes(id)) return photo;
        // Con otro id: el de antes está gastado (repetirlo devolvería la misma subida caducada).
        if (photo.source.kind === "gallery" && photo.people !== "blurred") {
          return { ...photo, key: uuidv7(), uploaded: null };
        }
        // La difuminada no se puede rehacer desde aquí (el original de la galería no se sube).
        return { ...photo, uploaded: null, missing: true };
      }),
    );
  };

  /** Lo que la API recibe de una foto; la de la galería se sube antes (con su id: no se duplica). */
  const mediaOf = async (
    photo: DraftPhoto,
  ): Promise<{ input: ReviewMediaInput } | { failure: ReturnType<typeof uploadFailureKey> }> => {
    const source = photo.source;
    if (source.kind === "kept") return { input: { kind: "upload", mediaId: source.mediaId } };
    if (photo.uploaded !== null) return { input: { kind: "upload", mediaId: photo.uploaded } };
    if (source.kind === "trip") {
      return {
        input: {
          kind: "trip",
          photoId: source.photoId,
          people: photo.people === "permission" ? "permission" : "none",
        },
      };
    }
    const result = await uploadReviewPhoto(planId, {
      id: photo.key,
      width: source.image.width,
      height: source.image.height,
      people: photo.people === "permission" ? "permission" : "none",
      image: source.image.uri,
      thumb: source.thumb,
    });
    if (!result.ok) return { failure: uploadFailureKey(result) };
    const mediaId = result.data.mediaId;
    setDraftPhotos(planId, (all) =>
      all.map((one) => (one.key === photo.key ? { ...one, uploaded: mediaId } : one)),
    );
    return { input: { kind: "upload", mediaId } };
  };

  const publish = async () => {
    if (stars === 0 || sending) return;
    setSending(true);
    setError(null);
    try {
      // Con una que la API ya no tiene, fallaría otra vez: primero hay que quitarla o elegirla.
      if (ready.some((photo) => photo.missing === true)) {
        setError(t("comunidad.rate.errors.missing"));
        return;
      }
      const media: ReviewMediaInput[] = [];
      for (const photo of ready) {
        const sent = await mediaOf(photo);
        if ("failure" in sent) {
          setError(t(sent.failure));
          return;
        }
        media.push(sent.input);
      }
      const trimmed = text.trim();
      const content = {
        stars,
        tags: TAGS.filter((tag) => tags.includes(tag)),
        text: trimmed === "" ? null : trimmed,
        media,
      };
      if (review === null) {
        if (trip === null) return;
        await create.mutateAsync({ tripId: trip.tripId, ...content });
      } else {
        await update.mutateAsync({ reviewId: review.id, planId, content });
      }
      allowLeave();
      toast.show({
        message: t(review === null ? "comunidad.rate.published" : "comunidad.rate.saved"),
      });
      router.dismissTo(`/planes/${planId}` as Href);
    } catch (failure) {
      if (failure instanceof ApiFailure && failure.code === "REVIEW_MEDIA_MISSING") {
        markMissing(missingIds(failure));
      }
      setError(t(errorKey(failure, review !== null)));
    } finally {
      setSending(false);
    }
  };

  const range = trip === null ? null : tripRange(trip.startDate, trip.endDate);
  const tripLine =
    range === null
      ? review === null
        ? plan.author.name
        : t("comunidad.rate.tripMonth", {
            author: plan.author.name,
            month: reviewMonth(review.tripMonth),
          })
      : t("comunidad.rate.trip", {
          author: plan.author.name,
          range: t("comunidad.rate.tripRange", range),
        });

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.top}>
          <CircleIconButton
            icon="chevron-left"
            accessibilityLabel={t("comunidad.reviews.back")}
            onPress={goBack}
          />
          <NativeText style={styles.label}>
            {t(review === null ? "comunidad.rate.screen" : "comunidad.rate.screenEdit")}
          </NativeText>
        </View>
        <NativeText accessibilityRole="header" style={styles.title}>
          {t("comunidad.rate.title", { plan: plan.title })}
        </NativeText>
        <View style={styles.planCard}>
          <LinearGradient
            colors={coverGradientFor(plan.id)}
            start={coverGradientPoints.start}
            end={coverGradientPoints.end}
            style={styles.planThumb}
          />
          <View style={styles.planTexts}>
            <NativeText style={styles.planTitle}>{plan.title}</NativeText>
            <NativeText style={styles.planTrip}>{tripLine}</NativeText>
          </View>
        </View>

        <View style={styles.stars}>
          <Stars value={stars} size={STAR} onChange={setStars} />
          <NativeText style={styles.starsText}>
            {stars === 0
              ? t("comunidad.rate.starsHint")
              : t(`comunidad.stars.${String(stars)}` as `comunidad.stars.${StarCount}`)}
          </NativeText>
        </View>

        <NativeText style={styles.field}>{t("comunidad.rate.highlight")}</NativeText>
        <View style={styles.tags}>
          {TAGS.map((tag) => {
            const on = tags.includes(tag);
            return (
              <FilterChip
                key={tag}
                label={t(`comunidad.tags.${tag}`)}
                selected={on}
                onPress={() => {
                  setTags(on ? tags.filter((one) => one !== tag) : [...tags, tag]);
                }}
              />
            );
          })}
        </View>

        <TextField
          label={t("comunidad.rate.opinion")}
          placeholder={t("comunidad.rate.placeholder")}
          value={text}
          onChangeText={setText}
          multiline
          maxLength={TEXT_MAX}
          help={t("comunidad.rate.counter", { count: text.length, max: TEXT_MAX })}
          flush
        />

        {ready.length === 0 ? null : (
          <View style={styles.photos}>
            {ready.map((photo, index) => (
              <View key={photo.key} style={styles.photo}>
                <MediaTile item={viewOf(photo)} style={styles.fill} />
                {photo.private ? <PrivateTag /> : null}
                {photo.missing === true ? (
                  <View
                    accessible
                    accessibilityLabel={t("comunidad.rate.missingPhoto", { number: index + 1 })}
                    style={styles.missing}
                  >
                    <Icon name="alert-triangle" size={iconSize.action} color={colors.white} />
                  </View>
                ) : null}
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t("comunidad.rate.removePhoto", { number: index + 1 })}
                  hitSlop={spacing.sm2}
                  onPress={() => {
                    removePhoto(photo.key);
                  }}
                  style={styles.remove}
                >
                  <Icon name="close" size={iconSize.action} color={colors.white} />
                </Pressable>
              </View>
            ))}
          </View>
        )}
        <View style={styles.photosRow}>
          {left > 0 ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("comunidad.rate.addPhotos")}
              onPress={() => {
                setChoosing(true);
              }}
              style={styles.addPhotos}
            >
              <Icon name="camera" size={iconSize.action} color={colors.accent} />
              <NativeText style={styles.addPhotosText}>{t("comunidad.rate.addPhotos")}</NativeText>
            </Pressable>
          ) : null}
          <NativeText style={styles.count}>
            {t("comunidad.rate.photosCount", { count: ready.length, max: REVIEW_MAX_PHOTOS })}
          </NativeText>
        </View>
        {error === null ? null : <FieldError message={error} />}
      </ScrollView>
      <View style={styles.footer}>
        <Button
          label={t(review === null ? "comunidad.rate.publish" : "comunidad.rate.save")}
          disabled={stars === 0 || sending}
          loading={sending}
          disabledReason={stars === 0 ? t("comunidad.rate.needStars") : undefined}
          onPress={() => {
            void publish();
          }}
        />
      </View>

      {choosing ? (
        <SourceSheet
          album={trip !== null}
          onAlbum={() => {
            setChoosing(false);
            setAlbum(true);
          }}
          onGallery={() => {
            void addFromGallery();
          }}
          onClose={() => {
            setChoosing(false);
          }}
        />
      ) : null}
      {album && trip !== null ? (
        <AlbumPicker
          tripId={trip.tripId}
          left={left}
          headers={headers}
          onAdd={addFromAlbum}
          onClose={() => {
            setAlbum(false);
          }}
        />
      ) : null}
      {asking.length === 0 ? null : (
        <PeopleSheet
          photos={asking.map(viewOf)}
          privateIds={asking.filter((photo) => photo.private).map((photo) => photo.key)}
          onAnswer={answer}
        />
      )}
      {dialog}
    </View>
  );
}

/** «Añadir fotos»: del álbum del viaje (solo al crear) o de la galería del móvil. */
function SourceSheet({
  album,
  onAlbum,
  onGallery,
  onClose,
}: {
  album: boolean;
  onAlbum: () => void;
  onGallery: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const options = [
    ...(album
      ? [
          {
            icon: "image" as const,
            title: t("comunidad.rate.fromAlbum"),
            hint: t("comunidad.rate.fromAlbumHint"),
            onPress: onAlbum,
          },
        ]
      : []),
    {
      icon: "camera" as const,
      title: t("comunidad.rate.fromGallery"),
      hint: t("comunidad.rate.fromGalleryHint"),
      onPress: onGallery,
    },
  ];
  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("comunidad.rate.cancel")}
          onPress={onClose}
          style={StyleSheet.absoluteFill}
        />
        <View accessibilityViewIsModal style={styles.sheet}>
          <View style={styles.handle} />
          <NativeText accessibilityRole="header" style={styles.sheetTitle}>
            {t("comunidad.rate.sourceTitle")}
          </NativeText>
          {options.map((option) => (
            <Pressable
              key={option.title}
              accessibilityRole="button"
              accessibilityLabel={`${option.title}. ${option.hint}`}
              onPress={option.onPress}
              style={styles.option}
            >
              <Icon name={option.icon} size={iconSize.row} color={colors.accent} />
              <View style={styles.optionTexts}>
                <NativeText style={styles.optionTitle}>{option.title}</NativeText>
                <NativeText style={styles.optionHint}>{option.hint}</NativeText>
              </View>
            </Pressable>
          ))}
          <Button variant="secondary" label={t("comunidad.rate.cancel")} onPress={onClose} />
        </View>
      </View>
    </Modal>
  );
}

/**
 * Elegir fotos del álbum del viaje con el que se usó el plan (como «Elegir fotos» de la 6c): se
 * marcan en orden, hasta las que quedan de las 6. Las de «Solo tú» llevan su candado.
 */
function AlbumPicker({
  tripId,
  left,
  headers,
  onAdd,
  onClose,
}: {
  tripId: string;
  left: number;
  headers: Record<string, string>;
  onAdd: (picked: { photoId: string; private: boolean }[]) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const photos = usePhotos(tripId);
  const [picked, setPicked] = useState<string[]>([]);
  const list = photos.data ?? [];
  const full = picked.length >= left;
  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <View style={styles.album}>
        <View style={styles.top}>
          <CircleIconButton
            icon="close"
            accessibilityLabel={t("comunidad.rate.close")}
            onPress={onClose}
          />
          <NativeText style={styles.label}>{t("comunidad.rate.album")}</NativeText>
        </View>
        <NativeText style={styles.count}>
          {t("comunidad.rate.albumLeft", { count: left - picked.length })}
        </NativeText>
        <ScrollView contentContainerStyle={styles.grid}>
          {photos.data !== undefined && list.length === 0 ? (
            <NativeText style={styles.count}>{t("comunidad.rate.albumEmpty")}</NativeText>
          ) : null}
          {list.map((photo, index) => {
            const on = picked.includes(photo.id);
            return (
              <Pressable
                key={photo.id}
                accessibilityRole="checkbox"
                accessibilityLabel={t("comunidad.rate.albumPhoto", { number: index + 1 })}
                accessibilityState={{ checked: on, disabled: !on && full }}
                onPress={() => {
                  if (on) setPicked(picked.filter((id) => id !== photo.id));
                  else if (!full) setPicked([...picked, photo.id]);
                }}
                style={styles.cell}
              >
                <View pointerEvents="none" style={styles.fill}>
                  <MediaTile
                    item={{
                      id: photo.id,
                      kind: "photo",
                      source: { uri: photoUri(tripId, photo.id, "thumb"), headers },
                    }}
                    style={styles.fill}
                  />
                </View>
                {photo.private ? <PrivateTag /> : null}
                {on ? (
                  <View style={styles.mark}>
                    <NativeText style={styles.markText}>{picked.indexOf(photo.id) + 1}</NativeText>
                  </View>
                ) : null}
              </Pressable>
            );
          })}
        </ScrollView>
        <Button
          label={t("comunidad.rate.albumAdd", { count: picked.length })}
          disabled={picked.length === 0}
          disabledReason={picked.length === 0 ? t("comunidad.rate.albumChoose") : undefined}
          onPress={() => {
            onAdd(
              picked.map((id) => ({
                photoId: id,
                private: list.find((photo) => photo.id === id)?.private ?? false,
              })),
            );
          }}
        />
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { paddingHorizontal: spacing.lg3, paddingTop: spacing.lg3, paddingBottom: spacing.xl },
  top: { flexDirection: "row", alignItems: "center", gap: spacing.md, marginBottom: spacing.md2 },
  label: { ...typography.caption, flex: 1, color: colors.textSecondary },
  title: { ...typography.heading, color: colors.text, marginBottom: spacing.sm2 },
  planCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    backgroundColor: colors.white,
    borderRadius: radius.sm,
    padding: spacing.md,
    marginBottom: spacing.md,
  },
  planThumb: { width: PLAN_THUMB, height: PLAN_THUMB, borderRadius: radius.input },
  planTexts: { flex: 1 },
  planTitle: { ...typography.monthTitle, color: colors.text },
  planTrip: { ...typography.captionSmall, color: colors.textSecondary, marginTop: spacing.xxs },
  stars: { alignItems: "center", gap: spacing.xs, marginBottom: spacing.md },
  starsText: { ...typography.caption, color: colors.textSecondary },
  field: { ...typography.labelSmall, color: colors.text, marginBottom: spacing.xs2 },
  tags: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm, marginBottom: spacing.md },
  photos: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm, marginTop: spacing.sm2 },
  photo: { width: PHOTO, height: PHOTO, borderRadius: radius.input - 2, overflow: "hidden" },
  fill: { flex: 1 },
  missing: {
    ...StyleSheet.absoluteFill,
    backgroundColor: colors.overlay,
    alignItems: "center",
    justifyContent: "center",
  },
  remove: {
    position: "absolute",
    top: spacing.xxs,
    right: spacing.xxs,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: colors.overlay,
    alignItems: "center",
    justifyContent: "center",
  },
  photosRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  addPhotos: { flexDirection: "row", alignItems: "center", gap: spacing.sm, minHeight: 44 },
  addPhotosText: { ...typography.label, color: colors.accent },
  count: { ...typography.captionTiny, color: colors.textSecondary },
  footer: {
    backgroundColor: colors.white,
    borderTopColor: colors.border,
    borderTopWidth: 1,
    paddingTop: spacing.md,
    paddingHorizontal: spacing.lg3,
    paddingBottom: spacing.lg,
  },
  overlay: { flex: 1, justifyContent: "flex-end", backgroundColor: colors.overlay },
  sheet: {
    backgroundColor: colors.white,
    borderTopLeftRadius: radius.pill,
    borderTopRightRadius: radius.pill,
    padding: spacing.lg3,
    gap: spacing.sm,
  },
  handle: {
    alignSelf: "center",
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.border,
    marginBottom: spacing.sm,
  },
  sheetTitle: { ...typography.headline, color: colors.text },
  option: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    minHeight: 56,
    paddingVertical: spacing.sm,
  },
  optionTexts: { flex: 1 },
  optionTitle: { ...typography.label, color: colors.text },
  optionHint: { ...typography.captionSmall, color: colors.textSecondary },
  album: {
    flex: 1,
    backgroundColor: colors.background,
    padding: spacing.lg3,
    gap: spacing.sm2,
  },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.xs2 },
  cell: { width: "31.5%", aspectRatio: 1, borderRadius: radius.sm, overflow: "hidden" },
  mark: {
    position: "absolute",
    top: spacing.xs2,
    right: spacing.xs2,
    minWidth: 26,
    minHeight: 26,
    borderRadius: 13,
    backgroundColor: colors.accent,
    alignItems: "center",
    justifyContent: "center",
  },
  markText: { ...typography.captionTinyStrong, color: colors.white },
});
