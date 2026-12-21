import { Redirect } from "expo-router";

// Pantalla de prueba de las piezas de @app/ui, solo para la maqueta (se borra en la tarea 10).
// El `require` va dentro del `if` para que Metro lo elimine del bundle de producción.
export default function MaquetaPiezas() {
  if (process.env.EXPO_PUBLIC_MAQUETA === "1") {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { Piezas } = require("../src/maqueta/Piezas") as typeof import("../src/maqueta/Piezas");
    return <Piezas />;
  }
  return <Redirect href="/" />;
}
