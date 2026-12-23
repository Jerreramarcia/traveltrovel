import type { paths } from "@app/contracts/client";

// Tipos de la maqueta, sacados de las rutas del cliente (la app no importa la raíz de
// `@app/contracts`, solo `/client` y `/schemas`).

type Json<T> = T extends { content: { "application/json": infer B } } ? B : never;

export type Trip = Json<paths["/v1/viajes/{tripId}"]["get"]["responses"][200]>;
export type TripSummary = Json<paths["/v1/viajes"]["get"]["responses"][200]>["trips"][number];
export type Stop = Trip["days"][number]["stops"][number];
export type Place = Trip["destination"];
export type Travel = NonNullable<Stop["travelFromPrevious"]>;
export type Profile = Json<paths["/v1/perfil/yo"]["get"]["responses"][200]>;
export type Session = Json<paths["/v1/identidad/renovar"]["post"]["responses"][200]>;
export type StopCreate = NonNullable<
  paths["/v1/viajes/{tripId}/paradas"]["post"]["requestBody"]
>["content"]["application/json"];
export type StopPatch = NonNullable<
  paths["/v1/viajes/{tripId}/paradas/{stopId}"]["patch"]["requestBody"]
>["content"]["application/json"];
export type Travelers = Json<paths["/v1/viajes/{tripId}/viajeros"]["get"]["responses"][200]>;
export type Traveler = Travelers["members"][number];
export type Invitation = Json<
  paths["/v1/viajes/{tripId}/invitaciones/enlace"]["put"]["responses"][200]
>;
export type NotificationPage = Json<paths["/v1/notificaciones"]["get"]["responses"][200]>;
export type AppNotification = NotificationPage["items"][number];
