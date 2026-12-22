import { useRouter } from "expo-router";
import { OnboardingScreen, PrivateScreen } from "../src/features/perfil";

// Normalmente los primeros pasos salen solos desde la raíz (`OnboardingGate`); esta ruta
// permite abrirlos también por enlace.
export default function FirstStepsRoute() {
  const router = useRouter();
  return (
    <PrivateScreen>
      <OnboardingScreen
        onDone={() => {
          router.dismissTo("/descubrir");
        }}
      />
    </PrivateScreen>
  );
}
