import { File, Paths } from "expo-file-system";
import { type Href, useRouter } from "expo-router";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { type BlurredPhoto, BlurScreen, photoUri } from "../medios";
import { uploadReviewPhoto } from "./api";
import { draftPhotos, setDraftPhotos, updateDraftPhoto, useDraftPhotos } from "./reviewDraft";
import { uploadFailureKey } from "./uploadFailure";

/**
 * Difuminar una foto de la reseña que se escribe en Valorar: la herramienta de `medios`. La copia
 * difuminada se sube como foto de la reseña (`people: "blurred"`; la del viaje o la de la galería no
 * cambian), con la del álbum de la que sale (`blurredFrom`), y solo entonces la foto entra. Volver sin guardar la deja fuera. Si hay más fotos que
 * difuminar, se sigue con la siguiente. Al editar una reseña, `reviewId` viaja de una foto a otra y
 * de vuelta a Valorar: sin él, Valorar sería la de una reseña nueva y se perdería lo editado.
 */
export function RateBlurScreen({
  planId,
  photoKey,
  reviewId,
}: {
  planId: string;
  photoKey: string;
  reviewId?: string | undefined;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const photo = useDraftPhotos(planId).find((one) => one.key === photoKey);
  // Al editar, la reseña va en las dos direcciones: a la siguiente foto y de vuelta a Valorar.
  const editing = reviewId === undefined ? "" : `resena=${reviewId}`;
  const rateHref = `/planes/${planId}/valorar${editing === "" ? "" : `?${editing}`}` as Href;
  const blurHref = (key: string) =>
    `/planes/${planId}/valorar-difuminar?foto=${key}${editing === "" ? "" : `&${editing}`}` as Href;
  // Se pasa a la siguiente con `replace`: esta pantalla se desmonta sin que se haya salido.
  const moving = useRef(false);
  // Ya se ha difuminado o se ha vuelto: lo que pase con la foto lo decide esta pantalla.
  const settled = useRef(false);

  // Sin esa foto esperando (se recargó la app, o ya entró), no hay nada que difuminar.
  const missing = photo?.stage !== "blur";
  useEffect(() => {
    if (missing && !settled.current) router.dismissTo(rateHref);
  }, [missing, router, rateHref]);

  // Al salir sin acabar (el «atrás» del sistema), lo que esperaba difuminarse no entra.
  useEffect(
    () => () => {
      setDraftPhotos(planId, (all) =>
        all.filter((one) => one.stage !== "blur" || (moving.current && one.key !== photoKey)),
      );
    },
    [planId, photoKey],
  );

  if (photo === undefined || (missing && !settled.current)) return null;
  const source = photo.source;
  const url =
    source.kind === "trip"
      ? photoUri(source.tripId, source.photoId, "image")
      : source.kind === "gallery"
        ? source.image.uri
        : null;
  if (url === null) return null;

  /** A la siguiente que espera difuminarse, o de vuelta a Valorar. */
  const next = () => {
    const waiting = draftPhotos(planId).find((one) => one.stage === "blur" && one.key !== photoKey);
    if (waiting === undefined) {
      router.dismissTo(rateHref);
      return;
    }
    moving.current = true;
    router.replace(blurHref(waiting.key));
  };

  const onBlurred = async (blurred: BlurredPhoto): Promise<string | null> => {
    const result = await uploadReviewPhoto(planId, {
      id: photo.key,
      width: blurred.image.width,
      height: blurred.image.height,
      people: "blurred",
      // La foto del álbum de la que sale: si su dueña borra la cuenta, la copia se va con ella.
      blurredFrom: source.kind === "trip" ? source.photoId : undefined,
      image: blurred.image.uri,
      thumb: blurred.thumb.uri,
    });
    if (!result.ok) return t(uploadFailureKey(result));
    settled.current = true;
    // La miniatura de la copia, para verla en Valorar: la herramienta borra la suya al acabar.
    let preview: string | null = null;
    try {
      const copy = new File(Paths.cache, `review-preview-${photo.key}.jpg`);
      if (copy.exists) copy.delete();
      await new File(blurred.thumb.uri).copy(copy);
      preview = copy.uri;
    } catch {
      // Sin la copia, la tesela sale vacía: la foto ya está subida.
    }
    updateDraftPhoto(planId, photo.key, (one) => ({
      ...one,
      stage: "ready",
      uploaded: result.data.mediaId,
      preview,
    }));
    return null;
  };

  return (
    <BlurScreen
      mediaId={photo.key}
      url={url}
      onBlurred={onBlurred}
      onBack={() => {
        settled.current = true;
        setDraftPhotos(planId, (all) => all.filter((one) => one.key !== photo.key));
        next();
      }}
      onDone={next}
    />
  );
}
