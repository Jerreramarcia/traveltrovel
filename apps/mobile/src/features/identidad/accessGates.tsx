import { createContext, type ReactNode, useContext } from "react";

// Si la persona ya pasó todas las puertas de la raíz (perfil cargado, primeros pasos y términos).
// Por defecto `true`: sin puertas (tests, pantallas sueltas) no se retiene nada.
const AccessGatesContext = createContext(true);

/** Lo pone la última puerta de la raíz (`OnboardingGate`) alrededor del navegador. */
export function AccessGatesProvider({
  passed,
  children,
}: {
  passed: boolean;
  children: ReactNode;
}) {
  return <AccessGatesContext.Provider value={passed}>{children}</AccessGatesContext.Provider>;
}

/**
 * `false` mientras una puerta de la raíz aún puede quitar el navegador (el perfil se está
 * cargando). El destino de después del acceso y la unión pendiente esperan a que valga `true`.
 */
export function useAccessGatesPassed(): boolean {
  return useContext(AccessGatesContext);
}
