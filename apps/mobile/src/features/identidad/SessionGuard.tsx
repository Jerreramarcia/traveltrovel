import { Redirect, type Href } from "expo-router";
import type { ReactNode } from "react";
import { useSession } from "./useSession";

/**
 * Guard de las pantallas privadas. Sin sesión lleva a `redirectTo` (Entrar).
 * Mientras se lee el almacenamiento no pinta nada.
 */
export function SessionGuard({ redirectTo, children }: { redirectTo: Href; children: ReactNode }) {
  const { status } = useSession();
  if (status === "loading") return null;
  if (status === "signedOut") return <Redirect href={redirectTo} />;
  return <>{children}</>;
}
