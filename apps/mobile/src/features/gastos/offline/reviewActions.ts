import { type QueryClient, useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import { getNetwork } from "../../sinconexion";
import { uuidv7 } from "../../viajes";
import {
  discardReview,
  type OutboxEntry,
  readOutbox,
  requeueReview,
  resolveReview,
} from "./outbox";
import { syncOutbox } from "./syncOutbox";
import { useProfileId } from "./useOutbox";

// Lo que la persona decide en «Cambios por revisar» (spec §2.5). Todo pasa por la cola: la entrada
// vuelve a `pending` (o se crea una nueva) y, con red, se envía; sin red espera. Nunca se llama a la
// API por fuera de la cola.

/**
 * ¿Lo último que se pidió para ese gasto, después del cambio por revisar, fue borrarlo? Entonces no
 * se ofrece volver a crearlo: la última intención era que no existiera.
 */
export function lastIntentIsDelete(entries: OutboxEntry[], entry: OutboxEntry): boolean {
  const later = entries.filter(
    (other) =>
      other.seq > entry.seq && other.tripId === entry.tripId && other.targetId === entry.targetId,
  );
  return entry.kind === "deleteExpense" || later.at(-1)?.kind === "deleteExpense";
}

/** Versión de un gasto recién creado. */
const CREATED_VERSION = 1;

export type ReviewActions = {
  /** `changed` de una edición: reenviarla sobre la versión de la otra persona. */
  keepMine: (entry: OutboxEntry) => Promise<void>;
  /** `changed` de un borrado: borrarlo igualmente, sobre la versión actual. */
  deleteAnyway: (entry: OutboxEntry) => Promise<void>;
  /** `rejected` pasajero: vuelve a la cola sin sus fallos. */
  retry: (entry: OutboxEntry) => Promise<void>;
  /** `deleted`: crearlo de nuevo, con un id nuevo, con lo último que se editó. */
  recreate: (entry: OutboxEntry) => Promise<void>;
  /** `duplicate`: borrar (o deshacer) lo recién creado. */
  deleteMine: (entry: OutboxEntry) => Promise<void>;
  /** `duplicate`: son distintos, solo se quita el aviso (lo creado se queda). */
  different: (entry: OutboxEntry) => Promise<void>;
  /** Descartar lo mío, y lo que se encoló después para lo mismo. */
  discard: (entry: OutboxEntry) => Promise<void>;
};

export function useReviewActions(): ReviewActions {
  const queryClient = useQueryClient();
  const profileId = useProfileId();
  return useMemo(() => {
    const run =
      (action: (profile: string, entry: OutboxEntry) => Promise<void>) =>
      async (entry: OutboxEntry) => {
        if (profileId === null) return;
        await action(profileId, entry);
        sync(profileId, queryClient);
      };
    const resend = run(async (profile, entry) => {
      const version = entry.review?.reason === "changed" ? entry.review.current.version : undefined;
      await requeueReview(
        profile,
        entry.seq,
        version === undefined ? {} : { baseVersion: version },
      );
    });
    return {
      keepMine: resend,
      deleteAnyway: resend,
      retry: run(async (profile, entry) => {
        await requeueReview(profile, entry.seq);
      }),
      recreate: run(async (profile, entry) => {
        // Lo último que se editó: la edición por revisar o una posterior del mismo gasto.
        const later = (await readOutbox(profile)).filter(
          (other) =>
            other.seq > entry.seq &&
            other.tripId === entry.tripId &&
            other.targetId === entry.targetId &&
            other.kind === "updateExpense",
        );
        const payload = (later.at(-1) ?? entry).payload;
        // De una vez: si el guardado falla no queda un gasto nuevo en la cola con el aviso aún a la vista.
        await resolveReview(profile, entry.seq, {
          append: { tripId: entry.tripId, kind: "createExpense", targetId: uuidv7(), payload },
        });
        await invalidate(queryClient, entry.tripId);
      }),
      deleteMine: run(async (profile, entry) => {
        // Lo que iba detrás para lo mismo (p. ej. una edición retenida) sobra: se va a borrar. El
        // borrado va sobre la versión creada (la 1): si otra persona lo editó desde entonces, 409 y
        // se pregunta en vez de borrar su cambio.
        await resolveReview(profile, entry.seq, {
          append:
            entry.kind === "recordSettlement"
              ? { tripId: entry.tripId, kind: "undoSettlement", targetId: entry.targetId }
              : {
                  tripId: entry.tripId,
                  kind: "deleteExpense",
                  targetId: entry.targetId,
                  baseVersion: CREATED_VERSION,
                },
        });
      }),
      different: run(async (profile, entry) => {
        await discardReview(profile, entry.seq, { dependents: false });
      }),
      discard: run(async (profile, entry) => {
        await discardReview(profile, entry.seq);
        await invalidate(queryClient, entry.tripId);
      }),
    };
  }, [profileId, queryClient]);
}

/** Con red, recarga lo del viaje: lo que se descartó deja de verse como provisional. */
async function invalidate(queryClient: QueryClient, tripId: string): Promise<void> {
  if (!getNetwork().online) return;
  await queryClient.invalidateQueries({ queryKey: ["gastos", tripId] });
}

function sync(profileId: string, queryClient: QueryClient): void {
  if (getNetwork().online) void syncOutbox(profileId, { queryClient });
}
