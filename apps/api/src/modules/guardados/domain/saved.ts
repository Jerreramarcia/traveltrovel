/** `public`: «Pública en mi perfil» (fase 6b); solo con «Perfil público» encendido. */
export type ListVisibility = "private" | "trip" | "public";

/** Un lugar guardado: copia de los datos de la parada, para que siga si el plan se borra. */
export type SavedPlace = {
  id: string;
  profileId: string;
  planId: string;
  stopId: string;
  planTitle: string;
  name: string;
  kind: string;
  neighborhood: string;
  lat: number;
  lng: number;
  createdAt: Date;
};

/**
 * `profileId` es quien la creó; las de grupo las ven y editan los miembros activos del viaje. Una
 * pública es de su dueña como una privada, y además la ve cualquiera por su enlace y en su perfil.
 */
export type SavedList = {
  id: string;
  profileId: string;
  name: string;
  visibility: ListVisibility;
  tripId: string | null;
  createdAt: Date;
  /**
   * Cuándo la retiró la moderación (pasó a «Solo yo»). Una lista retirada no vuelve a ser pública.
   * Sin la clave, nunca se retiró.
   */
  moderatedAt?: Date | null;
};

/** Un elemento de una lista: o un plan o un lugar guardado. */
export type ListItem = {
  id: string;
  listId: string;
  planId: string | null;
  placeId: string | null;
  createdAt: Date;
};
