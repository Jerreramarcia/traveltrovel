import { useRouter } from "expo-router";
import { useRef } from "react";
import { useTranslation } from "react-i18next";
import { useGoBack } from "../../../navigation/useGoBack";
import { type BlurredPhoto, BlurScreen, photoUri, uploadDraftPhoto } from "../../medios";
import { uuidv7 } from "../../viajes";
import { planMediaUri } from "../api";
import { itemsOf, withStopItems } from "./album";
import { isBlurredCopy, isPlanCopy, originalOf, samePhoto } from "./blurredCopies";
import { saveErrorKey, useSaveErrorText } from "./parts";
import { type StopContext, WithStopMedia } from "./StopMedia";

/**
 * Difuminar una foto del borrador: la herramienta de `medios` con lo que toca al plan. La foto
 * difuminada se sube como foto nueva del plan (la del viaje no cambia) y sustituye en la parada a
 * la que se difuminó.
 */
export function PlanBlurScreen({
  planId,
  stopId,
  mediaId,
}: {
  planId: string;
  stopId: string;
  mediaId: string;
}) {
  return (
    <WithStopMedia planId={planId} stopId={stopId}>
      {(context) => <PlanBlur context={context} mediaId={mediaId} />}
    </WithStopMedia>
  );
}

function PlanBlur({ context, mediaId }: { context: StopContext; mediaId: string }) {
  const { draft, tools, stop, tripId } = context;
  const { t } = useTranslation();
  const router = useRouter();
  const chooseHref = `/publicar/${draft.planId}/fotos/${stop.id}` as const;
  const goBack = useGoBack(chooseHref);
  const saveErrorText = useSaveErrorText();
  // Del plan: elegida como suya, una difuminada o una que el plan ya publicó (`tripCopies`).
  const fromPlan =
    draft.selection.some(
      (item) => item.source.kind === "plan" && item.source.mediaId === mediaId,
    ) || isPlanCopy(draft, mediaId);
  const url =
    fromPlan || tripId === null
      ? planMediaUri(draft.planId, mediaId, "imagen")
      : photoUri(tripId, mediaId, "image");
  // La ya subida, por si falla guardar el borrador: reintentar no la sube otra vez.
  const uploaded = useRef<{ photo: BlurredPhoto; mediaId: string } | null>(null);

  /** Sube la difuminada al plan; el id que le da la API, o el texto del error. */
  const upload = async (photo: BlurredPhoto): Promise<{ id: string } | { error: string }> => {
    if (uploaded.current?.photo === photo) return { id: uploaded.current.mediaId };
    // La foto del viaje de la que sale, también al volver a difuminar desde una copia.
    const from = originalOf(draft, mediaId);
    const blurredFrom = fromPlan && from === mediaId ? undefined : from;
    const result = await uploadDraftPhoto(draft.planId, {
      id: uuidv7(),
      stopId: stop.id,
      ...(blurredFrom === undefined ? {} : { blurredFrom }),
      width: photo.image.width,
      height: photo.image.height,
      image: photo.image.uri,
      thumb: photo.thumb.uri,
    });
    if (!result.ok) {
      return {
        error: t(
          result.code === "TOO_MANY_PHOTOS"
            ? "planes.publish.media.maxPhotos"
            : saveErrorKey(result.status),
        ),
      };
    }
    // Ya se sabe, aunque después no se guarde el borrador.
    if (blurredFrom !== undefined) {
      tools.noteBlurredCopy({ mediaId: result.data.mediaId, blurredFrom });
    }
    uploaded.current = { photo, mediaId: result.data.mediaId };
    return { id: result.data.mediaId };
  };

  const onBlurred = async (photo: BlurredPhoto): Promise<string | null> => {
    const sent = await upload(photo);
    if ("error" in sent) return sent.error;
    const newId = sent.id;
    const result = await tools.save((latest) => {
      const items = itemsOf(latest.selection, stop.id);
      // Sustituye a todo lo que hubiera de esta foto: ella misma y sus copias anteriores.
      const same = (item: (typeof items)[number]) =>
        samePhoto(latest, item.source.mediaId, mediaId);
      // En las demás paradas la original (o una copia sin difuminar) sale también: con una copia
      // difuminada solo se publica con permiso. Las difuminadas y las «con permiso» se quedan.
      const others = latest.selection.filter(
        (one) =>
          one.stopId === stop.id ||
          !same(one) ||
          one.people === "permission" ||
          isBlurredCopy(latest, one.source.mediaId),
      );
      const at = items.findIndex(same);
      const item = {
        stopId: stop.id,
        source: { kind: "plan" as const, mediaId: newId },
        position: 0,
        people: "blurred" as const,
      };
      const next = items.filter((one) => !same(one));
      next.splice(at >= 0 ? at : next.length, 0, item);
      return { selection: withStopItems(others, stop.id, next) };
    });
    return result.ok ? null : saveErrorText(draft, result);
  };

  return (
    <BlurScreen
      mediaId={mediaId}
      url={url}
      onBack={goBack}
      onBlurred={onBlurred}
      onDone={() => {
        router.dismissTo(chooseHref);
      }}
    />
  );
}
