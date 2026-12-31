import { DiscardDialog } from "@app/ui";
import { type Href, useRouter } from "expo-router";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { useToast } from "../../lib/toast";
import { creatorHref, needAccountHref, useIsGuest } from "../planes";
import { getNetwork } from "../sinconexion";
import type { Review, ReviewPermission } from "./api";
import { useDeleteReview, useToggleHiddenCreator } from "./hooks";

/**
 * Lo que hacen las tarjetas de reseña de un plan (en Reseñas y en la ficha): abrir sus fotos y la
 * página de su autor, denunciar, dejar de ver a quien la escribió, editar y borrar la propia (con confirmación). Sin
 * cuenta, denunciar y dejar de ver llevan a «Crea tu cuenta». `dialog` es la confirmación de
 * borrar: quien lo usa lo pinta.
 */
export function useReviewActions(planId: string): {
  handlers: (review: Review) => {
    onOpenPhoto: (mediaId: string) => void;
    onReport: () => void;
    onHide: () => void;
    onEdit: () => void;
    onDelete: () => void;
    onOpenAuthor: () => void;
  };
  dialog: ReactNode;
} {
  const { t } = useTranslation();
  const router = useRouter();
  const toast = useToast();
  const guest = useIsGuest();
  const remove = useDeleteReview();
  const hide = useToggleHiddenCreator();
  const [deleting, setDeleting] = useState<Review | null>(null);

  const failed = (key: "comunidad.reviews.deleteError" | "comunidad.reviews.hideError") => {
    toast.show({ message: t(getNetwork().online ? key : "sinconexion.needsNetwork") });
  };
  const confirmDelete = async (review: Review) => {
    setDeleting(null);
    try {
      await remove.mutateAsync({ reviewId: review.id, planId });
      toast.show({ message: t("comunidad.reviews.deleted") });
    } catch {
      failed("comunidad.reviews.deleteError");
    }
  };
  const hideAuthor = async (review: Review) => {
    const profileId = review.author.profileLink?.profileId;
    if (profileId === undefined) return;
    try {
      await hide.mutateAsync({ profileId, hidden: true });
      toast.show({ message: t("comunidad.reviews.hidden", { name: review.author.name }) });
    } catch {
      failed("comunidad.reviews.hideError");
    }
  };

  const handlers = (review: Review) => ({
    onOpenPhoto: (mediaId: string) => {
      router.push(`/planes/${planId}/foto/${mediaId}?resena=${review.id}` as Href);
    },
    onReport: () => {
      router.push(
        guest
          ? needAccountHref(planId, "denunciar")
          : (`/planes/${planId}/denunciar?target=review&id=${review.id}` as Href),
      );
    },
    onHide: () => {
      if (guest) router.push(needAccountHref(planId, "ocultar"));
      else void hideAuthor(review);
    },
    onEdit: () => {
      router.push(`/planes/${planId}/valorar?resena=${review.id}` as Href);
    },
    onDelete: () => {
      setDeleting(review);
    },
    // La página de quien la escribió (spec §2.3.4); sin enlace (cuenta borrada), nada.
    onOpenAuthor: () => {
      const link = review.author.profileLink;
      if (link !== null) router.push(creatorHref(link));
    },
  });

  const dialog = (
    <DiscardDialog
      visible={deleting !== null}
      title={t("comunidad.reviews.deleteTitle")}
      message={t("comunidad.reviews.deleteBody")}
      keepLabel={t("comunidad.reviews.deleteCancel")}
      discardLabel={t("comunidad.reviews.deleteConfirm")}
      onKeep={() => {
        setDeleting(null);
      }}
      onDiscard={() => {
        if (deleting !== null) void confirmDelete(deleting);
      }}
    />
  );
  return { handlers, dialog };
}

/**
 * El botón de escribir según el permiso: «Escribir reseña» si puedo (sin cuenta lleva a «Crea tu
 * cuenta»), «Editar tu reseña» si ya tengo una visible, el texto de quién puede reseñar si no viajé
 * con el plan o el viaje no ha empezado, y nada en el resto (el autor, una reseña oculta).
 */
export function useWriteAction(
  planId: string,
  permission: ReviewPermission | undefined,
): { kind: "button"; label: string; onPress: () => void } | { kind: "text"; text: string } | null {
  const { t } = useTranslation();
  const router = useRouter();
  if (permission === undefined) return null;
  if (permission.myReviewId !== null) {
    const id = permission.myReviewId;
    return {
      kind: "button",
      label: t("comunidad.reviews.edit"),
      onPress: () => {
        router.push(`/planes/${planId}/valorar?resena=${id}` as Href);
      },
    };
  }
  if (permission.allowed || permission.reason === "no_session") {
    const href: Href = permission.allowed
      ? (`/planes/${planId}/valorar` as Href)
      : needAccountHref(planId, "valorar");
    return {
      kind: "button",
      label: t("comunidad.reviews.write"),
      onPress: () => {
        router.push(href);
      },
    };
  }
  if (permission.reason === "not_traveled" || permission.reason === "not_started") {
    return { kind: "text", text: t("comunidad.reviews.onlyTravelers") };
  }
  return null;
}
