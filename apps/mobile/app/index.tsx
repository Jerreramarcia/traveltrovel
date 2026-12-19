import { Redirect } from "expo-router";

// La raíz abre la primera pestaña.
export default function Index() {
  return <Redirect href="/descubrir" />;
}
