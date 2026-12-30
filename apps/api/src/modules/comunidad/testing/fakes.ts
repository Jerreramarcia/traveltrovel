import type { ProfileLink } from "@app/contracts";
import type {
  AuthorNames,
  EligibleTrip,
  PlanFacts,
  PlanFactsResult,
  ProfileLinks,
  ReviewEligibility,
  ReviewMediaFile,
  ReviewMediaKeys,
  ReviewMediaStore,
} from "../application/ports.js";

export class FakeEligibility implements ReviewEligibility {
  private readonly trips = new Map<string, EligibleTrip[]>();
  set(profileId: string, planId: string, trips: EligibleTrip[]): void {
    this.trips.set(`${profileId}#${planId}`, trips);
  }
  tripsFor(profileId: string, planId: string): Promise<EligibleTrip[]> {
    return Promise.resolve(structuredClone(this.trips.get(`${profileId}#${planId}`) ?? []));
  }
}

export class FakePlanFacts implements PlanFacts {
  private readonly plans = new Map<string, PlanFactsResult>();
  set(planId: string, facts: PlanFactsResult): void {
    this.plans.set(planId, facts);
  }
  of(planId: string): Promise<PlanFactsResult | null> {
    return Promise.resolve(this.plans.get(planId) ?? null);
  }
}

export class FakeAuthorNames implements AuthorNames {
  constructor(private readonly names: Record<string, string> = {}) {}
  set(profileId: string, name: string): void {
    this.names[profileId] = name;
  }
  nameOf(profileId: string): Promise<string | null> {
    return Promise.resolve(this.names[profileId] ?? null);
  }
}

export class FakeProfileLinks implements ProfileLinks {
  private readonly usernames = new Map<string, string | null>();
  set(profileId: string, username: string | null): void {
    this.usernames.set(profileId, username);
  }
  linkOf(profileId: string): Promise<ProfileLink | null> {
    if (!this.usernames.has(profileId)) return Promise.resolve(null);
    return Promise.resolve({ username: this.usernames.get(profileId) ?? null, profileId });
  }
}

const reviewKeys = (reviewId: string, mediaId: string): ReviewMediaKeys => ({
  mainKey: `reviews/${reviewId}/${mediaId}/main.jpg`,
  previewKey: `reviews/${reviewId}/${mediaId}/preview.jpg`,
});
const pendingKeys = (profileId: string, mediaId: string): ReviewMediaKeys => ({
  mainKey: `reviews/pending/${profileId}/${mediaId}/main.jpg`,
  previewKey: `reviews/pending/${profileId}/${mediaId}/preview.jpg`,
});

/** Ficheros en un `Set` de claves; las fotos del viaje que cada persona puede ver, aparte. */
export class FakeReviewMediaStore implements ReviewMediaStore {
  readonly files = new Set<string>();
  private copies = 0;
  private readonly tripPhotos = new Map<string, { width: number; height: number }>();

  /** Una foto del álbum del viaje que esa persona puede ver. */
  addTripPhoto(profileId: string, tripId: string, photoId: string): void {
    this.tripPhotos.set(`${profileId}#${tripId}#${photoId}`, { width: 1200, height: 800 });
  }

  putUpload(profileId: string, mediaId: string): Promise<ReviewMediaKeys> {
    const keys = pendingKeys(profileId, mediaId);
    this.files.add(keys.mainKey).add(keys.previewKey);
    return Promise.resolve(keys);
  }

  copyFromTrip(
    profileId: string,
    tripId: string,
    photoId: string,
    reviewId: string,
    mediaId: string,
  ): Promise<(ReviewMediaKeys & { width: number; height: number }) | null> {
    const photo = this.tripPhotos.get(`${profileId}#${tripId}#${photoId}`);
    if (!photo) return Promise.resolve(null);
    const keys = reviewKeys(reviewId, mediaId);
    this.files.add(keys.mainKey).add(keys.previewKey);
    return Promise.resolve({ ...keys, ...photo });
  }

  attachUpload(
    mediaId: string,
    profileId: string,
    reviewId: string,
  ): Promise<ReviewMediaKeys | null> {
    if (!this.files.has(pendingKeys(profileId, mediaId).mainKey)) return Promise.resolve(null);
    const folder = `reviews/${reviewId}/${mediaId}/copia-${String(++this.copies)}/`;
    const keys = { mainKey: `${folder}main.jpg`, previewKey: `${folder}preview.jpg` };
    this.files.add(keys.mainKey).add(keys.previewKey);
    return Promise.resolve(keys);
  }

  discardUpload(profileId: string, mediaId: string): Promise<void> {
    const keys = pendingKeys(profileId, mediaId);
    this.files.delete(keys.mainKey);
    this.files.delete(keys.previewKey);
    return Promise.resolve();
  }

  serve(key: string): Promise<ReviewMediaFile | null> {
    if (!this.files.has(key)) return Promise.resolve(null);
    return Promise.resolve({
      body: new Response(new Uint8Array([0xff, 0xd8, 0xff])).body as ReadableStream,
      contentType: "image/jpeg",
      size: 3,
    });
  }

  discard(copies: ReviewMediaKeys[]): Promise<void> {
    for (const c of copies) {
      this.files.delete(c.mainKey);
      this.files.delete(c.previewKey);
    }
    return Promise.resolve();
  }

  remove(reviewId: string, mediaId: string): Promise<void> {
    for (const key of [...this.files]) {
      if (key.startsWith(`reviews/${reviewId}/${mediaId}/`)) this.files.delete(key);
    }
    return Promise.resolve();
  }

  deleteForReview(reviewId: string): Promise<void> {
    for (const key of [...this.files]) {
      if (key.startsWith(`reviews/${reviewId}/`)) this.files.delete(key);
    }
    return Promise.resolve();
  }

  /** Las claves de esa reseña. */
  keysOf(reviewId: string): string[] {
    return [...this.files].filter((k) => k.startsWith(`reviews/${reviewId}/`)).sort();
  }
}
