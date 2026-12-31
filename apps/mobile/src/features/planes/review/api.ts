import type { paths } from "@app/contracts/client";
import { getApiClient } from "../../../lib/api";
import { guarded } from "../../../lib/apiResult";

// Llamadas de «Revisar planes» (solo cuentas revisoras: al resto la API responde 404). Ninguna
// lanza: devuelven `ApiResult`.

type Json<T> = T extends { content: { "application/json": infer B } } ? B : never;

const QUEUE = "/v1/revision/planes";
const ONE = "/v1/revision/planes/{planId}";
const APPROVE = "/v1/revision/planes/{planId}/aprobar";
const REJECT = "/v1/revision/planes/{planId}/rechazar";
const FEATURE = "/v1/revision/planes/{planId}/destacar";

// El cliente generado pierde el `null` del ritmo y del nivel de precio; en un plan enviado siempre
// vienen (la API no deja enviar sin ellos).
export type ReviewPlan = Json<paths[typeof ONE]["get"]["responses"][200]>;
export type RejectInput = Json<NonNullable<paths[typeof REJECT]["post"]["requestBody"]>>;
export type ApproveInput = Json<NonNullable<paths[typeof APPROVE]["post"]["requestBody"]>>;
export type BadgeEvidence = NonNullable<ReviewPlan["badge"]["evidence"]>;

const of = (planId: string) => ({ params: { path: { planId } } });

/** Los planes enviados, el más antiguo primero. */
export const listReviewQueue = async () =>
  await guarded(async () => await getApiClient().GET(QUEUE));

export const getReviewPlan = async (planId: string) =>
  await guarded(async () => await getApiClient().GET(ONE, of(planId)));

/** Sin `input`, sin cuerpo; con la insignia pedida, `input.badge` es obligatorio. */
export const approvePlan = async (planId: string, input?: ApproveInput) =>
  await guarded(
    async () =>
      await getApiClient().POST(APPROVE, {
        ...of(planId),
        ...(input === undefined ? {} : { body: input }),
      }),
  );

export const rejectPlan = async (planId: string, body: RejectInput) =>
  await guarded(async () => await getApiClient().POST(REJECT, { ...of(planId), body }));

export const featurePlan = async (planId: string, featured: boolean) =>
  await guarded(
    async () => await getApiClient().POST(FEATURE, { ...of(planId), body: { featured } }),
  );
