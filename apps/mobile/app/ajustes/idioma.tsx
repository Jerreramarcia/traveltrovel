import { LanguageScreen, PrivateScreen } from "../../src/features/perfil";

export default function Route() {
  return (
    <PrivateScreen>
      <LanguageScreen />
    </PrivateScreen>
  );
}
