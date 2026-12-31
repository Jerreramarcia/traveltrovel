import { DomainError } from "@app/shared";
import type {
  AuthorNames,
  HiddenCreators,
  PlacedBy,
  PlanMediaFile,
  PlanMediaItem,
  PlanMediaReader,
  PlanMediaRow,
  PlanMediaWriter,
  SavedPlans,
  ProfileLink,
  TripBudget,
  TripForEvidence,
  TripForPlan,
  TripMediaPicker,
  TripSource,
} from "../application/ports.js";

/** Planes guardados por perfil: el fake de `guardados` (tarea 8). */
export class FakeSavedPlans implements SavedPlans {
  private readonly saved = new Set<string>();
  save(profileId: string, planId: string): void {
    this.saved.add(`${profileId}#${planId}`);
  }
  isSaved(profileId: string, planId: string): Promise<boolean> {
    return Promise.resolve(this.saved.has(`${profileId}#${planId}`));
  }
}

/** Nombres y enlaces: el `@usuario` solo de quien tiene «Perfil público» (`publicUsername`). */
export class FakeAuthorNames implements AuthorNames {
  private readonly usernames = new Map<string, string>();
  constructor(private readonly names: Record<string, string> = {}) {}
  publicUsername(profileId: string, username: string): void {
    this.usernames.set(profileId, username);
  }
  profileOf(profileId: string): Promise<{ name: string; link: ProfileLink | null }> {
    return Promise.resolve({
      name: this.names[profileId] ?? "",
      link: { username: this.usernames.get(profileId) ?? null, profileId },
    });
  }
}

/** Los creadores que oculta cada persona: el fake de `comunidad`. */
export class FakeHiddenCreators implements HiddenCreators {
  private readonly hidden = new Map<string, string[]>();
  hide(profileId: string, creatorId: string): void {
    this.hidden.set(profileId, [...(this.hidden.get(profileId) ?? []), creatorId]);
  }
  of(profileId: string): Promise<string[]> {
    return Promise.resolve([...(this.hidden.get(profileId) ?? [])]);
  }
}

/** Los medios de los planes por versión, con bytes de mentira. */
export class FakePlanMediaReader implements PlanMediaReader {
  private readonly items: (PlanMediaItem & {
    planId: string;
    version: number;
    bytes: Uint8Array;
  })[] = [];
  readonly served: { mediaId: string; variant: string; range: string | undefined }[] = [];

  add(
    planId: string,
    version: number,
    item: Partial<PlanMediaItem> & { id: string },
    bytes = new Uint8Array(100).fill(7),
  ): void {
    this.items.push({
      kind: "photo",
      stopId: null,
      width: 1600,
      height: 1200,
      durationSeconds: null,
      position: this.items.length,
      ...item,
      planId,
      version,
      bytes,
    });
  }

  listForPlan(planId: string, version: number): Promise<PlanMediaItem[]> {
    return Promise.resolve(
      this.items
        .filter((i) => i.planId === planId && i.version === version)
        .sort((a, b) => a.position - b.position)
        .map(({ id, kind, stopId, width, height, durationSeconds, position }) => ({
          id,
          kind,
          stopId,
          width,
          height,
          durationSeconds,
          position,
        })),
    );
  }

  serve(
    planId: string,
    version: number,
    mediaId: string,
    variant: "main" | "preview",
    rangeHeader?: string,
  ): Promise<PlanMediaFile | null> {
    const item = this.items.find(
      (i) => i.id === mediaId && i.planId === planId && i.version === version,
    );
    if (!item) return Promise.resolve(null);
    this.served.push({ mediaId, variant, range: rangeHeader });
    const match = rangeHeader ? /^bytes=(\d+)-(\d*)$/.exec(rangeHeader) : null;
    const offset = match ? Number(match[1]) : 0;
    if (match && offset >= item.bytes.length) {
      return Promise.resolve({ kind: "unsatisfiable", size: item.bytes.length });
    }
    const end = match && match[2] ? Number(match[2]) + 1 : item.bytes.length;
    const slice = match ? item.bytes.slice(offset, end) : item.bytes;
    return Promise.resolve({
      kind: "file",
      body: new Blob([slice.slice().buffer]).stream(),
      contentType: item.kind === "video" && variant === "main" ? "video/mp4" : "image/jpeg",
      size: item.bytes.length,
      range: match ? { offset, length: slice.length } : null,
    });
  }
}

/** El itinerario de un viaje por persona: el fake de `TripSource` (lo implementa `app.ts` sobre `viajes`). */
export class FakeTripSource implements TripSource {
  private readonly trips = new Map<
    string,
    { data: Omit<TripForPlan, "role">; members: Map<string, "organizer" | "traveler"> }
  >();

  add(
    tripId: string,
    data: Omit<TripForPlan, "role">,
    members: Record<string, "organizer" | "traveler">,
  ): void {
    this.trips.set(tripId, { data, members: new Map(Object.entries(members)) });
  }

  remove(tripId: string): void {
    this.trips.delete(tripId);
  }

