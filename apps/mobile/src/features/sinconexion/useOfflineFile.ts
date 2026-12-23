import { useEffect, useState } from "react";
import { useSession } from "../identidad";
import { downloadWithSession, fileCache } from "./fileCache";
import { useIsOnline } from "./network";

/**
 * Cómo enseñar un fichero de la API: el guardado en el móvil (`local`), desde la API con la
 * cabecera de la sesión (`remote`, con red) o ninguno (`unavailable`: sin red y sin guardar).
 */
export type OfflineFile =
  | { kind: "local"; uri: string }
  | { kind: "remote"; uri: string; headers: { Authorization: string } }
  | { kind: "unavailable" };

/**
 * Fichero `key` (en la carpeta de la cuenta) que vive en `remoteUri`. Si no está guardado y hay
 * red se ve desde la API y, con `save`, se guarda para después (las miniaturas solo con wifi).
 */
export function useOfflineFile(
  key: string,
  remoteUri: string,
  { save = true }: { save?: boolean } = {},
): OfflineFile {
  const { session } = useSession();
  const profileId = session?.user.id ?? null;
  const online = useIsOnline();
  const [saved, setSaved] = useState<{ key: string; uri: string } | null>(null);
  const local =
    profileId === null
      ? null
      : saved?.key === `${profileId}/${key}`
        ? saved.uri
        : fileCache.peek(profileId, key);

  useEffect(() => {
    if (profileId === null || local !== null || !online || !save) return;
    let active = true;
    void fileCache.get(profileId, key, downloadWithSession(profileId, remoteUri)).then((uri) => {
      if (active && uri !== null) setSaved({ key: `${profileId}/${key}`, uri });
    });
    return () => {
      active = false;
    };
  }, [profileId, key, remoteUri, local, online, save]);

  if (local !== null) return { kind: "local", uri: local };
  if (!online) return { kind: "unavailable" };
  return {
    kind: "remote",
    uri: remoteUri,
    headers: { Authorization: `Bearer ${session?.accessToken ?? ""}` },
  };
}
