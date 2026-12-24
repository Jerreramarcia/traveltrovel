import type {
  AuthorNames,
  PlanMediaFile,
  PlanMediaItem,
  PlanMediaReader,
  SavedPlans,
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

export class FakeAuthorNames implements AuthorNames {
  constructor(private readonly names: Record<string, string> = {}) {}
  nameOf(profileId: string): Promise<string | null> {
    return Promise.resolve(this.names[profileId] ?? null);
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
