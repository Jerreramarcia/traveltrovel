import { useProfile } from "../perfil";

/**
 * ¿Es mío lo de este perfil (un plan, su foto)? Sin sesión o sin perfil cargado, no. Lo mío no se
 * ofrece para denunciar.
 */
export function useIsMine(profileId: string | null | undefined): boolean {
  const profile = useProfile();
  return profileId != null && profile.data?.id === profileId;
}
