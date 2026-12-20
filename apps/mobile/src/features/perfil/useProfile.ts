import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { useSession } from "../identidad";
import { getMyProfile, patchMyProfile, type Profile, type ProfilePatch } from "./api";

const profileKey = (userId: string | undefined) => ["perfil", "yo", userId] as const;

/** Perfil de la sesión actual (una caché por persona: al cambiar de cuenta no se mezclan). */
export function useProfile() {
  const { status, session } = useSession();
  const userId = session?.user.id;
  return useQuery({
    queryKey: profileKey(userId),
    enabled: status === "signedIn",
    queryFn: async (): Promise<Profile> => {
      const result = await getMyProfile();
      if (!result.ok) throw new Error(`perfil: ${String(result.status)}`);
      return result.data;
    },
  });
}

/** `PATCH /v1/perfil/yo`; si va bien, deja el perfil nuevo en la caché. Devuelve el resultado. */
export function useSaveProfile() {
  const queryClient = useQueryClient();
  const { session } = useSession();
  const userId = session?.user.id;
  return useCallback(
    async (patch: ProfilePatch) => {
      const result = await patchMyProfile(patch);
      if (result.ok) queryClient.setQueryData(profileKey(userId), result.data);
      return result;
    },
    [queryClient, userId],
  );
}

/** Olvida el perfil guardado (al borrar la cuenta). */
export function useForgetProfile() {
  const queryClient = useQueryClient();
  return useCallback(() => {
    queryClient.removeQueries({ queryKey: ["perfil"] });
  }, [queryClient]);
}
