import type { paths } from "@app/contracts/client";
import { getApiClient } from "../../lib/api";
import { guarded } from "../../lib/apiResult";

// Llamadas de perfil y cuentas conectadas. Ninguna lanza: devuelven `ApiResult`.
// Nunca se registra lo que viaja (perfil, datos exportados, preferencias).

export type Profile =
  paths["/v1/perfil/yo"]["get"]["responses"][200]["content"]["application/json"];
export type ProfilePatch = NonNullable<
  paths["/v1/perfil/yo"]["patch"]["requestBody"]
>["content"]["application/json"];
export type DataExport =
  paths["/v1/perfil/yo/datos"]["get"]["responses"][200]["content"]["application/json"];
export type LoginMethod = "password" | "google";

export const getMyProfile = async () =>
  await guarded<Profile>(async () => await getApiClient().GET("/v1/perfil/yo"));

export const patchMyProfile = async (body: ProfilePatch) =>
  await guarded<Profile>(async () => await getApiClient().PATCH("/v1/perfil/yo", { body }));

export const getMyData = async () =>
  await guarded<DataExport>(async () => await getApiClient().GET("/v1/perfil/yo/datos"));

export const deleteMyAccount = async () =>
  await guarded<undefined>(
    async () =>
      await getApiClient().DELETE("/v1/perfil/yo", { body: { confirmation: "ELIMINAR" } }),
  );

export const getLoginMethods = async () =>
  await guarded<{ methods: LoginMethod[] }>(
    async () => await getApiClient().GET("/v1/identidad/cuentas"),
  );

export const unlinkGoogle = async () =>
  await guarded<undefined>(async () => await getApiClient().DELETE("/v1/identidad/cuentas/google"));
