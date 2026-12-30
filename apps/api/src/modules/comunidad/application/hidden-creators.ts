import { DomainError } from "@app/shared";
import type { AuthorNames } from "./ports.js";
import type { ReviewRepository } from "./review-repository.js";

export type HiddenCreatorsDeps = {
  repo: ReviewRepository;
  authors: AuthorNames;
  now(): Date;
};

/** Los perfiles que ha ocultado esa persona; lo usa `planes` (tarea 3) para la búsqueda. */
export async function hiddenCreatorsOf(
  deps: Pick<HiddenCreatorsDeps, "repo">,
  profileId: string,
): Promise<string[]> {
  return (await deps.repo.listHiddenCreators(profileId)).map((h) => h.profileId);
}

/** «Creadores ocultos», el más reciente primero, con su nombre. */
export async function listHiddenCreators(
  deps: Pick<HiddenCreatorsDeps, "repo" | "authors">,
  profileId: string,
): Promise<{ profileId: string; name: string }[]> {
  const out: { profileId: string; name: string }[] = [];
  for (const hidden of await deps.repo.listHiddenCreators(profileId)) {
    out.push({
      profileId: hidden.profileId,
      name: (await deps.authors.nameOf(hidden.profileId)) ?? "",
    });
  }
  return out;
}

/** Idempotente. Ocultarse a una misma es un 400; a alguien que no existe, un 404. */
export async function hideCreator(
  deps: HiddenCreatorsDeps,
  profileId: string,
  hiddenProfileId: string,
): Promise<void> {
  if (hiddenProfileId === profileId) {
    throw new DomainError("INVALID_REQUEST", "No puedes ocultarte a ti", 400);
  }
  if ((await deps.authors.nameOf(hiddenProfileId)) === null) {
    throw new DomainError("NOT_FOUND", "No encontrado", 404);
  }
  await deps.repo.hideCreator(profileId, hiddenProfileId, deps.now());
}

/** Idempotente. */
export async function unhideCreator(
  deps: Pick<HiddenCreatorsDeps, "repo">,
  profileId: string,
  hiddenProfileId: string,
): Promise<void> {
  await deps.repo.unhideCreator(profileId, hiddenProfileId);
}
