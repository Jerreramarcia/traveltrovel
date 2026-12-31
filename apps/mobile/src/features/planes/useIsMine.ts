import { useSession } from "../identidad";
import { useProfile } from "../perfil";

/**
 * ¿Es mío lo de este perfil (un plan, su foto)? Sin sesión, no. Con sesión, `undefined` mientras
 * no se sabe (la sesión o mi perfil aún cargan): lo mío no se ofrece para denunciar, así que hasta
 * saberlo no se ofrece a nadie. Si mi perfil no carga, no es mío.
 */
export function useIsMine(profileId: string | null | undefined): boolean | undefined {
  const { status } = useSession();
  const profile = useProfile();
  if (profileId == null || status === "signedOut") return false;
  if (profile.data !== undefined) return profile.data.id === profileId;
  return status === "signedIn" && profile.isError ? false : undefined;
}
