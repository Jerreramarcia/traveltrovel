import type { DomainEvent } from "@app/shared";
import type { EventBus } from "../../../platform/events.js";
import type { Logger } from "../../../platform/observability.js";
import type {
  GroupEvent,
  GuestClaimed,
  InvitationDeclined,
  MemberJoined,
  MemberLeft,
  OrganizerChanged,
  RoleChanged,
} from "../../grupo/index.js";
import { ANONYMOUS_MEMBER_NAME } from "../../grupo/index.js";
import type { ExpenseAdded, PaymentReminded } from "../../gastos/index.js";
import type { AccountDeleted } from "../../identidad/index.js";
import type { PlanApproved, PlanRejected } from "../../planes/index.js";
import type { TripDeleted, TripPlanChanged } from "../../viajes/index.js";
import {
  PLAN_CHANGED_WINDOW_MINUTES,
  type Notification,
  type NotificationDetail,
  type NotificationType,
} from "../domain/notification.js";
import type { NotificationRepository } from "./notification-repository.js";

export type SubscriberDeps = {
  repo: NotificationRepository;
  /** Los miembros activos con cuenta de un viaje (en `app.ts`, sobre `GroupRepository`). */
  activeMembers(tripId: string): Promise<string[]>;
  /** El nombre de una persona con cuenta (sale de `perfil`). */
  profileName(profileId: string): Promise<string>;
  /** Para los fallos de los suscriptores, que nunca se propagan. */
  logger: Pick<Logger, "error">;
  newId(): string;
};

type Draft = {
  type: NotificationType;
  tripId: string | null;
  tripName: string;
  actorProfileId: string | null;
  /** Si no viene, se resuelve con `profileName(actorProfileId)`. */
  actorName?: string | null;
  role?: "traveler" | "spender" | "viewer" | null;
  detail?: NotificationDetail | null;
  subjectProfileId?: string | null;
  occurredAt: Date;
};

/**
 * Crea los avisos de los eventos de `grupo`, `viajes` y `gastos` y limpia los de una cuenta
 * borrada.
 * Los suscriptores nunca lanzan: el bus es síncrono y un error convertiría en un 500 una escritura
 * ya confirmada. Se registra sin datos personales.
 */
