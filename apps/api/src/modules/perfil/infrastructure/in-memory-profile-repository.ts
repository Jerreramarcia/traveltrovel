import { err, ok, type Result } from "@app/shared";
import { anonymizedFields, type Profile } from "../domain/profile.js";
import type {
  NewProfile,
  ProfileChanges,
  ProfileRepository,
  UpdateFailure,
} from "../application/profile-repository.js";

export class InMemoryProfileRepository implements ProfileRepository {
  private readonly profiles = new Map<string, Profile>();

  findById(id: string): Promise<Profile | null> {
    return Promise.resolve(this.profiles.get(id) ?? null);
  }

  findByAuthId(authId: string): Promise<Profile | null> {
    return Promise.resolve(this.all().find((p) => p.authId === authId) ?? null);
  }

  findByUsername(username: string): Promise<Profile | null> {
    const lower = username.toLowerCase();
    return Promise.resolve(this.all().find((p) => p.username.toLowerCase() === lower) ?? null);
  }

  insertIfAbsent(input: NewProfile): Promise<Profile | null> {
    const lower = input.username.toLowerCase();
    const clash = this.all().some(
      (p) => p.authId === input.authId || p.username.toLowerCase() === lower,
    );
    if (clash) return Promise.resolve(null);
    const profile: Profile = {
      ...input,
      username: lower,
      city: null,
      bio: null,
      language: "es",
      currency: "EUR",
      onboardingCompletedAt: null,
      deletedAt: null,
      updatedAt: input.createdAt,
    };
    this.profiles.set(profile.id, profile);
    return Promise.resolve(profile);
  }

  update(id: string, changes: ProfileChanges, now: Date): Promise<Result<Profile, UpdateFailure>> {
    const current = this.profiles.get(id);
    if (!current) return Promise.resolve(err("not_found"));
    const username = changes.username?.toLowerCase();
    if (
      username !== undefined &&
      this.all().some((p) => p.id !== id && p.username.toLowerCase() === username)
    ) {
      return Promise.resolve(err("username_taken"));
    }
    const next: Profile = {
      ...current,
      ...definedOnly(changes),
      ...(username === undefined ? {} : { username }),
      updatedAt: now,
    };
    this.profiles.set(id, next);
    return Promise.resolve(ok(next));
  }

  anonymize(id: string, now: Date): Promise<Result<Profile, "not_found">> {
    const current = this.profiles.get(id);
    if (!current || current.deletedAt) return Promise.resolve(err("not_found"));
    const next: Profile = { ...current, ...anonymizedFields(id), deletedAt: now, updatedAt: now };
    this.profiles.set(id, next);
    return Promise.resolve(ok(next));
  }

  /** Solo para tests: lo que hará el borrado de cuenta. */
  markDeleted(id: string, at: Date): void {
    const current = this.profiles.get(id);
    if (current) this.profiles.set(id, { ...current, deletedAt: at });
  }

  private all(): Profile[] {
    return [...this.profiles.values()];
  }
}

function definedOnly<T extends object>(value: T): Partial<T> {
  return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as Partial<T>;
}
