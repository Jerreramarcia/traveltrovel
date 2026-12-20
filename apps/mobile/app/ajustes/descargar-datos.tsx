import { DownloadDataScreen, PrivateScreen } from "../../src/features/perfil";

export default function Route() {
  return (
    <PrivateScreen>
      <DownloadDataScreen />
    </PrivateScreen>
  );
}