  setRole(tripId: string, profileId: string, role: "organizer" | "traveler"): void {
    this.trips.get(tripId)?.members.set(profileId, role);
  }

  setStops(tripId: string, stops: TripForPlan["stops"]): void {
    const trip = this.trips.get(tripId);
    if (trip) trip.data = { ...trip.data, stops };
  }

  readForEvidence(tripId: string): Promise<TripForEvidence | null> {
    const trip = this.trips.get(tripId);
    if (!trip) return Promise.resolve(null);
    const { startDate, days } = trip.data.trip;
    const end = new Date(`${startDate}T00:00:00Z`);
    end.setUTCDate(end.getUTCDate() + days - 1);
    return Promise.resolve({
      startDate,
      endDate: end.toISOString().slice(0, 10),
      stops: trip.data.stops.map((s) => ({ id: s.id, dayNumber: s.dayNumber })),
    });
  }

  readForPlan(profileId: string, tripId: string): Promise<TripForPlan> {
    const trip = this.trips.get(tripId);
    const role = trip?.members.get(profileId);
    if (!trip || !role) return Promise.reject(new DomainError("NOT_FOUND", "No encontrado", 404));
    if (role !== "organizer")
      return Promise.reject(new DomainError("FORBIDDEN", "Sin permiso", 403));
    return Promise.resolve({ ...structuredClone(trip.data), role });
  }
}

export class FakeTripBudget implements TripBudget {
  value: number | null = null;
  perPersonPerDay(): Promise<number | null> {
    return Promise.resolve(this.value);
  }
}

type Evidence = {
  /** La parada del viaje donde está colocada. */
  stopId?: string | null;
  takenAt: string | null;
  dayNumber: number | null;
  placedBy: PlacedBy | null;
};
type FakeTripMedia = {
  id: string;
  kind: "photo" | "video";
  present: boolean;
  visible: boolean;
  evidence: Evidence;
};

/** `TripMediaPicker` y `PlanMediaWriter` juntos y en memoria: los medios del viaje y los del plan. */
export class FakeMedia implements TripMediaPicker, PlanMediaWriter {
  private readonly tripMedia = new Map<string, FakeTripMedia>();
  rows: (PlanMediaRow & { planId: string; version: number })[] = [];
  tripGone = false;
  deletedVersions: { planId: string; version: number }[] = [];
  deletedPlans: string[] = [];
  copyCalls = 0;
  private counter = 0;

  addTrip(
    id: string,
    kind: "photo" | "video" = "photo",
    visible = true,
    evidence: Evidence = { takenAt: null, dayNumber: null, placedBy: null },
  ): void {
    this.tripMedia.set(id, { id, kind, present: true, visible, evidence });
  }

  /** Todas las fotos del viaje (el fake no separa viajes). */
  photoEvidence() {
    return Promise.resolve(
      [...this.tripMedia.values()].flatMap((m) =>
        m.present && m.kind === "photo"
          ? [{ id: m.id, ...m.evidence, stopId: m.evidence.stopId ?? null }]
          : [],
      ),
    );
  }

  listBySources(sourceMediaIds: string[]) {
    const wanted = new Set(sourceMediaIds);
    return Promise.resolve(
      this.rows
        .filter(
          (r) =>
            (r.sourceMediaId !== null && wanted.has(r.sourceMediaId)) ||
            (r.blurredFrom !== null && wanted.has(r.blurredFrom)),
        )
        .map(({ id, planId, version, sourceMediaId, blurredFrom }) => ({
          id,
          planId,
          version,
          sourceMediaId,
          blurredFrom,
        })),
    );
  }

  removeTrip(id: string): void {
    const m = this.tripMedia.get(id);
    if (m) m.present = false;
  }

  getForPlan(_profileId: string, _tripId: string, mediaIds: string[]) {
    if (this.tripGone) return Promise.reject(new DomainError("NOT_FOUND", "No encontrado", 404));
    return Promise.resolve(
      mediaIds.flatMap((id) => {
        const m = this.tripMedia.get(id);
        return m?.present ? [{ id: m.id, kind: m.kind, visibleToProfile: m.visible }] : [];
      }),
    );
  }

  listForPlan(planId: string, version: number): Promise<PlanMediaRow[]> {
    return Promise.resolve(
      this.rows
        .filter((r) => r.planId === planId && r.version === version)
        .sort((a, b) => a.position - b.position)
        .map(
          ({
            id,
            kind,
            stopId,
            width,
            height,
            durationSeconds,
            position,
            sourceMediaId,
            blurredFrom,
            people,
          }) => ({
            id,
            kind,
            stopId,
            width,
            height,
            durationSeconds,
            position,
            sourceMediaId,
            blurredFrom,
            people,
          }),
        ),
    );
  }

