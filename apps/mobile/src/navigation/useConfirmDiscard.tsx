import { DiscardDialog } from "@app/ui";
import { usePreventRemove } from "expo-router";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";

export type DiscardKind =
  "stop" | "blur" | "memory" | "memoryEdit" | "pick" | "marks" | "review" | "report";

/**
 * Pregunta antes de salir de una pantalla con cambios sin guardar. Engancha la retirada de la ruta,
 * así que vale igual para la flecha, el «atrás» de Android y el gesto de iOS. La pantalla pinta
 * `dialog` y, al guardar, llama a `allowLeave()` justo antes de navegar. Lo que no es una ruta (un
 * editor en un `Modal`) cierra con `guard(close)`: pregunta antes si hay cambios.
 */
export function useConfirmDiscard(
  dirty: boolean,
  kind: DiscardKind,
): { dialog: ReactNode; allowLeave: () => void; guard: (close: () => void) => void } {
  const { t } = useTranslation();
  // La salida que se ha frenado, a la espera de respuesta.
  const [leave, setLeave] = useState<{ repeat: () => void } | null>(null);
  // Ya se ha dado permiso para salir. Vuelve a proteger cuando no queden cambios y aparezcan otros.
  const [released, setReleased] = useState(false);
  if (released && !dirty) setReleased(false);
  const disablePrevention = usePreventRemove(dirty && !released, ({ repeat }) => {
    setLeave({ repeat });
  });
  // `disablePrevention` vale ya, sin esperar al repintado; el estado deja al hook al día.
  const allowLeave = () => {
    setReleased(true);
    disablePrevention();
  };

  const dialog = (
    <DiscardDialog
      visible={leave !== null}
      title={t(`descartar.${kind}.title`)}
      message={t(`descartar.${kind}.body`)}
      keepLabel={t("descartar.keep")}
      discardLabel={t("descartar.discard")}
      onKeep={() => {
        setLeave(null);
      }}
      onDiscard={() => {
        setLeave(null);
        setReleased(true);
        leave?.repeat();
      }}
    />
  );

  const guard = (close: () => void) => {
    if (dirty && !released) setLeave({ repeat: close });
    else close();
  };

  return { dialog, allowLeave, guard };
}