export function registerNotificationSubscribers(events: EventBus, deps: SubscriberDeps): void {
  const safely = <E extends DomainEvent>(type: E["type"], handle: (event: E) => Promise<void>) => {
    events.subscribe<E>(type, async (event) => {
      try {
        await handle(event);
      } catch (error) {
        deps.logger.error(`notificaciones: ${type} handler failed`, {
          name: error instanceof Error ? error.name : typeof error,
        });
      }
    });
  };

  // La agrupación de `plan_changed` y `expense_added` (comprobar y luego insertar) no es
  // atómica: en el peor caso, dos eventos concurrentes crean un aviso duplicado.
  async function notify(recipients: string[], draft: Draft): Promise<void> {
    const targets = [...new Set(recipients)].filter((id) => id !== draft.actorProfileId);
    if (targets.length === 0) return;
    const actorName =
      draft.actorName !== undefined
        ? draft.actorName
        : draft.actorProfileId === null
          ? null
          : await deps.profileName(draft.actorProfileId);
    const since = new Date(draft.occurredAt.getTime() - PLAN_CHANGED_WINDOW_MINUTES * 60_000);
    const created: Notification[] = [];
    for (const recipientProfileId of targets) {
      if (
        draft.tripId !== null &&
        (draft.type === "plan_changed" || draft.type === "expense_added")
      ) {
        const recent = await deps.repo.findRecent(
          draft.type,
          recipientProfileId,
          draft.tripId,
          draft.actorProfileId,
          since,
        );
        if (recent) {
          // plan_changed no cambia al agruparse; expense_added cuenta los gastos y deja de
          // detallar uno solo.
          if (draft.type === "expense_added") {
            await deps.repo.regroup(
              recent.id,
              {
                text: null,
                amount: null,
                count: (recent.detail?.count ?? 1) + 1,
                subjectName: null,
              },
              draft.occurredAt,
            );
          }
          continue;
        }
      }
      created.push({
        id: deps.newId(),
        recipientProfileId,
        type: draft.type,
        tripId: draft.tripId,
        tripName: draft.tripName,
        actorProfileId: draft.actorProfileId,
        actorName,
        role: draft.role ?? null,
        detail: draft.detail ?? null,
        subjectProfileId: draft.subjectProfileId ?? null,
        createdAt: draft.occurredAt,
        readAt: null,
      });
    }
    await deps.repo.insertMany(created);
  }

  const base = (e: GroupEvent | TripPlanChanged | TripDeleted) => ({
    tripId: e.tripId,
    tripName: e.tripName,
    actorProfileId: e.actorProfileId,
    occurredAt: e.occurredAt,
  });

  // `activeMembers` se lee después de la escritura (el evento se publica tras confirmarla): en
  // `MemberJoined` el que entra ya cuenta como miembro (por eso se excluye al autor) y en
  // `MemberLeft` el que sale ya no.
  safely<MemberJoined>("grupo.MemberJoined", async (e) =>
    notify(await deps.activeMembers(e.tripId), { ...base(e), type: "member_joined" }),
  );
  safely<MemberLeft>("grupo.MemberLeft", async (e) =>
    notify(await deps.activeMembers(e.tripId), { ...base(e), type: "member_left" }),
  );
  safely<OrganizerChanged>("grupo.OrganizerChanged", (e) =>
    notify([e.newOrganizerProfileId], { ...base(e), type: "organizer_changed" }),
  );
  safely<RoleChanged>("grupo.RoleChanged", (e) =>
    notify([e.targetProfileId], {
      ...base(e),
      type: "role_changed",
      role: e.role === "organizer" ? null : e.role,
    }),
  );
  safely<InvitationDeclined>("grupo.InvitationDeclined", (e) =>
    notify([e.organizerProfileId], {
      ...base(e),
      type: "invitation_declined",
      actorName: e.inviteeName,
    }),
  );
  safely<TripPlanChanged>("viajes.TripPlanChanged", async (e) =>
    notify(await deps.activeMembers(e.tripId), { ...base(e), type: "plan_changed" }),
  );
  safely<TripDeleted>("viajes.TripDeleted", (e) =>
    // El viaje ya no existe: el aviso no lleva a ninguna parte.
    notify(e.recipientProfileIds, { ...base(e), tripId: null, type: "trip_deleted" }),
  );
  // La ficha reclamada no publica `MemberJoined`: este suscriptor da los dos avisos. El organizador
  // recibe `guest_claimed` y el resto del grupo, el mismo «se unió» de siempre.
  safely<GuestClaimed>("grupo.GuestClaimed", async (e) => {
    await notify([e.organizerProfileId], {
      ...base(e),
      type: "guest_claimed",
      detail: { text: null, amount: null, count: null, subjectName: e.guestName },
      // Quien ocupó la ficha: si borra su cuenta, el nombre de la ficha se anonimiza.
      subjectProfileId: e.memberProfileId,
    });
    const others = (await deps.activeMembers(e.tripId)).filter((id) => id !== e.organizerProfileId);
    await notify(others, { ...base(e), type: "member_joined" });
  });
  safely<ExpenseAdded>("gastos.ExpenseAdded", (e) =>
    notify(e.recipientProfileIds, {
      type: "expense_added",
      tripId: e.tripId,
      tripName: e.tripName,
      actorProfileId: e.actorProfileId,
      occurredAt: e.occurredAt,
      detail: { text: e.description, amount: e.converted, count: 1, subjectName: null },
    }),
  );
  safely<PaymentReminded>("gastos.PaymentReminded", (e) =>
    notify([e.debtorProfileId], {
      type: "payment_reminder",
      tripId: e.tripId,
      tripName: e.tripName,
      actorProfileId: e.actorProfileId,
      actorName: e.actorName,
      occurredAt: e.occurredAt,
      detail: { text: null, amount: e.amount, count: null, subjectName: e.creditorName },
      subjectProfileId: e.creditorProfileId,
    }),
  );
  // Los avisos de la revisión no son de un viaje: `tripName` lleva el título del plan y no hay
  // `tripId`. Los manda el sistema, no una persona.
  safely<PlanApproved>("planes.PlanApproved", (e) =>
    notify([e.authorProfileId], {
      type: "plan_approved",
      tripId: null,
      tripName: e.planTitle,
      actorProfileId: null,
      actorName: null,
      occurredAt: e.occurredAt,
    }),
  );
  safely<PlanRejected>("planes.PlanRejected", (e) =>
    notify([e.authorProfileId], {
      type: "plan_rejected",
      tripId: null,
      tripName: e.planTitle,
      actorProfileId: null,
      actorName: null,
      occurredAt: e.occurredAt,
    }),
  );
  safely<AccountDeleted>("identidad.AccountDeleted", async (e) => {
    await deps.repo.deleteReceivedBy(e.profileId);
    await deps.repo.anonymizeActor(e.profileId, ANONYMOUS_MEMBER_NAME);
    await deps.repo.anonymizeSubject(e.profileId, ANONYMOUS_MEMBER_NAME);
  });
}