  async copyFromTrip(
    profileId: string,
    input: Parameters<PlanMediaWriter["copyFromTrip"]>[1],
  ): Promise<Awaited<ReturnType<PlanMediaWriter["copyFromTrip"]>>> {
    this.copyCalls += 1;
    const found = await this.getForPlan(
      profileId,
      input.tripId,
      input.items.map((i) => i.mediaId),
    );
    const usable = new Set(found.filter((m) => m.visibleToProfile).map((m) => m.id));
    const missing = [...new Set(input.items.map((i) => i.mediaId))].filter((id) => !usable.has(id));
    if (missing.length > 0) return { missing, media: [] };
    const media: {
      id: string;
      stopId: string | null;
      position: number;
      people: "none" | "blurred" | "permission";
    }[] = [];
    for (const item of input.items) {
      const id = `00000000-0000-7000-8d05-c${String(++this.counter).padStart(11, "0")}`;
      media.push({
        id,
        stopId: item.stopId,
        position: item.position,
        people: item.people ?? "none",
      });
      this.rows.push({
        id,
        planId: input.planId,
        version: input.version,
        kind: this.tripMedia.get(item.mediaId)?.kind ?? "photo",
        stopId: item.stopId,
        width: 1600,
        height: 1200,
        durationSeconds: null,
        position: item.position,
        sourceMediaId: item.mediaId,
        blurredFrom: null,
        people: item.people ?? "none",
      });
    }
    return { missing: [], media };
  }

  copyFromPlanCalls = 0;
  /** Con `true`, copiar de una versión a otra falla (como R2 caído). */
  failPlanCopy = false;

  copyFromPlan(input: Parameters<PlanMediaWriter["copyFromPlan"]>[0]) {
    this.copyFromPlanCalls += 1;
    if (this.failPlanCopy) return Promise.reject(new Error("R2 caído"));
    const from = new Map(
      this.rows
        .filter((r) => r.planId === input.planId && r.version === input.fromVersion)
        .map((r) => [r.id, r]),
    );
    const media: Awaited<ReturnType<PlanMediaWriter["copyFromPlan"]>> = [];
    for (const item of input.items) {
      const row = from.get(item.mediaId);
      if (!row) return Promise.reject(new Error(`No existe ${item.mediaId}`));
      const id = `00000000-0000-7000-8d05-d${String(++this.counter).padStart(11, "0")}`;
      this.rows.push({
        ...row,
        id,
        version: input.toVersion,
        stopId: item.stopId,
        position: item.position,
        people: item.people,
      });
      media.push({
        id,
        fromId: row.id,
        stopId: item.stopId,
        position: item.position,
        people: item.people,
      });
    }
    return Promise.resolve(media);
  }

  removeMany(planId: string, version: number, mediaIds: string[]): Promise<void> {
    const gone = new Set(mediaIds);
    this.rows = this.rows.filter(
      (r) => r.planId !== planId || r.version !== version || !gone.has(r.id),
    );
    return Promise.resolve();
  }

  putBlurredPhoto(input: Parameters<PlanMediaWriter["putBlurredPhoto"]>[0]) {
    // Como `medios`: el mismo id con lo mismo es un reintento; con otra cosa, 409 (sin mirar bytes).
    const existing = this.rows.find((r) => r.id === input.id);
    if (existing) {
      const same =
        existing.planId === input.planId &&
        existing.version === input.version &&
        existing.stopId === input.stopId &&
        existing.width === input.width &&
        existing.height === input.height &&
        existing.blurredFrom === (input.blurredFrom ?? null);
      if (!same)
        return Promise.reject(new DomainError("ID_CONFLICT", "Ese id ya está en uso", 409));
      return Promise.resolve({ id: existing.id });
    }
    const id = input.id ?? `00000000-0000-7000-8d05-b${String(++this.counter).padStart(11, "0")}`;
    this.rows.push({
      id,
      planId: input.planId,
      version: input.version,
      kind: "photo",
      stopId: input.stopId,
      width: input.width,
      height: input.height,
      durationSeconds: null,
      position: input.position,
      sourceMediaId: input.sourceMediaId ?? null,
      blurredFrom: input.blurredFrom ?? null,
      people: input.people ?? "blurred",
    });
    return Promise.resolve({ id });
  }

  arrange(planId: string, version: number, keep: Parameters<PlanMediaWriter["arrange"]>[2]) {
    const wanted = new Map(keep.map((k) => [k.mediaId, k]));
    this.rows = this.rows.filter(
      (r) => r.planId !== planId || r.version !== version || wanted.has(r.id),
    );
    for (const r of this.rows) {
      const k = r.planId === planId && r.version === version ? wanted.get(r.id) : undefined;
      if (k) Object.assign(r, { stopId: k.stopId, position: k.position, people: k.people });
    }
    return Promise.resolve([]);
  }

  deleteVersion(planId: string, version: number): Promise<void> {
    this.deletedVersions.push({ planId, version });
    this.rows = this.rows.filter((r) => r.planId !== planId || r.version !== version);
    return Promise.resolve();
  }

  deletePlan(planId: string): Promise<void> {
    this.deletedPlans.push(planId);
    this.rows = this.rows.filter((r) => r.planId !== planId);
    return Promise.resolve();
  }
}
