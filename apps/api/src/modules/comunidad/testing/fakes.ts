import type { ProfileLink } from "@app/contracts";
import type {
  AuthorNames,
  EligibleTrip,
  ForeignTarget,
  ModeratedTarget,
  ModerationTargets,
  PlanStops,
  ReviewerCheck,
  TargetFacts,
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

  hasTripPhoto(profileId: string, tripId: string, photoId: string): Promise<boolean> {
    return Promise.resolve(this.tripPhotos.has(`${profileId}#${tripId}#${photoId}`));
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

type FakePlanTarget = {
  authorProfileId: string | null;
  title: string;
  visible: boolean;
  verified: boolean;
  media: Set<string>;
};
type FakeListTarget = { ownerProfileId: string; name: string; visible: boolean };

/** Planes, fotos y listas como los ven `planes` y `guardados`; apunta cada acción. */
export class FakeModerationTargets implements ModerationTargets {
  readonly plans = new Map<string, FakePlanTarget>();
  readonly lists = new Map<string, FakeListTarget>();
  readonly calls: string[] = [];

  addPlan(planId: string, plan: Partial<FakePlanTarget> & { title: string }): void {
    this.plans.set(planId, {
      authorProfileId: null,
      visible: true,
      verified: false,
      media: new Set(),
      ...plan,
    });
  }

  addList(listId: string, list: FakeListTarget): void {
    this.lists.set(listId, list);
  }

  describe(target: ForeignTarget): Promise<TargetFacts | null> {
    if (target.targetType === "list") {
      const list = this.lists.get(target.targetId);
      return Promise.resolve(
        list
          ? { authorProfileId: list.ownerProfileId, title: list.name, visible: list.visible }
          : null,
      );
    }
    const planId = target.targetType === "plan" ? target.targetId : target.planId;
    const plan = planId ? this.plans.get(planId) : undefined;
    if (!plan) return Promise.resolve(null);
    const visible =
      plan.visible && (target.targetType === "plan" || plan.media.has(target.targetId));
    return Promise.resolve({ authorProfileId: plan.authorProfileId, title: plan.title, visible });
  }

  hidePlan(planId: string, reason: string): Promise<ModeratedTarget | null> {
    this.calls.push(`hidePlan:${planId}:${reason}`);
    const plan = this.plans.get(planId);
    if (!plan) return Promise.resolve(null);
    plan.visible = false;
    return Promise.resolve({ authorProfileId: plan.authorProfileId, title: plan.title });
  }

  hidePlanMedia(planId: string, mediaId: string, reason: string): Promise<ModeratedTarget | null> {
    this.calls.push(`hidePlanMedia:${planId}:${mediaId}:${reason}`);
    const plan = this.plans.get(planId);
    if (!plan?.media.delete(mediaId)) return Promise.resolve(null);
    return Promise.resolve({ authorProfileId: plan.authorProfileId, title: plan.title });
  }

  revokeBadge(planId: string): Promise<boolean> {
    this.calls.push(`revokeBadge:${planId}`);
    const plan = this.plans.get(planId);
    if (!plan?.verified) return Promise.resolve(false);
    plan.verified = false;
    return Promise.resolve(true);
  }

  hideList(listId: string): Promise<ModeratedTarget | null> {
    this.calls.push(`hideList:${listId}`);
    const list = this.lists.get(listId);
    if (!list) return Promise.resolve(null);
    list.visible = false;
    return Promise.resolve({ authorProfileId: list.ownerProfileId, title: list.name });
  }
}

export class FakeReviewerCheck implements ReviewerCheck {
  readonly reviewers = new Set<string>();
  isReviewer(profileId: string): Promise<boolean> {
    return Promise.resolve(this.reviewers.has(profileId));
  }
}

export class FakePlanStops implements PlanStops {
  private readonly names = new Map<string, string>();
  set(planId: string, stopId: string, name: string): void {
    this.names.set(`${planId}#${stopId}`, name);
  }
  nameOf(planId: string, stopId: string): Promise<string | null> {
    return Promise.resolve(this.names.get(`${planId}#${stopId}`) ?? null);
  }
}
