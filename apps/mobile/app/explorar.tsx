import { Redirect } from "expo-router";

// Pública: la entrada de «Explorar planes sin cuenta» (enlaces y Entrar) es Descubrir, que sin
// sesión lleva la barra de invitado.
export default function Explore() {
  return <Redirect href="/descubrir" />;
}
